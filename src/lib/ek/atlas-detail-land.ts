import { artworkLandMask } from "./map-artwork-mask";
import { coastStrip, plannedLandMask } from "./world-geography";
import { detailCoastAgreement, detailLandRetention, detailLandSafe } from "./atlas-detail-context";
import type { WorldPlan } from "./world-plan";

type Coast = Pick<WorldPlan, "landmasses" | "lakes">;

// In a sea-heavy crop the general artwork classifier can flood through
// entire dark forests. Resolve green-dominant canopy before comparing
// either image with geography. Blue and turquoise remain water.
export function detailArtworkMask(pixels: Uint8ClampedArray, w: number, h: number) {
  const mask = artworkLandMask(pixels, w, h);
  for (let i = 0; i < mask.length; i++) {
    if (mask[i]) continue;
    const k = 4 * i, r = pixels[k], g = pixels[k + 1], b = pixels[k + 2];
    if (pixels[k + 3] >= 250 && g >= Math.max(r, b) + 12 && b <= r + 8) mask[i] = 1;
  }
  return mask;
}

/** A large mainland can conceal a completely lost island in an aggregate
 * score. Compare each connected piece independently, using the same minimum
 * evidence and retention threshold as the whole frame. */
export function inspectDetailLand(expected: Uint8Array, source: Uint8Array, draft: Uint8Array, w: number) {
  const n = expected.length;
  if (!w || n % w || n !== source.length || n !== draft.length) throw Error("Invalid detail land masks.");
  const baseline = detailLandRetention(expected, source);
  const landRetention = baseline != null && detailLandSafe(baseline) ? detailLandRetention(expected, draft) : null;
  const visited = new Uint8Array(n), queue = new Uint32Array(n);
  let restore: Uint8Array | undefined;
  let land = 0, replaced = 0, missingPieces = 0;
  let end = 0;
  function visit(i: number) {
    if (expected[i] && !visited[i]) { visited[i] = 1; queue[end++] = i; }
  }
  for (let i = 0; i < n; i++) {
    if (!expected[i] || visited[i]) continue;
    end = 0;
    visit(i);
    let known = 0, kept = 0;
    for (let j = 0; j < end; j++) {
      const p = queue[j];
      known += source[p]; kept += draft[p];
      if (p % w) visit(p - 1);
      if (p % w < w - 1) visit(p + 1);
      if (p >= w) visit(p - w);
      if (p + w < n) visit(p + w);
    }
    land += end;
    if (end < 8 || !detailLandSafe(Math.round(100 * known / end)) ||
        detailLandSafe(Math.round(100 * kept / end))) continue;
    missingPieces++;
    restore ??= new Uint8Array(n);
    // A few isolated marks, often the automatic sand trace, are not new terrain.
    const lost = kept < end * .1;
    for (let j = 0; j < end; j++) {
      const p = queue[j];
      if (lost || (!draft[p] && source[p])) { restore[p] = 255; replaced++; }
    }
  }
  return {
    landRetention, missingPieces, restore,
    coastAgreement: detailCoastAgreement(expected, draft),
    originalOnly: !!land && replaced === land,
  };
}

type Inspection = ReturnType<typeof inspectDetailLand>;

export function canUseDetailLand(review: {landRetention?: number | null; missingPieces?: number}) {
  return detailLandSafe(review.landRetention) && !review.missingPieces;
}

/** Crossfade only the inside boundary of a repaired patch. On the ocean
 * side the native coastline, including lake holes, is the final clip. */
function feather(restore: Uint8Array, expected: Uint8Array, w: number) {
  const result = restore.slice();
  for (let p = 0; p < restore.length; p++) {
    if (!restore[p]) continue;
    for (const q of [p-w, p+w, p-1, p+1]) {
      if (Math.abs(q%w - p%w) > 1) continue;
      // Extend by one sample to cover mixed shore pixels. The native
      // mask still prevents any writes outside registered terrain.
      if (q >= 0 && q < result.length && !restore[q]) result[q] = expected[q] ? 90 : 255;
    }
  }
  return result;
}

export function restoreLandStrip(
  pixels: Uint8ClampedArray, original: Uint8ClampedArray, land: Uint8Array,
  weight: Uint8Array, columns: number, width: number, height: number, top: number,
) {
  const rows = weight.length / columns;
  for (let i = 0; i < land.length; i++) {
    if (!land[i] || original[4*i+3] < 250) continue;
    const x = Math.floor((i%width + .5) * columns / width);
    const y = Math.floor((top + Math.floor(i/width) + .5) * rows / height);
    const alpha = weight[y*columns + x] / 255;
    if (!alpha) continue;
    for (let k = i*4; k < i*4+4; k++) pixels[k] += (original[k] - pixels[k]) * alpha;
  }
}

function report(check: Inspection) {
  return { landRetention: check.landRetention, coastAgreement: check.coastAgreement, missingPieces: check.missingPieces };
}

/** Use the clean crop taken before cyan guides, labels and mask paint.
 * Only allocate a full-size canvas when the registered land check fails.
 * The repaired pixels must pass a fresh independent image review. */
export async function reviewRegionLand(
  img: HTMLImageElement, original: HTMLImageElement, coast: Coast, aspect: number,
) {
  const width = img.naturalWidth, height = img.naturalHeight;
  const longest = Math.min(640, Math.max(width, height));
  const w = Math.max(2, Math.round(longest * Math.min(1, aspect)));
  const h = Math.max(2, Math.round(longest * Math.min(1, 1/aspect)));
  const expected = plannedLandMask(coast, w, h);
  const sample = document.createElement("canvas");
  sample.width = w; sample.height = h;
  const g = sample.getContext("2d", { willReadFrequently: true });
  if (!g) throw Error("Cannot check the island outline.");
  function read(image: CanvasImageSource) {
    g!.clearRect(0, 0, w, h);
    g!.imageSmoothingQuality = "high";
    g!.drawImage(image, 0, 0, w, h);
    return detailArtworkMask(g!.getImageData(0, 0, w, h).data, w, h);
  }
  const full = document.createElement("canvas"), strip = document.createElement("canvas");
  try {
    const source = read(original);
    const check = inspectDetailLand(expected, source, read(img), w);
    if (!check.restore || width * height > 16777216 || Math.max(width, height) > 8192 ||
        Math.min(width, height) < 2 || Math.abs(Math.log(original.naturalWidth / original.naturalHeight / aspect)) >= .04)
      return report(check);
    const weight = feather(check.restore, expected, w);
    full.width = strip.width = width; full.height = height; strip.height = 128;
    const f = full.getContext("2d", { willReadFrequently: true });
    const s = strip.getContext("2d", { willReadFrequently: true });
    if (!f || !s) return report(check);
    f.drawImage(img, 0, 0);
    let lastYield = performance.now();
    for (let top = 0; top < height;) {
      const rows = height - top === 129 ? 127 : Math.min(128, height - top);
      const from = Math.floor(top*h/height), to = Math.ceil((top+rows)*h/height);
      if (weight.subarray(from*w, to*w).some(Boolean)) {
        const land = coastStrip(coast, width, height, top, rows);
        s.clearRect(0, 0, width, rows);
        s.drawImage(original, 0, -top, width, height);
        const pixels = f.getImageData(0, top, width, rows);
        restoreLandStrip(pixels.data, s.getImageData(0, 0, width, rows).data, land, weight, w, width, height, top);
        f.putImageData(pixels, 0, top);
      }
      top += rows;
      if (performance.now() - lastYield > 55) {
        await new Promise(resolve => setTimeout(resolve, 0));
        lastYield = performance.now();
      }
    }
    const after = inspectDetailLand(expected, source, read(full), w);
    if (!canUseDetailLand(after)) return report(check);
    const url = full.toDataURL("image/png");
    if (!url.startsWith("data:image/png;base64,")) return report(check);
    return { ...report(after), recovery: { url, originalOnly: check.originalOnly } };
  } finally {
    full.width = strip.width = sample.width = 1;
  }
}
