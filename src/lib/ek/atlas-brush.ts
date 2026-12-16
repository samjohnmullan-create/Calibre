import type { Stroke } from "./atlas-drawing";
import { paintScatter, scatterDabs } from "./atlas-scatter";

type Ink = string | CanvasPattern;

/** A stroke has one outer footprint in the preview, saved painting and generation
 * guide. Feather is the percentage of its radius reserved for the transition. */
export function paintBrush(
  ctx: CanvasRenderingContext2D,
  stroke: Stroke,
  ink: Ink,
  width: number,
  height: number,
  options?: { edge?: CanvasPattern; overArt: boolean },
) {
  if (!stroke.points.length) return;
  const diameter = stroke.width * height;
  const [x, y] = stroke.points[0];
  const dots = stroke.tip === "scatter" && stroke.brush !== "erase" ? scatterDabs(stroke) : null;
  const line = !dots && stroke.points.length > 1;
  ctx.save();
  if (options?.overArt && stroke.brush === "erase")
    ctx.globalCompositeOperation = "destination-out";
  ctx.lineCap = ctx.lineJoin = "round";
  if (line) {
    ctx.beginPath();
    ctx.moveTo(x * width, y * height);
    for (let i = 1; i < stroke.points.length; i++) {
      const p = stroke.points[i];
      ctx.lineTo(p[0] * width, p[1] * height);
    }
  }
  function pass(fraction: number, opacity: number, colour = ink) {
    ctx.globalAlpha = opacity;
    if (line) {
      ctx.strokeStyle = colour;
      ctx.lineWidth = diameter * fraction;
      ctx.stroke();
    } else {
      ctx.fillStyle = colour;
      if (dots) paintScatter(ctx, dots, width, height, fraction);
      else {
        ctx.beginPath();
        ctx.arc(x * width, y * height, (diameter * fraction) / 2, 0, 2 * Math.PI);
        ctx.fill();
      }
    }
  }

  const edge = options?.edge;
  if (stroke.tip === "crisp" || stroke.feather === 0) {
    pass(1, 1);
  } else if (stroke.feather !== undefined) {
    // Work inwards. Keep a positive centre even at 100% as canvas ignores
    // zero lineWidth and would otherwise repeat the preceding stroke.
    const fade = stroke.feather / 100;
    const steps = dots ? 6 : Math.max(4, Math.min(20, Math.ceil((diameter * fade) / 3)));
    let prior = 0;
    for (let i = 0; i < steps; i++) {
      const t = (i + 0.5) / steps;
      const coverage = t * t * (3 - 2 * t);
      // Each pass sits on top of the preceding ones. Solve for its alpha
      // so overlap gives the requested smooth falloff, including on a bend.
      const alpha = (coverage - prior) / (1 - prior);
      const textured = edge && t < 0.8;
      pass(
        1 - (i / steps) * fade,
        textured ? Math.min(1, alpha * 1.65) : alpha,
        textured ? edge : ink,
      );
      prior = coverage;
    }
    if (fade < 1) pass(1 - fade, 1);
  } else if (
    options &&
    !dots &&
    typeof ink !== "string" &&
    diameter >= 8 &&
    stroke.brush !== "erase"
  ) {
    // Preserve the original fixed falloff for paintings saved before Feather.
    if (edge) {
      for (let i = 0; i < 9; i++) pass(1 - i * 0.06, 0.07 + 0.011 * i * i, edge);
      pass(0.49, 0.48);
      pass(0.43, 1);
    } else {
      pass(1, 0.13);
      pass(0.95, 0.28);
      pass(0.9, 0.5);
      pass(0.85, 0.7);
      pass(0.8, 1);
    }
  } else pass(1, 1);
  ctx.restore();
}
