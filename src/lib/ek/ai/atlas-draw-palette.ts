import type { Brush, DrawLand } from "../atlas-drawing";
import { paintScatter } from "../atlas-scatter";

export const TERRAIN_LABELS: Record<Exclude<Brush, "erase">, string> = {
  grassland: "Grassland",
  forest: "Forest",
  jungle: "Jungle",
  savanna: "Savanna",
  mountain: "Mountains",
  cliff: "Cliffs",
  volcano: "Volcano",
  earth: "Earth",
  beach: "Beach",
  desert: "Desert",
  tundra: "Tundra",
  snow: "Snow",
  glacier: "Glacier",
  river: "River",
  lake: "Lake",
  marsh: "Marsh",
  meadow: "Meadow",
  heather: "Heather",
  taiga: "Taiga",
  autumn: "Autumn",
  redsand: "Red sand",
  saltflat: "Salt flats",
  badlands: "Badlands",
  scree: "Scree",
  mangrove: "Mangroves",
  peat: "Peat bog",
  moss: "Moss",
  basalt: "Basalt",
  farmland: "Farmland",
  cobblestone: "Cobblestone",
  blight: "Blight",
  crystal: "Crystals",
};

// Stable, distinct keys for the image model's paint guide. The visible
// editor samples texture tiles independently of these reference colours.
export const DRAW_LAND_FILL = "#ddc997";
export const DRAW_BRUSH_COLOURS: Record<Brush, string> = {
  mountain: "#7e4c32",
  forest: "#27643d",
  cliff: "#4b425b",
  beach: "#f9e99b",
  river: "#176ddd",
  lake: "#2766a4",
  desert: "#d48233",
  snow: "#fcfdff",
  volcano: "#bd3028",
  marsh: "#50958e",
  grassland: "#93b64c",
  glacier: "#90d5f1",
  savanna: "#c6a245",
  tundra: "#908563",
  jungle: "#084b36",
  earth: "#974f25",
  meadow: "#4dda66",
  heather: "#bc65b6",
  taiga: "#075e69",
  autumn: "#f1981d",
  redsand: "#ef5a36",
  saltflat: "#d9cce6",
  badlands: "#aa395d",
  scree: "#8a99ad",
  mangrove: "#0faf7b",
  peat: "#522e19",
  moss: "#50941e",
  basalt: "#232833",
  farmland: "#e5d536",
  cobblestone: "#b2af98",
  blight: "#701674",
  crystal: "#3eecde",
  erase: DRAW_LAND_FILL,
};

export function landPath(
  ctx: CanvasRenderingContext2D,
  land: DrawLand,
  width = ctx.canvas.width,
  height = ctx.canvas.height,
) {
  ctx.beginPath();
  land.ring.forEach(([x, y], i) => {
    if (i) ctx.lineTo(x * width, y * height);
    else ctx.moveTo(x * width, y * height);
  });
  ctx.closePath();
}

/** Both the editor and the reference use the same paint order, dot radius,
 * round joins and edge clipping. Erasing reveals unpainted land. */
export function paintLandGuide(
  ctx: CanvasRenderingContext2D,
  land: DrawLand,
  width = ctx.canvas.width,
  height = ctx.canvas.height,
  ground: string | CanvasPattern = DRAW_LAND_FILL,
) {
  ctx.save();
  landPath(ctx, land, width, height);
  ctx.clip();
  ctx.fillStyle = ground;
  ctx.fillRect(0, 0, width, height);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  for (const stroke of land.strokes) {
    if (!stroke.points.length) continue;
    const diameter = stroke.width * height;
    const [x, y] = stroke.points[0];
    const colour = stroke.brush === "erase" ? ground : DRAW_BRUSH_COLOURS[stroke.brush];
    if (stroke.tip === "scatter" && stroke.brush !== "erase") {
      ctx.fillStyle = colour;
      paintScatter(ctx, stroke, width, height);
      continue;
    }
    ctx.beginPath();
    if (stroke.points.length === 1) {
      ctx.arc(x * width, y * height, diameter / 2, 0, Math.PI * 2);
      ctx.fillStyle = colour;
      ctx.fill();
    } else {
      ctx.lineWidth = diameter;
      ctx.strokeStyle = colour;
      ctx.moveTo(x * width, y * height);
      for (let i = 1; i < stroke.points.length; i++)
        ctx.lineTo(stroke.points[i][0] * width, stroke.points[i][1] * height);
      ctx.stroke();
    }
  }
  ctx.restore();
}

// The same square in normalised map space is a 2:1 crop in pixel space.
// Small islands get the entire native rendering budget too.
export function drawFrame(land: DrawLand) {
  const xs = land.ring.map((p) => p[0]),
    ys = land.ring.map((p) => p[1]);
  const l = Math.min(...xs),
    r = Math.max(...xs),
    t = Math.min(...ys),
    b = Math.max(...ys);
  const span = Math.min(1, Math.max(0.015, 1.16 * Math.max(r - l, b - t)));
  const start = (mid: number) => Math.max(0, Math.min(mid - span / 2, 1 - span));
  return { x: start((l + r) / 2), y: start((t + b) / 2), span };
}
