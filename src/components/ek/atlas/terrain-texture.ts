import { allowed, pattern, channels, catalog, mixEdge } from "./terrain-biomes";
import { classify, shoreMix, type Shore } from "./terrain-shores";
import { falloff, type TerrainScale } from "./terrain-scale";
import { hash, noise, unit, type Mark, type Surface } from "./terrain-lab";

function layer(w: number, h: number) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  return canvas.getContext("2d", { willReadFrequently: true })!;
}

// Keep the water classification independent of labels and the display palette.
export function shoreDistances(w: number, h: number, sea: Uint8Array) {
  // Mark both sides first, then propagate diagonal and axial distances.
  const d = new Float32Array(w * h);
  d.fill(4096);
  for (let i = 0; i < d.length; i++) {
    if (i % w && sea[i] !== sea[i - 1]) d[i] = d[i - 1] = 0;
    if (i >= w && sea[i] !== sea[i - w]) d[i] = d[i - w] = 0;
  }
  for (const step of [1, -1]) {
    for (
      let i = step === 1 ? 0 : d.length - 1;
      i >= 0 && i < d.length;
      i += step
    ) {
      if (!d[i]) continue;
      const prev = i - step * w,
        x = i % w;
      if (x - step >= 0 && x - step < w) d[i] = Math.min(d[i], d[i - step] + 1);
      if (prev < 0 || prev >= d.length) continue;
      d[i] = Math.min(d[i], d[prev] + 1);
      if (x > 0) d[i] = Math.min(d[i], d[prev - 1] + Math.SQRT2);
      if (x < w - 1) d[i] = Math.min(d[i], d[prev + 1] + Math.SQRT2);
    }
  }
  return d;
}
export function terrainTexture(
  s: Surface,
  marks: Mark[],
  heights: Float32Array,
  satellite: boolean,
  physical: TerrainScale,
  style: Shore = "Automatic",
) {
  const { width: w, height: h } = s.canvas,
    scale = Math.max(w, h) / 960;
  const { frame, canopy, beach, surf } = physical,
    resolution = frame.metres / w;
  const cosine = Math.cos(frame.angle),
    sine = Math.sin(frame.angle);
  function field(x: number, y: number, size: number) {
    if (size <= resolution) return 0;
    const worldX = frame.origin[0] + (x * cosine - y * sine) * resolution;
    const worldY = frame.origin[1] + (x * sine + y * cosine) * resolution;
    return (
      (noise(worldX / size, worldY / size) - 0.5) * unit(size / resolution - 1)
    );
  }
  const shore = new Uint8Array(w * h * 4);
  const ctx = layer(w, h),
    flow = layer(w, h),
    mask = layer(w, h);
  ctx.drawImage(s.canvas, 0, 0);
  const img = ctx.getImageData(0, 0, w, h),
    data = img.data,
    sea = new Uint8Array(w * h);
  for (let i = 0; i < sea.length; i++) {
    const a = i * 4;
    sea[i] =
      s.water?.[i] ??
      +(
        data[a + 2] > data[a] + 20 &&
        data[a + 2] > data[a + 1] - 8 &&
        data[a + 3] > 0
      );
  }
  const ids = new Uint16Array(w * h),
    locked = new Uint8Array(w * h);
  let banks: Uint8ClampedArray | undefined;
  if (marks.some((m) => m.kind === "River") && marks.some((m) => m.recipe)) {
    mask.strokeStyle = "white";
    mask.lineCap = "round";
    for (const m of marks)
      if (m.kind === "River") {
        mask.lineWidth =
          (m.size ?? 4) * scale +
          Math.max(1, Math.min(w * 0.05, 40 / resolution));
        mask.beginPath();
        for (const [x, y] of m.points) mask.lineTo(x * w, y * h);
        mask.stroke();
      }
    banks = mask.getImageData(0, 0, w, h).data;
  }
  for (const [stroke, m] of marks.entries()) {
    const b = m.recipe,
      spec = b && catalog.get(b.biome),
      rgbPaint = b && channels(b.color);
    const grainSize = Math.max(resolution * 3, m.canopyM ?? canopy);

    if (
      !m.points.length ||
      !["Biome", "Land", "Sea", "Forest", "Ridge", "Lower", "Shore"].includes(
        m.kind,
      )
    )
      continue;
    const radius = ((m.size ?? 64) * scale) / 2,
      blur = (radius * (m.feather ?? 50)) / 350;
    let left = w,
      right = 0,
      top = h,
      bottom = 0;
    mask.clearRect(0, 0, w, h);
    mask.beginPath();
    for (const [x, y] of m.points) {
      left = Math.min(left, x * w);
      right = Math.max(right, x * w);
      top = Math.min(top, y * h);
      bottom = Math.max(bottom, y * h);
      mask.lineTo(x * w, y * h);
    }
    mask.lineCap = mask.lineJoin = "round";
    mask.lineWidth = 2 * radius;
    mask.filter = blur > 0.3 ? "blur(" + blur + "px)" : "none";
    if (m.points.length === 1) {
      mask.arc(left, top, radius, 0, 2 * Math.PI);
      mask.fill();
    } else mask.stroke();
    const pad = radius + blur * 3 + 2,
      x0 = Math.max(0, Math.floor(left - pad)),
      y0 = Math.max(0, Math.floor(top - pad)),
      mw = Math.min(w, Math.ceil(right + pad)) - x0,
      mh = Math.min(h, Math.ceil(bottom + pad)) - y0;
    const target =
      m.shore && m.shore !== "Automatic" ? shoreMix(m.shore, 0, 0) : [0, 0, 0];
    const brush = mask.getImageData(x0, y0, mw, mh).data;
    for (let j = 0; j < mh; j++)
      for (let i = 0; i < mw; i++) {
        const opacity = brush[(j * mw + i) * 4 + 3] / 255;
        if (!opacity) continue;
        const x = x0 + i,
          y = y0 + j,
          k = y * w + x;
        if (m.kind === "Biome") {
          if (!spec || !b || !rgbPaint || locked[k]) continue;
          const p =
            Math.min(s.cols - 2, Math.floor((x / w) * (s.cols - 1))) +
            Math.min(s.rows - 2, Math.floor((y / h) * (s.rows - 1))) * s.cols;
          const slope = Math.min(
            100,
            Math.hypot(
              heights[p + 1] - heights[p],
              heights[p + s.cols] - heights[p],
            ) * 1100,
          );
          if (!allowed(b, heights[p], slope, !!sea[k])) continue;
          const u =
            (frame.origin[0] + (x * cosine - y * sine) * resolution) /
            grainSize;
          const v =
            (frame.origin[1] + (x * sine + y * cosine) * resolution) /
            grainSize;
          const amount =
            (mixEdge(opacity, b.roughness, noise(u * 0.6, v * 0.6)) *
              (m.strength ?? 85)) /
            100;
          const relief =
            pattern(spec.family, u, v, b.variant, b.density) * 90 +
            (hash(x, y) - 0.5) * 11;
          const wet = (banks?.[k * 4 + 3] ?? 0) / 255;
          const moisture = (b.moisture - spec.moisture) * 0.22;
          for (let c = 0; c < 3; c++) {
            const tint =
              rgbPaint[c] + relief + (c === 0 ? -moisture : moisture);
            const damp = spec.family === "Sand" ? [100, 127, 70] : [36, 96, 68];
            const target = tint + (damp[c] - tint) * wet * (sea[k] ? 0 : 0.45);
            data[k * 4 + c] += (target - data[k * 4 + c]) * amount;
          }
          data[k * 4 + 3] += amount * (255 - data[k * 4 + 3]);
          if (amount >= 0.05) {
            ids[k] = stroke + 1;
            if (b.protect) locked[k] = 1;
          }
          continue;
        }
        if (m.kind === "Shore") {
          const alpha =
            opacity * (m.shore === "Automatic" ? 1 : (m.strength ?? 100) / 100);
          const weights = target;
          for (let c = 0; c < 3; c++)
            shore[k * 4 + c] = Math.round(
              shore[k * 4 + c] * (1 - alpha) + weights[c] * 255 * alpha,
            );
          continue;
        }
        if (locked[k] || (m.kind === "Forest" && sea[k])) continue;
        const detail = field(
            x,
            y,
            m.kind === "Forest" ? (m.canopyM ?? canopy) : 35,
          ),
          grain = hash(x, y) - 0.5;
        const a =
          (unit(
            (opacity + detail * 0.25 + grain * 0.08) * Math.min(1, opacity * 5),
          ) *
            (m.strength ?? 80)) /
          100;
        const rgb =
          m.kind === "Sea"
            ? [16, 74, 95]
            : m.kind === "Land"
              ? [111, 139, 80]
              : m.kind === "Forest"
                ? [25, 74, 46]
                : m.kind === "Lower"
                  ? [86, 118, 70]
                  : [134, 126, 109];
        if (a > 0.35) {
          sea[k] = +(m.kind === "Sea");
          ids[k] = 0;
        }
        for (let c = 0; c < 3; c++)
          data[k * 4 + c] +=
            (rgb[c] + detail * 53 + grain * 39 - data[k * 4 + c]) * a;
        data[k * 4 + 3] += a * (255 - data[k * 4 + 3]);
      }
  }
  const dist = shoreDistances(w, h, sea),
    fx = flow.createImageData(w, h);
  const edited = marks.some(
    (m) => m.kind === "Land" || m.kind === "Sea" || m.kind === "Ridge",
  );
  const { cols, rows } = s;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x,
        k = i * 4,
        d = (dist[i] + 0.5) * resolution,
        water = sea[i];
      const coast = falloff(
        d,
        water ? Math.max(surf * 3, beach * 1.8) : beach,
        resolution,
      );
      fx.data[k] = fx.data[k + 1] = 128;
      fx.data[k + 2] = water ? 40 + 215 * falloff(d, surf, resolution) : 0;
      fx.data[k + 3] = 255;
      const grain = hash(x, y) - 0.5;
      let shade = 1,
        detail = 0;
      if (satellite && !water) {
        const u = (x / w) * (cols - 1),
          v = (y / h) * (rows - 1),
          a = Math.floor(u),
          b = Math.floor(v),
          index = b * cols + a;
        const dx =
          (heights[index + 1] - heights[index]) * (1 - v + b) +
          (heights[index + cols + 1] - heights[index + cols]) * (v - b);
        const dy =
          (heights[index + cols] - heights[index]) * (1 - u + a) +
          (heights[index + cols + 1] - heights[index + 1]) * (u - a);
        shade = 1 + Math.tanh((dx + dy) * 16) * 0.38;
        detail =
          grain * 19 * unit(12 / resolution) +
          field(x, y, canopy) * 17 +
          field(x, y, 60) * 12 +
          field(x, y, 1200) * 6;
      }
      let rock = 0,
        bay = 0;
      const painted = (shore[k] + shore[k + 1] + shore[k + 2]) / 255;
      if (coast > 0 && dist[i] < 4096) {
        const mix = classify(
          style,
          x,
          y,
          w,
          h,
          Math.max(3, Math.min(Math.min(w, h) / 5, (surf * 4) / resolution)),
          sea,
          heights,
          cols,
          rows,
        );
        for (let c = 0; c < 3; c++)
          shore[k + c] += Math.round(mix[c] * 255 * Math.max(0, 1 - painted));
        rock = shore[k + 1] / 255;
        bay = shore[k + 2] / 255;
        if (water) shore[k + 3] = Math.round(255 * unit(1 - d / surf));
      }
      const blend =
        satellite || edited || painted > 0 || style !== "Automatic"
          ? coast * (water ? 0.65 : 0.78)
          : 0;
      const tint = water
        ? [
            56 - 14 * rock + 12 * bay,
            174 - 76 * rock - 44 * bay,
            166 - 52 * rock - 46 * bay,
          ]
        : [
            223 - 134 * rock - 65 * bay,
            203 - 115 * rock - 46 * bay,
            155 - 69 * rock - 47 * bay,
          ];
      if (
        ids[i] &&
        marks[ids[i] - 1].recipe?.biome === "Lava field" &&
        coast > 0
      ) {
        tint[0] = 43;
        tint[1] = 44;
        tint[2] = 46;
      }
      for (let c = 0; c < 3; c++)
        data[k + c] =
          (data[k + c] * shade + detail) * (1 - blend) +
          (tint[c] + grain * 23) * blend;
    }
  ctx.putImageData(img, 0, 0);
  // Encode downstream distance on the unit circle for seamless animated highlights.
  flow.putImageData(fx, 0, 0);
  flow.lineCap = "round";
  for (const m of marks)
    if (m.kind === "River") {
      let length = 0;
      flow.lineWidth = (m.size ?? 4) * scale;
      const period = Math.max(12, (m.widthM ?? 12) * 3);
      if (flow.lineWidth < 0.5 || period < resolution * 2) continue;
      for (let i = 1; i < m.points.length; i++) {
        const [a, b] = m.points[i - 1],
          [x, y] = m.points[i],
          dx = (x - a) * w,
          dy = (y - b) * h;
        const len = Math.hypot(dx, dy),
          steps = Math.ceil(len / (2 * scale));
        for (let j = 0; j < steps; j++) {
          const phase =
            (((length + (len * j) / steps) * resolution) / period) *
            Math.PI *
            2;
          flow.strokeStyle =
            "rgb(" +
            Math.round(128 + 126 * Math.cos(phase)) +
            "," +
            Math.round(128 + 126 * Math.sin(phase)) +
            ",0)";
          flow.beginPath();
          flow.moveTo(a * w + (dx * j) / steps, b * h + (dy * j) / steps);
          flow.lineTo(
            a * w + (dx * (j + 1)) / steps,
            b * h + (dy * (j + 1)) / steps,
          );
          flow.stroke();
        }
        length += len;
      }
    }
  return { canvas: ctx.canvas, flow: flow.canvas, shore, ids, sea };
}
