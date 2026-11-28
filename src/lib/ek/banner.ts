import type { Property } from "./api";

export const BANNER_GROUPS = ["kingdom", "faction", "house", "civilisation", "religion", "guild", "organisation"];
export type BannerDesign = { shape: "shield" | "swallowtail" | "pennant" | "rectangle"; division: "plain" | "quartered" | "split" | "cross" | "diagonal"; field: string; secondary: string; ink: string; emblem: "star" | "crown" | "sun" | "tree" | "mountain" | "swords" | "none"; border: boolean };
export const DEFAULT_BANNER: BannerDesign = { shape: "swallowtail", division: "split", field: "#963d36", secondary: "#244f73", ink: "#efd391", emblem: "crown", border: true };
const PATH_KEY = "Banner image";
const DESIGN_KEY = "Banner design";
export function isBannerProperty(key: string) { return key === PATH_KEY || key === DESIGN_KEY; }
export function bannerPath(properties: unknown): string | undefined {
  if (!Array.isArray(properties)) return;
  const value = properties.find((p) => p?.key === PATH_KEY)?.value;
  return typeof value === "string" && value.length > 0 ? value : undefined;
}
export function bannerProperties(properties: Property[], path?: string, design?: BannerDesign): Property[] {
  const rest = properties.filter((p) => !isBannerProperty(p.key));
  return path && design ? [...rest, { key: PATH_KEY, value: path }, { key: DESIGN_KEY, value: JSON.stringify(design) }] : rest;
}
export function readBannerDesign(properties: unknown): BannerDesign {
  if (!Array.isArray(properties)) return { ...DEFAULT_BANNER };
  try {
    const d = JSON.parse(properties.find((p) => p?.key === DESIGN_KEY)?.value ?? "null");
    if (!d || !["shield", "swallowtail", "pennant", "rectangle"].includes(d.shape) || !["plain", "quartered", "split", "cross", "diagonal"].includes(d.division) || !["star", "crown", "sun", "tree", "mountain", "swords", "none"].includes(d.emblem) || ![d.field, d.secondary, d.ink].every((c) => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c))) return { ...DEFAULT_BANNER };
    return { ...d, border: !!d.border };
  } catch { return { ...DEFAULT_BANNER }; }
}
const SHAPES = { shield: "M48 32H464V288Q464 430 256 492Q48 430 48 288Z", swallowtail: "M64 32H448V480L256 392L64 480Z", pennant: "M48 64L464 256L48 448Z", rectangle: "M48 64H464V448H48Z" };
const EMBLEMS = {
  none: "", star: '<path d="M0-78L18-25L74-24L29 9L46 63L0 31L-46 63L-29 9L-74-24L-18-25Z"/>',
  crown: '<path d="M-76-45L-42-12L0-65L42-12L76-45L58 40H-58Z"/><rect x="-58" y="50" width="116" height="14"/>',
  sun: '<circle r="44"/><path d="M-8-84H8V-56H-8ZM-8 56H8V84H-8ZM56-8H84V8H56ZM-84-8H-56V8H-84Z"/><path d="M-8-84H8V-56H-8ZM-8 56H8V84H-8ZM56-8H84V8H56ZM-84-8H-56V8H-84Z" transform="rotate(45)"/>',
  tree: '<path d="M0-86L-52-20H-28L-72 34H-14V78H14V34H72L28-20H52Z"/>',
  mountain: '<path d="M-88 60L-20-60L12-5L40-42L94 60ZM-20-34L-42 5L-20-4L2 5Z" fill-rule="evenodd"/>',
  swords: '<path d="M-10-94L10-94L14 35H35V48H10V85H-10V48H-35V35H-14Z" transform="rotate(40)"/><path d="M-10-94L10-94L14 35H35V48H10V85H-10V48H-35V35H-14Z" transform="rotate(-40)"/>',
};
/** Only validated enum values and hex colours enter this self-contained SVG. */
export function bannerSvg(design: BannerDesign): string {
  const d = readBannerDesign([{ key: DESIGN_KEY, value: JSON.stringify(design) }]);
  const divisions = { plain: "", split: '<rect x="256" width="256" height="512"/>', quartered: '<path d="M256 0H512V256H256ZM0 256H256V512H0Z"/>', cross: '<path d="M218 0H294V512H218ZM0 218H512V294H0Z"/>', diagonal: '<path d="M0 0H96L512 416V512H416L0 96Z"/>' };
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><defs><clipPath id="cloth"><path d="${SHAPES[d.shape]}"/></clipPath></defs><g clip-path="url(#cloth)"><rect width="512" height="512" fill="${d.field}"/><g fill="${d.secondary}">${divisions[d.division]}</g></g>${d.border ? `<path d="${SHAPES[d.shape]}" fill="none" stroke="${d.ink}" stroke-width="8" stroke-linejoin="round"/>` : ""}<g transform="translate(${d.shape === "pennant" ? 194 : 256} 246)" fill="${d.ink}">${EMBLEMS[d.emblem]}</g></svg>`;
}
export async function renderBanner(design: BannerDesign, format: "image/webp" | "image/png" = "image/webp"): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([bannerSvg(design)], { type: "image/svg+xml" }));
  try {
    const image = new Image(); image.src = url; await image.decode();
    const canvas = document.createElement("canvas"); canvas.width = 512; canvas.height = 512;
    const ctx = canvas.getContext("2d"); if (!ctx) throw new Error("The banner could not be rendered.");
    ctx.drawImage(image, 0, 0);
    return await new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("The banner could not be exported.")), format, 0.95));
  } finally { URL.revokeObjectURL(url); }
}