// The preview uses the live, masked elevation grid. No artwork, generated
// terrain or map data is ever written by the renderer.
const palette = [
  [0, 93, 146, 105],
  [180, 117, 161, 103],
  [650, 166, 177, 111],
  [1300, 198, 169, 112],
  [2250, 164, 126, 94],
  [3200, 140, 124, 116],
  [3850, 178, 178, 178],
  [4550, 221, 226, 230],
  [6000, 242, 246, 247],
  [9000, 252, 254, 255],
];

// Interpolated colour per metre, shared across frames.
const tint = new Uint8ClampedArray(9001 * 3);
for (let j = 1; j < palette.length; j++) {
  const a = palette[j - 1],
    b = palette[j];
  for (let m = a[0]; m <= b[0]; m++) {
    const t = (m - a[0]) / (b[0] - a[0]);
    for (let c = 0; c < 3; c++) tint[m * 3 + c] = a[1 + c] + t * (b[1 + c] - a[1 + c]);
  }
}

function surface(heights: Float32Array, land: Uint8Array, w: number, h: number) {
  const pixels = new Uint8ClampedArray(w * h * 4);
  const z = new Float32Array(w * h);
  const distance = new Uint8Array(w * h);
  // A short chamfer distance transform gives shallows along either bank
  // without performing neighbourhood searches for every water pixel.
  for (let i = 0; i < z.length; i++) {
    if (land[i]) z[i] = Math.max(0, Math.min(9000, heights[i] || 0));
    else distance[i] = 40;
  }
  for (const dir of [1, -1]) {
    for (let i = dir === 1 ? 0 : z.length - 1; i >= 0 && i < z.length; i += dir) {
      if (land[i]) continue;
      const x = i % w,
        row = i - dir * w;
      const left = x - dir >= 0 && x - dir < w,
        right = x + dir >= 0 && x + dir < w;
      let d = distance[i];
      if (left) d = Math.min(d, distance[i - dir] + 3);
      if (row >= 0 && row < z.length) {
        d = Math.min(d, distance[row] + 3);
        if (left) d = Math.min(d, distance[row - dir] + 4);
        if (right) d = Math.min(d, distance[row + dir] + 4);
      }
      distance[i] = d;
    }
  }
  // Sweep the light from the north-west. Restrict the length of the
  // projected shadow so a high peak never hides an entire valley.
  const horizon = new Float32Array(w);
  for (let y = 0; y < h; y++) {
    let nw = 0;
    for (let x = 0; x < w; x++) {
      const i = y * w + x,
        p = i * 4,
        m = z[i];
      const shade = Math.min(1, Math.max(0, (nw - m - 155) / 500));
      const block = Math.max(m, Math.min(nw - 155, m + 1000));
      nw = horizon[x];
      horizon[x] = block;
      pixels[p + 3] = 255;
      if (!land[i]) {
        const shelf = (1 - distance[i] / 40) ** 2;
        const light = (1 - y / h) * 6 - shade * 12;
        pixels[p] = 25 + 49 * shelf + light;
        pixels[p + 1] = 68 + 91 * shelf + light;
        pixels[p + 2] = 100 + 70 * shelf + light;
        continue;
      }
      const west = x ? z[i - 1] : m,
        east = x < w - 1 ? z[i + 1] : m;
      const north = y ? z[i - w] : m,
        south = y < h - 1 ? z[i + w] : m;
      const dx = (east - west) / 460,
        dy = (south - north) / 460;
      const sun = (0.61 * dx + 0.51 * dy + 0.61) / Math.sqrt(dx * dx + dy * dy + 1);
      const curvature = Math.max(
        -0.14,
        Math.min(0.14, (4 * m - west - east - north - south) / 4300),
      );
      const factor = Math.max(0.42, 1 + 0.67 * (sun - 0.61) - 0.2 * shade + curvature);
      const k = Math.round(m) * 3;
      pixels[p] = tint[k] * factor;
      pixels[p + 1] = tint[k + 1] * factor;
      pixels[p + 2] = tint[k + 2] * factor + Math.max(0, 1 - factor) * 27;
    }
  }
  return { pixels, z };
}

// Orthographic view from the south-east. Each screen column is a vertical
// slice of the rotated terrain. Ray order along the slice is back to front,
// so nearer slopes naturally hide lower surfaces behind them.
function oblique(z: Float32Array, colors: Uint8ClampedArray, w: number, h: number) {
  const scale = 3,
    angle = 0.31,
    sin = Math.sin(angle),
    cos = Math.cos(angle);
  const depth = 0.59 * scale,
    rise = (scale * Math.min(w, h, 280)) / 40500;
  let top = 0;
  for (let i = 0; i < z.length; i++)
    top = Math.max(top, z[i] * rise - depth * ((i % w) * sin + Math.floor(i / w) * cos));
  const headroom = Math.ceil(top) + 2,
    rim = scale * 3;
  const width = Math.ceil(scale * (cos * w + sin * h)) + 2;
  const height = headroom + Math.ceil(depth * (cos * h + sin * w)) + rim + 2;
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let col = 1; col < width - 1; col++) {
    const u = (col - 0.5) / scale - sin * h;
    // Intersect x = u cos + v sin and y = -u sin + v cos with the map rectangle.
    const far = Math.max((-u * cos) / sin, (u * sin) / cos);
    const near = Math.min((w - u * cos) / sin, (h + u * sin) / cos);
    if (near <= far) continue;
    const steps = Math.ceil((near - far) * scale);
    let last = 0;
    for (let k = 0; k <= steps; k++) {
      const v = far + ((near - far) * k) / steps;
      const x = Math.max(0, Math.min(w - 1, u * cos + v * sin - 0.5));
      const y = Math.max(0, Math.min(h - 1, v * cos - u * sin - 0.5));
      const ix = Math.floor(x),
        iy = Math.floor(y);
      const a = iy * w + ix,
        b = ix + 1 < w ? a + 1 : a,
        c = iy + 1 < h ? a + w : a,
        d = c + (b - a);
      const sx = x - ix,
        sy = y - iy;
      const wa = (1 - sx) * (1 - sy),
        wb = sx * (1 - sy),
        wc = (1 - sx) * sy,
        wd = sx * sy;
      const m = z[a] * wa + z[b] * wb + z[c] * wc + z[d] * wd;
      const row = Math.round(headroom + v * depth - m * rise);
      if (k > 0 && row > last) {
        for (let channel = 0; channel < 3; channel++) {
          const value =
            colors[4 * a + channel] * wa +
            colors[4 * b + channel] * wb +
            colors[4 * c + channel] * wc +
            colors[4 * d + channel] * wd;
          for (let r = last; r < row; r++) pixels[(r * width + col) * 4 + channel] = value;
        }
        for (let r = last; r < row; r++) pixels[(r * width + col) * 4 + 3] = 255;
      }
      last = row;
    }
    // The front cut reveals the relief above a thin sea-level base.
    const sea = Math.round(headroom + near * depth);
    const side = (w - u * cos) / sin < (h + u * sin) / cos ? 0.8 : 1;
    for (let r = last; r < sea + rim; r++) {
      const i = (r * width + col) * 4;
      const f = side * (1 - (0.35 * (r - last)) / (sea + rim - last));
      pixels[i] = (r < sea ? 111 : 28) * f;
      pixels[i + 1] = (r < sea ? 83 : 52) * f;
      pixels[i + 2] = (r < sea ? 59 : 62) * f;
      pixels[i + 3] = 255;
    }
  }
  return { pixels, width, height };
}

export function sculptRelief(
  heights: Float32Array,
  land: Uint8Array,
  width: number,
  height: number,
  tilt: boolean,
) {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    width > 384 ||
    height > 384 ||
    heights.length !== width * height ||
    land.length !== heights.length
  )
    throw Error("Invalid terrain preview grid.");
  const { pixels, z } = surface(heights, land, width, height);
  return tilt ? oblique(z, pixels, width, height) : { pixels, width, height };
}
