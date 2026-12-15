/**
 * Transparent, map-aligned hillshade for choosing positions on top of the
 * existing artwork. This is a separate overlay, never a change to the art.
 */
export function placementShade(
  heights: Float32Array,
  land: Uint8Array,
  width: number,
  height: number,
) {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    width * height > 1_048_576 ||
    heights.length !== width * height ||
    heights.length !== land.length
  )
    throw Error("Invalid elevation guide grid.");

  const rgba = new Uint8ClampedArray(heights.length * 4);
  let low = Infinity;
  let high = 0;
  for (let i = 0; i < land.length; i++) {
    if (!land[i]) continue;
    low = Math.min(low, heights[i]);
    high = Math.max(high, heights[i]);
  }
  if (!Number.isFinite(low) || !Number.isFinite(high)) return rgba;
  // Use the relief range to keep short hills legible on local maps and
  // mountains legible at world scale. Magnification never depends on zoom.
  const vertical = Math.max(22, Math.min(300, (high - low) / 24));
  for (let i = 0; i < land.length; i++) {
    if (!land[i]) continue;
    const z = heights[i];
    const x = i % width;
    // Replicate land height over the edge for the gradient only. Sampling
    // zero on the far side of a coast or lake creates a false cliff.
    const west = x && land[i - 1] ? heights[i - 1] : z;
    const east = x + 1 < width && land[i + 1] ? heights[i + 1] : z;
    const north = i >= width && land[i - width] ? heights[i - width] : z;
    const south = i + width < land.length && land[i + width] ? heights[i + width] : z;
    const dx = (east - west) / vertical;
    const dy = (south - north) / vertical;
    const sun = (0.65 * dx + 0.57 * dy + 0.5) / Math.sqrt(1 + dx * dx + dy * dy);
    const crest = Math.max(
      -0.12,
      Math.min(0.12, (4 * z - west - east - north - south) / (6 * vertical)),
    );
    const relief = sun - 0.5 + crest;
    // Warm the highlands slightly even on a level plateau. Let flat lowlands
    // show through unchanged, including terrain painted beneath the guide.
    const altitude = Math.max(0, Math.min(1, (z - low) / Math.max(600, high - low)));
    const light = Math.min(0.52, Math.max(0, relief) + 0.21 * altitude);
    const shade = Math.min(0.51, Math.max(0, -relief) * 0.57);
    const shine = light * (1 - shade);
    const alpha = shine + shade;
    if (!alpha) continue;
    const p = 4 * i;
    rgba[p] = (255 * shine + 22 * shade) / alpha;
    rgba[p + 1] = (248 * shine + 33 * shade) / alpha;
    rgba[p + 2] = (222 * shine + 51 * shade) / alpha;
    rgba[p + 3] = 255 * alpha;
  }
  return rgba;
}
