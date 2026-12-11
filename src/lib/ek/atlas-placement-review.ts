import { MAP_AREA_TYPES, loreBoundary } from "./lore-drafts";
import type { Pt } from "./geometry";

const BATCH_LIMIT = 40;
/** Bound before sending: the server validates the input before applying its own cap. */
export function placementBatch(ids: string[], excluded: ReadonlySet<string>) {
  const eligible = [...new Set(ids)].filter(id => !excluded.has(id));
  return { ids: eligible.slice(0, BATCH_LIMIT), remaining: Math.max(0, eligible.length - BATCH_LIMIT) };
}

type Placement = { type?: string; entryId?: string; areaId?: string; geometry?: Pt[]; warning?: string };
/** A failed outline is not a successful pin placement for an area-based lore entry. */
export function placementBlockReason(draft: Placement): string | undefined {
  if (!draft.entryId || draft.areaId || !MAP_AREA_TYPES.includes(draft.type ?? "")) return;
  if (!draft.geometry || !loreBoundary(draft.type ?? "", draft.geometry, 240))
    return "No valid boundary was generated. Dismiss and retry, or draw the outline manually.";
}

export function canAcceptPlacement(draft: Placement, generating: boolean, bulk = false): boolean {
  return !generating && !placementBlockReason(draft) && (!bulk || !draft.warning);
}
