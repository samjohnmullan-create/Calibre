import { identityFields, identityValue } from "./character-identity";
import { anatomyAtAge } from "./anatomical-markings";
export const sheetStyles = ["photorealistic","fantasy concept art","illustrated","technical character design"] as const;
export type SheetStyle = typeof sheetStyles[number];
export type SheetSubject = "character" | "species";
export const REFERENCE_SHEET_PREFIX = "Reference sheet · ";
export function referenceSheetDirection(style: SheetStyle, subject: SheetSubject = "character"): string {
  if (subject === "species") {
    const medium = style === "photorealistic"
      ? "Photograph-like natural materials, fine surface texture, realistic lighting and grounded shadows. Avoid a cartoon, doll, or CGI finish."
      : "Visual medium: " + (style === "technical character design" ? "technical creature design" : style) + ".";
    return [
      "Landscape species turnaround sheet with four distinct panels: front, side, rear, and a close-up of the head or another distinctive anatomical structure.",
      "Depict the same representative specimen across all four panels. Keep the body plan, proportions, life stage, appendage counts, colours, and markings consistent. Preserve the full silhouette in the first three panels. Where front or rear do not apply, use the closest distinct anatomical view.",
      "Use authored lore for species-wide traits. Where lineages have different traits, show one coherent representative and never combine incompatible traits. Use reference images for anatomy, textures, and natural markings. Compose new views independently of their original pose, lighting, and background.",
      "Use even lighting, a neutral background, and generous margins. Keep the presentation non-graphic. Avoid lettering, panel labels, watermarks, props, and additional specimens.",
      medium,
    ].join(" ");
  }
  return "Landscape character turnaround reference sheet, " + style + ". Show the SAME individual at the SAME age and with identical attire, proportions and distinctive features in four separate clear views: front full body, exact side full body, rear full body, and front headshot. All three full-length views must include the entire silhouette from head to feet, with generous margins. Neutral studio backdrop and even light. Arrange the views in distinct non-overlapping panels. No labels, lettering, watermark, props or extra people. Preserve the character's species-specific anatomy. Use the supplied lore and any selected images for identity.";
}
export function referenceSheetFacts(properties: unknown, subject: SheetSubject = "character"): {label:string;value:string}[] {
  if (subject === "species") {
    const keys = ["Classification","Body plan","Typical adult height","Typical adult weight","Body length","Wingspan","Covering","Natural markings","Movement","Respiration","Life cycle"];
    return keys.flatMap(label => {
      const value = identityValue(properties,label).trim().slice(0,500);
      return value ? [{label,value}] : [];
    });
  }
  const known = ["Species","Race","Age","Life stage","Apparent age","Height","Weight","Body form","Build","Face shape","Hair","Hair length","Hair style","Eyes","Eye shape","Skin","Skin tone","Skin texture","Complexion","Covering","Natural markings","Distinctive features","Clothing"];
  const facts=[...known.map(key=>({label:key,value:identityValue(properties,key)})),...identityFields.map(field=>({label:field.label,value:identityValue(properties,field.key)}))].filter(f=>f.value.trim()).map(f=>({...f,value:f.value.trim().slice(0,500)}));
  const {active}=anatomyAtAge(properties);
  // A short factual summary, not private image references or future injuries.
  const markings=active.map(m=>[m.type,[m.side,m.region,m.location].filter(Boolean).join(" / "),m.shape,m.dimensions,m.colour].filter(Boolean).join(" · ")).join("; ");
  if(markings)facts.push({label:"Active anatomical markings",value:markings.slice(0,500)});
  return facts;
}
export function isReferenceSheetLabel(label: string): boolean { return label.startsWith(REFERENCE_SHEET_PREFIX); }

export type QueuedReferenceSheet = { subject: SheetSubject; name: string; facts: ReturnType<typeof referenceSheetFacts> };
