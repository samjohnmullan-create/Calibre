// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { verifiedDetailSpan, verifyDetailTowns } from "@/lib/ek/ai/atlas-placed-towns.server";
import type { DetailContext } from "@/lib/ek/atlas-detail-context";

const project = "00000000-0000-4000-8000-000000000001";
const parent = "00000000-0000-4000-8000-000000000002";
const crop = { x0: 0.125, y0: 0.1, x1: 0.625, y1: 0.4 };

function maps(rootKm: number | null) {
  const rows = [
    { id: "root", project_id: project, span_km: rootKm, parent_map_id: null },
    {
      id: parent, project_id: project, span_km: null, parent_map_id: "root",
      coverage: [[0.5, 0], [0.75, 0], [0.75, 1], [0.5, 1]],
    },
  ];
  const from = vi.fn((table: string) => {
    if (table !== "maps") throw Error("Unexpected table " + table);
    let data = rows;
    return {
      select() { return this; },
      eq(key: "project_id" | "id", value: string) {
        data = data.filter((row) => row[key] === value);
        return this;
      },
      get data() { return data; },
      maybeSingle() { return { data: data[0] ?? null }; },
    };
  });
  return { db: { from } as unknown as Parameters<typeof verifiedDetailSpan>[0], from };
}

describe("Registered crop scale without settlements", () => {
  it.each<[number | null, number | null]>([[40000, 5000], [null, null]])(
    "uses the inherited width for a %s km world and clears any unverified measurement",
    async (rootKm, expected) => {
      const { db, from } = maps(rootKm);
      const width = await verifiedDetailSpan(db, project, parent, crop);
      expect(width).toBe(expected);
      const ctx = { anchors: [], widthKm: 7 } as unknown as DetailContext;
      from.mockClear();
      await verifyDetailTowns(db, project, parent, JSON.stringify(crop), ctx, 1024, width);
      expect(ctx.widthKm).toBe(expected ?? undefined);
      expect(from).not.toHaveBeenCalled();
    },
  );

  it("rejects an unrelated map and a reversed frame", async () => {
    const { db } = maps(40000);
    await expect(verifiedDetailSpan(db, "other", parent, crop)).rejects.toThrow(/scale/);
    await expect(verifiedDetailSpan(db, project, parent, { x0: 0.8, x1: 0.3 })).rejects.toThrow(/crop/);
  });
});
