export type AtlasImportStep = "source" | "details" | "position" | "align" | "review";

/** The save flow only asks for positioning when the map has a parent. */
export function atlasImportSteps({ building, editing, needsImage, hasParent }: {
  building: boolean;
  editing: boolean;
  needsImage: boolean;
  hasParent: boolean;
}): { id: AtlasImportStep; label: string }[] {
  return [
    ...(!editing || needsImage ? [{ id: "source" as const, label: building ? "Map builder" : "Choose image" }] : []),
    { id: "details", label: "Map details" },
    ...(hasParent ? [
      { id: "position" as const, label: "Place in parent" },
      { id: "align" as const, label: "Align landmarks" },
    ] : []),
    { id: "review", label: "Review & save" },
  ];
}

export function adjacentAtlasImportStep(steps: { id: AtlasImportStep }[], current: AtlasImportStep, direction: -1 | 1): AtlasImportStep {
  const index = steps.findIndex(step => step.id === current);
  return steps[Math.max(0, Math.min(steps.length - 1, Math.max(0, index) + direction))].id;
}
