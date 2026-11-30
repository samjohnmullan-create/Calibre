import { identityFields, identityValue } from "./character-identity";
export const sheetStyles = ["photorealistic","fantasy concept art","illustrated","technical character design"] as const;
export type SheetStyle = typeof sheetStyles[number];
export const REFERENCE_SHEET_PREFIX = "Reference sheet · ";
export function referenceSheetDirection(style: SheetStyle): string {
  return "Landscape character turnaround reference sheet, " + style + ". Show the SAME individual at the SAME age and with identical attire, proportions and distinctive features in four separate clear views: front full body, exact side full body, rear full body, and front headshot. All three full-length views must include the entire silhouette from head to feet, with generous margins. Neutral studio backdrop and even light. Arrange the views in distinct non-overlapping panels. No labels, lettering, watermark, props or extra people. Preserve the character's species-specific anatomy. Use the supplied lore and any selected images for identity.";
}
export function referenceSheetFacts(properties: unknown): {label:string;value:string}[] {
  const known = ["Species","Race","Age","Height","Build","Hair","Eyes","Skin","Complexion","Clothing"];
  return [...known.map(key=>({label:key,value:identityValue(properties,key)})),...identityFields.map(field=>({label:field.label,value:identityValue(properties,field.key)}))].filter(f=>f.value.trim()).map(f=>({...f,value:f.value.trim().slice(0,500)}));
}
export function isReferenceSheetLabel(label: string): boolean { return label.startsWith(REFERENCE_SHEET_PREFIX); }
