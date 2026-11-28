import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import postgres from "postgres";

const url = process.env["GALLERY_TEST_DB_URL"];
if (url) { const target = new URL(url); if (target.hostname !== "127.0.0.1" || target.port !== "55451" || target.pathname !== "/gallery_test") throw new Error("Gallery tests require the isolated local gallery_test database."); }
const db = postgres(url ?? "postgres://nobody@127.0.0.1:55451/gallery_test", { onnotice: () => {} });
const p = "00000000-0000-4000-8000-000000000001", other = "00000000-0000-4000-8000-000000000002";
const e = "00000000-0000-4000-8000-000000000003", secret = "00000000-0000-4000-8000-000000000004";
async function asRole(role: string, sql: string) {
  return db.begin(async (tx) => { await tx.unsafe("SET LOCAL ROLE authenticated"); await tx`SELECT set_config('test.role', ${role}, true)`; return tx.unsafe(sql); });
}
describe.skipIf(!url)("lore galleries — real PostgreSQL security in isolation", () => {
  beforeAll(async () => {
    await db.unsafe(`CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE TABLE public.projects(id uuid PRIMARY KEY);
      CREATE TABLE public.lore_entries(id uuid PRIMARY KEY, project_id uuid REFERENCES public.projects(id), cover_path text, properties jsonb DEFAULT '[]', is_secret boolean DEFAULT false);
      GRANT USAGE ON SCHEMA public TO authenticated, service_role; GRANT ALL ON public.lore_entries TO authenticated;
      CREATE FUNCTION public.is_project_member(p uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT p = '${p}'::uuid AND current_setting('test.role', true) IN ('editor','viewer') $$;
      CREATE FUNCTION public.can_edit_project(p uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT p = '${p}'::uuid AND current_setting('test.role', true) = 'editor' $$;
      ALTER TABLE public.lore_entries ENABLE ROW LEVEL SECURITY;
      CREATE POLICY read_lore ON public.lore_entries FOR SELECT TO authenticated USING (is_project_member(project_id) AND (NOT is_secret OR can_edit_project(project_id)));
      CREATE POLICY edit_lore ON public.lore_entries FOR ALL TO authenticated USING (can_edit_project(project_id)) WITH CHECK (can_edit_project(project_id));`);
    await db.unsafe(readFileSync("drizzle/migrations/0028_lore_artwork_gallery.sql", "utf8"));
  });
  beforeEach(async () => {
    await db.unsafe(`TRUNCATE public.projects CASCADE; INSERT INTO public.projects VALUES ('${p}'),('${other}'); INSERT INTO public.lore_entries(id,project_id,is_secret) VALUES ('${e}','${p}',false),('${secret}','${p}',true);`);
  });
  afterAll(() => db.end());
  it("archives imported covers and generated tokens atomically without copying files or adding duplicates", async () => {
    await asRole("editor", `UPDATE lore_entries SET cover_path = '${p}/covers/1.png', properties = '[{"key":"Token image","value":"${p}/tokens/${e}/1.webp"}]' WHERE id = '${e}'`);
    await asRole("editor", `UPDATE lore_entries SET properties = properties WHERE id = '${e}'`);
    expect(await asRole("editor", `SELECT storage_path FROM lore_gallery_images WHERE lore_entry_id = '${e}'`)).toHaveLength(2);
    await asRole("editor", `UPDATE lore_entries SET cover_path = '${p}/covers/2.png' WHERE id = '${e}'`);
    expect(await asRole("editor", `SELECT storage_path FROM lore_gallery_images WHERE lore_entry_id = '${e}'`)).toHaveLength(3);
  });
  it("keeps secret entry gallery rows and bytes hidden from viewers", async () => {
    await asRole("editor", `UPDATE lore_entries SET cover_path = '${p}/covers/secret.png' WHERE id = '${secret}'; UPDATE lore_entries SET cover_path = '${p}/covers/public.png' WHERE id = '${e}';`);
    const rows = await asRole("viewer", "SELECT storage_path FROM lore_gallery_images");
    expect(rows.map(r => r["storage_path"])).toEqual([`${p}/covers/public.png`]);
    expect((await asRole("viewer", `SELECT can_read_project_artwork('${p}/covers/secret.png') AS allowed`))[0]?.["allowed"]).toBe(false);
    expect((await asRole("viewer", `SELECT can_read_project_artwork('${p}/covers/public.png') AS allowed`))[0]?.["allowed"]).toBe(true);
  });
  it("lets members see gallery-only art but denies outsiders and orphan gallery paths", async () => {
    await asRole("editor", `INSERT INTO lore_gallery_images(project_id,lore_entry_id,storage_path) VALUES ('${p}','${e}','${p}/gallery/${e}/1.png')`);
    expect((await asRole("viewer", `SELECT can_read_project_artwork('${p}/gallery/${e}/1.png') AS allowed`))[0]?.["allowed"]).toBe(true);
    expect((await asRole("viewer", `SELECT can_read_project_artwork('${p}/gallery/${e}/missing.png') AS allowed`))[0]?.["allowed"]).toBe(false);
    expect(await asRole("outsider", "SELECT * FROM lore_gallery_images")).toHaveLength(0);
  });
  it("rejects viewer additions and foreign-world attachments", async () => {
    await expect(asRole("viewer", `INSERT INTO lore_gallery_images(project_id,lore_entry_id,storage_path) VALUES ('${p}','${e}','${p}/gallery/x.png')`)).rejects.toThrow(/row-level security/);
    await expect(asRole("editor", `INSERT INTO lore_gallery_images(project_id,lore_entry_id,storage_path) VALUES ('${other}','${e}','${other}/gallery/x.png')`)).rejects.toThrow(/row-level security/);
    await expect(asRole("editor", `INSERT INTO lore_gallery_images(project_id,lore_entry_id,storage_path) VALUES ('${p}','${e}','${other}/gallery/x.png')`)).rejects.toThrow(/check constraint/);
  });
  it("removing a gallery row leaves the lore cover unchanged", async () => {
    await asRole("editor", `UPDATE lore_entries SET cover_path = '${p}/covers/1.png' WHERE id = '${e}'; DELETE FROM lore_gallery_images WHERE lore_entry_id = '${e}';`);
    expect((await asRole("editor", `SELECT cover_path FROM lore_entries WHERE id='${e}'`))[0]?.["cover_path"]).toBe(`${p}/covers/1.png`);
  });
});