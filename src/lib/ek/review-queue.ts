import type { LoreReview, ReviewSubject } from "./lore-review";

export type ReviewResult = { ok: true; review: LoreReview } | { ok: false; error: string };
export type ReviewJob = {
  id: string;
  projectId: string;
  entryId: string;
  name: string;
  snapshot: string;
  startedAt: number;
  status: "running" | "ready" | "failed";
  review?: LoreReview;
  error?: string | null;
};

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, canonical(item)]));
  }
  return value;
}

export async function reviewSnapshot(subject: ReviewSubject): Promise<string> {
  const { name, type, summary, properties, body,tags } = subject;
  const source = JSON.stringify(canonical({ name, type, summary: summary ?? "", properties, body,...(tags===undefined?{}:{tags}) }));
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(source));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
