import { beforeEach, expect, it, vi } from "vitest";
import { createBlankMap } from "@/lib/ek/atlas-blank-data";

const fixtures = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
  file: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: fixtures.rpc,
    from: fixtures.from,
    storage: { from: () => ({ upload: fixtures.upload, remove: fixtures.remove }) },
  },
}));
vi.mock("@/lib/ek/atlas-blank", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ek/atlas-blank")>()),
  blankDrawingFile: fixtures.file,
}));

const input = {
  projectId: "project",
  name: "My map",
  entryId: null,
  realmId: null,
  styleRef: "builtin:parchment",
  spanKm: 40000,
};
const operations: { table: string; action: string; payload: unknown }[] = [];
let failAsset = false;
beforeEach(() => {
  vi.resetAllMocks();
  operations.length = 0;
  failAsset = false;
  fixtures.rpc.mockResolvedValue({ data: true });
  fixtures.file.mockResolvedValue(new Blob(["image"], { type: "image/webp" }));
  fixtures.upload.mockResolvedValue({ error: null });
  fixtures.from.mockImplementation((table: string) => {
    const result = { data: [] as unknown[], error: null as null | Error };
    const request = {
      ...result,
      eq: () => request,
      is: () => request,
      select: () => request,
      single: async () => ({ data: { id: "map" }, error: null }),
      insert: (payload: unknown) => {
        operations.push({ table, action: "insert", payload });
        if (failAsset && table === "map_assets") request.error = Error("Upload failed");
        return request;
      },
      update: (payload: unknown) => {
        operations.push({ table, action: "update", payload });
        return request;
      },
      delete: () => {
        operations.push({ table, action: "delete", payload: null });
        request.data = [{ id: "map" }];
        return request;
      },
    };
    return request;
  });
});
it("saves the original asset and true dimensions without creating lore", async () => {
  const id = await createBlankMap(input);
  const path = "project/maps/" + id + "/blank-v1.webp";
  expect(operations[0].payload).toMatchObject({
    id,
    name: "My map",
    scale: "world",
    span_km: 40000,
    generated: false,
    lore_entry_id: null,
    parent_map_id: null,
  });
  expect(operations[1].payload).toMatchObject({
    map_id: id,
    width: 3840,
    height: 1920,
    storage_path: path,
    version: 1,
  });
  expect(operations.at(-1)?.payload).toEqual({ image_path: path, width: 3840, height: 1920 });
  expect(operations.some((o) => o.table === "lore_entries")).toBe(false);
});
it("leaves no paid job or files on denied access", async () => {
  fixtures.rpc.mockResolvedValue({ data: false });
  await expect(createBlankMap(input)).rejects.toThrow("editors");
  expect(fixtures.upload).not.toHaveBeenCalled();
  expect(operations).toHaveLength(0);
});
it("cleans up a newly uploaded drawing if its asset could not be recorded", async () => {
  failAsset = true;
  await expect(createBlankMap(input)).rejects.toThrow("Upload failed");
  expect(operations.at(-1)?.action).toBe("delete");
  expect(fixtures.remove).toHaveBeenCalledWith([fixtures.upload.mock.calls[0][0]]);
});
