/** Keep alpha-dependent artwork on its existing model; Seedream outputs opaque JPEGs. */
export const COVER_MODEL = "bytedance/seedream-5-pro";
export const TRANSPARENT_ART_MODEL = "openai/gpt-image-2.5-sunburst";
export const FILL_ACTION = "assist" as const;
export function coverModel(transparent: boolean) {
  return transparent ? TRANSPARENT_ART_MODEL : COVER_MODEL;
}
export function seedreamCost(referenceCount: number): number {
  return Math.round((0.18 + referenceCount * 0.12) * 100) / 100;
}