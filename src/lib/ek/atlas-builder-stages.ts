import { canRenderGuided, type GuidedDraft } from "./atlas-guided-draft";

export const atlasBuilderStageIds = [
  "coastlines",
  "geography",
  "terrain",
  "places",
  "artwork",
] as const;
export type AtlasBuilderStage = (typeof atlasBuilderStageIds)[number];

export const atlasBuilderStageLabels: Record<AtlasBuilderStage, string> = {
  coastlines: "Coastlines",
  geography: "Continents & regions",
  terrain: "Terrain & environment",
  places: "Places",
  artwork: "Artwork",
};

/** Navigation describes the saved draft; visiting a page never approves or edits it. */
export function atlasBuilderProgress(draft: GuidedDraft | null | undefined) {
  // A reserved final-artwork job must stay on Artwork, not look like an
  // incomplete geography review merely because generation is in progress.
  const geographyReady = !!draft && canRenderGuided({ ...draft, planning: null });
  const physicalReady = !!draft && draft.approved.length === 4;
  // These tools are optional to start, but the existing artwork/import path
  // requires a started named review to be approved before it can be included.
  const pendingReviews = ([
    {stage: "water", label: "Named water", review: draft?.namedWater},
    {stage: "sites", label: "Named places", review: draft?.namedSites},
    {stage: "routes", label: "Named routes", review: draft?.namedRoutes},
  ] as const).filter(item => item.review && !item.review.approved)
    .map(({stage, label}) => ({stage, label}));
  const current: AtlasBuilderStage = !draft?.coastlineLocked
    ? "coastlines"
    : draft.regionStage === "open"
      ? "geography"
      : !physicalReady
        ? "terrain"
        : !geographyReady || pendingReviews.length > 0
          ? "places"
          : "artwork";
  const available: Record<AtlasBuilderStage, boolean> = {
    coastlines: !!draft,
    geography: !!draft?.coastlineLocked,
    terrain: !!draft?.coastlineLocked && draft.regionStage !== "open",
    places: physicalReady,
    artwork: geographyReady,
  };
  const complete: Record<AtlasBuilderStage, boolean> = {
    coastlines: !!draft?.coastlineLocked,
    geography: !!draft?.coastlineLocked && draft.regionStage !== "open",
    terrain: physicalReady,
    places: pendingReviews.length === 0 && (!!draft?.regionsApproved || !!draft?.namedWater?.approved || !!draft?.namedSites?.approved || !!draft?.namedRoutes?.approved),
    artwork: !!draft?.finalArtwork,
  };
  const lockedReasons: Record<AtlasBuilderStage, string> = {
    coastlines: "Create a coastline in World setup first.",
    geography: "Approve your coastline first.",
    terrain: "Approve or skip the regions step first.",
    places: "Approve terrain and environment first.",
    artwork: physicalReady
      ? "Review and approve your natural regions first."
      : "Approve the preceding geography first.",
  };
  return {
    current,
    geographyReady,
    pendingReviews,
    regionsRequired: physicalReady && !geographyReady,
    stages: atlasBuilderStageIds.map((id) => ({
      id,
      label: atlasBuilderStageLabels[id],
      available: available[id],
      complete: complete[id],
      optional: id === "places" && geographyReady && pendingReviews.length === 0,
      lockedReason: available[id] ? undefined : lockedReasons[id],
    })),
  };
}

export function builderStageForInspector(stage: string): AtlasBuilderStage | null {
  if (stage === "geography") return "geography";
  if (stage === "terrain") return "terrain";
  if (["water", "sites", "routes", "living", "bindings"].includes(stage)) return "places";
  return null;
}
