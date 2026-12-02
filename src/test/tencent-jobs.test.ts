// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { listTencentJobs, openTencentJobs, startTencentJob, tencentJobs } from "@/lib/ek/ai/tencent-jobs.server";

const { reserve, refund } = vi.hoisted(() => ({
  reserve: vi.fn(async () => "ledger"),
  refund: vi.fn(async () => true),
}));
vi.mock("@/lib/ek/ai/coins.server", () => ({
  sparkModeOf: async () => "lite", reserveCoins: reserve, refundCoins: refund,
}));

it("queues once, survives a caller disconnect and keeps previews scoped to account, world and entry", async () => {
  const directory = mkdtempSync(join(tmpdir(), "calibre-tencent-"));
  const path = join(directory, "jobs.sqlite");
  vi.stubEnv("CALIBRE_TENCENT_DB_PATH", path);
  const job = { id: "request", userId: "sam", projectId: "world", entryId: "entry" };
  const sheet = { subject: "species" as const, name: "Sablekin", facts: [{ label: "Covering", value: "Fur" }] };
  const bytes = new Uint8Array([255, 216, 255, 0]);
  let deliver!: (response: Response) => void;
  const generate = vi.fn(() => new Promise<Response>((resolve) => { deliver = resolve; }));
  try {
    expect(startTencentJob({ ...job, sheet }, generate).status).toBe(202);
    expect(startTencentJob(job, generate).status).toBe(202);
    expect(startTencentJob({ ...job, id: "second-request" }, generate).status).toBe(409);
    expect(await listTencentJobs("sam", "world", "entry")).toMatchObject([{ id: "request", status: "running", sheet }]);
    await vi.waitFor(() => expect(generate).toHaveBeenCalledTimes(1));
    deliver(new Response(bytes, { headers: { "Content-Type": "image/jpeg" } }));
    await vi.waitFor(async () => expect(await listTencentJobs("sam", "world")).toMatchObject([{ status: "completed" }]));
    expect(reserve).toHaveBeenCalledTimes(1);
    expect(reserve).toHaveBeenCalledWith("sam", "cover", "lite", "request");

    const reopened = openTencentJobs(path);
    try {
      expect(reopened.list("sam", "world", "entry")).toMatchObject([{ sheet: JSON.stringify(sheet) }]);
      expect(reopened.result(job)).toEqual({ mime: "image/jpeg", result: bytes });
      expect(reopened.result({ ...job, userId: "another-user" })).toBeUndefined();
      expect(reopened.result({ ...job, projectId: "another-world" })).toBeUndefined();
      expect(reopened.result({ ...job, entryId: "another-entry" })).toBeUndefined();
    } finally { reopened.close(); }

    expect(startTencentJob({ ...job, id: "failed" }, async () => { throw new Error("upstream"); }).status).toBe(202);
    await vi.waitFor(() => expect(refund).toHaveBeenCalledWith("ledger"));
    expect((await listTencentJobs("sam", "world")).find(({ id }) => id === "failed")).toMatchObject({ status: "failed" });
  } finally {
    tencentJobs().close();
    vi.unstubAllEnvs();
    rmSync(directory, { recursive: true, force: true });
  }
});
