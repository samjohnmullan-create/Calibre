import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import postgres from "postgres";

// Run only against the disposable local PostgreSQL database, never the app database.
// bash src/test/run-founding-db.sh
const url = process.env["FOUNDER_TEST_DB_URL"];
if (url) {
  const target = new URL(url);
  if (target.hostname !== "127.0.0.1" || target.pathname !== "/founding50_test" || target.port !== "55450") {
    throw new Error("Founder tests require the isolated local founding50_test database on port 55450.");
  }
}
const db = postgres(url ?? "postgres://nobody@127.0.0.1:55450/founding50_test", { max: 15, onnotice: () => {} });
const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe.skipIf(!url)("First Flame — actual PostgreSQL rules in isolation", () => {
  beforeAll(async () => {
    if (!db) return;
    await db.unsafe(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE SCHEMA auth;
      CREATE TABLE auth.users (id uuid PRIMARY KEY, email_confirmed_at timestamptz,
        phone_confirmed_at timestamptz, is_anonymous boolean DEFAULT false);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
        $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;`);
    const file = readdirSync("drizzle/migrations").find((f) => f.endsWith("_first_flame_founders.sql"));
    if (!file) throw new Error("First Flame migration missing");
    await db.unsafe(readFileSync(`drizzle/migrations/${file}`, "utf8"));
  });
  beforeEach(async () => {
    if (!db) return;
    await db.unsafe("TRUNCATE public.founding_members, auth.users;");
    await db.unsafe(`INSERT INTO auth.users (id, email_confirmed_at)
      SELECT ('00000000-0000-4000-8000-' || lpad(i::text,12,'0'))::uuid, now()
      FROM generate_series(1,70) i;`);
  });
  afterAll(async () => { if (db) await db.end(); });

  async function asUser(n: number | null, sql: string, role = "authenticated") {
    if (!db) throw new Error("Isolated database missing");
    return db.begin(async (tx) => {
      await tx.unsafe(`SET LOCAL ROLE ${role}`);
      await tx`SELECT set_config('request.jwt.claim.sub', ${n === null ? "" : uid(n)}, true)`;
      return tx.unsafe(sql);
    });
  }
  async function claim(n: number) {
    const rows = await asUser(n, "SELECT public.claim_founding_membership() AS result");
    return rows[0]?.["result"];
  }

  it("actively awards sequential numbers 001 and 002 to existing verified accounts", async () => {
    expect((await asUser(1, "SELECT public.founding_status() AS result"))[0]?.["result"].remaining).toBe(50);
    expect((await claim(1)).founder_number).toBe(1);
    expect((await claim(2)).founder_number).toBe(2);
    expect((await claim(2)).remaining).toBe(48);
  });

  it("is idempotent and preserves the original claim timestamp", async () => {
    const original = await claim(1);
    const before = await asUser(1, "SELECT claimed_at FROM public.founding_members");
    expect(await claim(1)).toEqual(original);
    const after = await asUser(1, "SELECT claimed_at FROM public.founding_members");
    expect(after[0]?.["claimed_at"]).toEqual(before[0]?.["claimed_at"]);
    expect((await db`SELECT count(*)::int AS n FROM public.founding_members`)[0]?.["n"]).toBe(1);
  });

  it("serializes concurrent duplicate claims to one user and one number", async () => {
    const results = await Promise.all(Array.from({ length: 12 }, () => claim(1)));
    expect(results.map((r) => r.founder_number)).toEqual(Array(12).fill(1));
    expect((await db`SELECT count(*)::int AS n FROM public.founding_members`)[0]?.["n"]).toBe(1);
  });

  it("rejects unverified, anonymous and signed-out claims; accepts phone verification", async () => {
    await db`UPDATE auth.users SET email_confirmed_at = null WHERE id IN (${uid(1)}, ${uid(3)})`;
    await db`UPDATE auth.users SET is_anonymous = true WHERE id = ${uid(2)}`;
    await db`UPDATE auth.users SET phone_confirmed_at = now() WHERE id = ${uid(3)}`;
    await expect(claim(1)).rejects.toThrow(/Verify/);
    await expect(claim(2)).rejects.toThrow(/Verify/);
    await expect(asUser(null, "SELECT public.claim_founding_membership()", "anon")).rejects.toThrow(/permission denied/);
    await expect(asUser(null, "SELECT public.claim_founding_membership()")).rejects.toThrow(/sign in/);
    expect((await claim(3)).founder_number).toBe(1);
  });

  it("gives only one concurrent claimant the final slot 050 and keeps exactly 50", async () => {
    for (let n = 1; n <= 49; n++) await claim(n);
    const results = await Promise.all(Array.from({ length: 12 }, (_, i) => claim(i + 50)));
    expect(results.filter((r) => r.founder_number === 50)).toHaveLength(1);
    expect(results.filter((r) => r.state === "full")).toHaveLength(11);
    expect((await db`SELECT count(*)::int AS n, max(founder_number) AS last FROM public.founding_members`)[0]).toMatchObject({ n: 50, last: 50 });
    expect((await claim(70)).state).toBe("full");
    expect((await claim(1)).founder_number).toBe(1);
  });

  it("shows only the caller's assignment and only a count to visitors", async () => {
    await claim(1); await claim(2);
    const own = await asUser(1, "SELECT founder_number FROM public.founding_members");
    expect(own.map((r) => r["founder_number"])).toEqual([1]);
    expect(await asUser(3, "SELECT founder_number FROM public.founding_members")).toHaveLength(0);
    expect((await asUser(null, "SELECT public.founding_status() AS result", "anon"))[0]?.["result"]).toEqual({ founder_number: null, remaining: 48, state: "signed_out" });
    await expect(asUser(null, "SELECT * FROM public.founding_members", "anon")).rejects.toThrow(/permission denied/);
  });

  it("denies direct browser insert, update, delete and identity spoofing", async () => {
    await claim(1);
    await expect(asUser(2, `INSERT INTO public.founding_members (user_id, founder_number) VALUES ('${uid(2)}', 50)`)).rejects.toThrow(/permission denied/);
    await expect(asUser(1, "UPDATE public.founding_members SET founder_number = 50")).rejects.toThrow(/permission denied/);
    await expect(asUser(1, "DELETE FROM public.founding_members")).rejects.toThrow(/permission denied/);
    await expect(asUser(2, `SELECT public.claim_founding_membership('${uid(1)}')`)).rejects.toThrow(/does not exist/);
  });

  it("retains issued numbers after account removal and rejects even privileged reassignment", async () => {
    await claim(1);
    await expect(db`DELETE FROM public.founding_members WHERE user_id = ${uid(1)}`).rejects.toThrow(/permanent/);
    await expect(db`UPDATE public.founding_members SET founder_number = 4 WHERE user_id = ${uid(1)}`).rejects.toThrow(/permanent/);
    await db`DELETE FROM auth.users WHERE id = ${uid(1)}`;
    expect((await claim(2)).founder_number).toBe(2);
    expect((await db`SELECT count(*)::int AS n FROM public.founding_members`)[0]?.["n"]).toBe(2);
    await expect(db`INSERT INTO public.founding_members (user_id, founder_number) VALUES (${uid(3)}, 51)`).rejects.toThrow(/check constraint/);
    await expect(db`INSERT INTO public.founding_members (user_id, founder_number) VALUES (${uid(3)}, 2)`).rejects.toThrow(/unique constraint/);
  });
});