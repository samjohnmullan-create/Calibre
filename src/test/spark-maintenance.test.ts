import { describe, expect, it, vi } from "vitest";
import { authorizedMaintenance, handleSparkMaintenance, maintenanceQueries, sweepSparkMaintenance } from "@/lib/ek/ai/spark-maintenance.server";

const owner = (n: number) => "aaaaaaaa-aaaa-4aaa-8aaa-" + String(n).padStart(12, "0");
const request = (token?: string) => new Request("https://example.test/api/spark-maintenance", { headers: token ? { authorization: token } : {} });

describe("Spark scheduled maintenance", () => {
  it("fails closed without a configured secret or valid bearer", () => {
    expect(authorizedMaintenance(request("Bearer abc"), undefined)).toBe(false);
    expect(authorizedMaintenance(request(), "abc")).toBe(false);
    expect(authorizedMaintenance(request("Bearer wrong"), "abc")).toBe(false);
    expect(authorizedMaintenance(request("Bearer abc, other"), "abc")).toBe(false);
    expect(authorizedMaintenance(request("Bearer abc"), "abc")).toBe(true);
  });
  it("uses the deployed queue timeout and retention rules", () => {
    const now = Date.parse("2026-12-20T00:00:00Z");
    const queries = maintenanceQueries(now);
    expect(queries.map(q => q.queue)).toEqual(["atlas", "tencent", "audio", "lore", "character"]);
    expect(queries[0].filter).toContain("created_at.lt.2026-12-19T23:45:00.000Z");
    expect(queries[0].filter).toContain("planning_ledger.not.is.null");
    expect(queries[1].filter).toContain("created_at.lt.2026-12-19T23:55:00.000Z");
    expect(queries[2].filter).toContain("scene_total.gt.12,created_at.lt.2026-12-19T22:00:00.000Z");
    expect(queries[2].filter).toContain("claimed_at.lt.2026-12-19T23:55:00.000Z");
    expect(queries[3].filter).toContain("started_at.lt." + (now - 300000));
    expect(queries[4].kind).toBe("character");
  });
  it("bounds and deduplicates each source, isolates failures and rejects malformed owners", async () => {
    const reconcile = vi.fn(async (queue: string, id: string) => { if (queue === "atlas" && id === owner(0)) throw Error("temporary error"); });
    const results = await sweepSparkMaintenance({
      candidates: async q => {
        if (q.queue === "audio") throw Error("offline");
        if (q.queue !== "atlas") return [owner(99)];
        return ["bad", owner(0), owner(0), ...Array.from({ length: 20 }, (_, n) => owner(n + 1))];
      },
      reconcile
    });
    expect(results.find(r => r.queue === "atlas")).toEqual({ queue: "atlas", attempted: 8, errors: 1 });
    expect(results.find(r => r.queue === "audio")).toEqual({ queue: "audio", attempted: 0, errors: 1 });
    expect(reconcile).toHaveBeenCalledTimes(11);
    expect(reconcile).not.toHaveBeenCalledWith("atlas", "bad");
  });
  it("does not touch the database when unauthorized and returns no private identifiers", async () => {
    const candidates = vi.fn(async () => [owner(1)]);
    const deps = { candidates, reconcile: async () => {} };
    expect((await handleSparkMaintenance(request(), deps, "secret")).status).toBe(401);
    expect(candidates).not.toHaveBeenCalled();
    const response = await handleSparkMaintenance(request("Bearer secret"), deps, "secret");
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await response.text()).not.toContain(owner(1));
  });
});
