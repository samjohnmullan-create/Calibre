import { useEffect, useRef, useState } from "react";
import { SparkButton } from "@/components/ek/SparkButton";
import { suggestTerrainBrush } from "./terrain-brush.functions";
import {
  library,
  catalog,
  recipe,
  pattern,
  channels,
  paintSummary,
  type Recipe,
} from "./terrain-biomes";
import type { Mark, Subject, Surface } from "./terrain-lab";
import type { terrainTexture } from "./terrain-texture";

type Paint = ReturnType<typeof terrainTexture>;
function swatch(c: HTMLCanvasElement, b: Recipe) {
  const g = c.getContext("2d")!,
    image = g.createImageData(96, 64),
    rgb = channels(b.color);
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 96; x++) {
      const k = (y * 96 + x) * 4,
        n =
          pattern(
            catalog.get(b.biome)!.family,
            x / 6,
            y / 6,
            b.variant,
            b.density,
          ) * 100;
      for (let i = 0; i < 3; i++) image.data[k + i] = rgb[i] + n;
      image.data[k + 3] = 255;
    }
  g.putImageData(image, 0, 0);
}
function Preview({ b }: { b: Recipe }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current) swatch(ref.current, b);
  }, [b]);
  return (
    <canvas
      ref={ref}
      width={96}
      height={64}
      aria-label={b.biome + " texture"}
    />
  );
}
export function TerrainPalette({
  b,
  set,
  texture,
  art,
  span,
  marks,
  entries,
  subject,
  s,
  z,
}: {
  b: Recipe;
  set: (v: Recipe) => void;
  texture: Paint;
  art: HTMLCanvasElement;
  span: number;
  marks: Mark[];
  entries: Subject[];
  subject?: Subject;
  s: Surface;
  z: Float32Array;
}) {
  const [prompt, describe] = useState(""),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [draft, review] = useState<{ brush: Recipe; reason: string }>();
  const [family, filter] = useState(catalog.get(b.biome)!.family);
  const w = art.width,
    h = art.height;
  async function ask() {
    wait(true);
    fail("");
    review(undefined);
    try {
      const small = document.createElement("canvas"),
        k = Math.min(1, 896 / Math.max(w, h));
      small.width = Math.round(w * k);
      small.height = Math.round(h * k);
      small.getContext("2d")!.drawImage(art, 0, 0, small.width, small.height);
      const cells = Array.from({ length: 12 }, (_, y) =>
        Array.from({ length: 16 }, (_, x) => {
          const u = (x + 0.5) / 16,
            v = (y + 0.5) / 12,
            i = Math.floor(v * h) * w + Math.floor(u * w);
          return [
            texture.ids[i] || (texture.sea[i] ? -1 : 0),
            Math.round(
              100 * z[Math.floor(v * s.rows) * s.cols + Math.floor(u * s.cols)],
            ),
          ];
        }),
      );
      const strokes = paintSummary(texture.ids, marks, span / w)
        .sort((a, b) => b.areaM2 - a.areaM2)
        .slice(0, 24)
        .map(({ stroke, areaM2, mark }) => ({
          stroke,
          areaM2: Math.round(areaM2),
          ...mark.recipe,
          lore: entries.find((e) => e.id === mark.entry)?.name.slice(0, 60),
        }));
      const context = JSON.stringify({
        widthMetres: span,
        selected: subject?.name.slice(0, 80),
        grid: "North first. Cells contain stroke id (0 unpainted, -1 water) and relative height percent",
        cells,
        strokes,
        waterways: marks
          .filter((m) => m.kind === "River")
          .slice(-12)
          .map((m) => ({
            metres: m.widthM,
            start: m.points[0],
            end: m.points.at(-1),
          })),
      });
      const r = await suggestTerrainBrush({
        data: { prompt, image: small.toDataURL("image/jpeg", 0.82), context },
      });
      if (!r.ok) fail(r.error);
      else
        review({
          brush: { ...recipe(r.suggestion.biome), ...r.suggestion },
          reason: r.reason,
        });
    } catch {
      fail("Could not request this brush. Check your connection and retry.");
    } finally {
      wait(false);
    }
  }

  let count = 0;
  for (let i = 0; i < marks.length; i++)
    if (marks[i].recipe?.biome === b.biome) count++;
  return (
    <div className="tl-palette">
      <div className="tl-picks">
        <Preview b={b} />
        <label>
          Terrain
          <select
            value={family}
            onChange={(e) => {
              const next = library.find((x) => x.family === e.target.value)!;
              filter(next.family);
              set(recipe(next.name));
            }}
          >
            {Array.from(new Set(library.map((s) => s.family))).map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </label>
        <label>
          Texture
          <select value={b.biome} onChange={(e) => set(recipe(e.target.value))}>
            {library
              .filter((s) => s.family === family)
              .map((s) => (
                <option key={s.name}>{s.name}</option>
              ))}
          </select>
        </label>
        <label>
          Variation
          <select
            value={b.variant}
            onChange={(e) => set({ ...b, variant: +e.target.value })}
          >
            {[0, 1, 2, 3].map((i) => (
              <option key={i} value={i}>
                {i + 1}
              </option>
            ))}
          </select>
        </label>
      </div>
      <small>
        {b.climate} ·{" "}
        {family === "Water"
          ? "Water only"
          : "Land only · use Land first on open water"}{" "}
        · {subject ? "Linked to " + subject.name : "No lore selected"} · {count}{" "}
        strokes
      </small>
      <details>
        <summary>Brush properties & protection</summary>
        <div className="tl-controls">
          {(
            [
              ["density", "Density"],
              ["moisture", "Moisture"],
              ["roughness", "Edge irregularity"],
              ["min", "Min height"],
              ["max", "Max height"],
              ["slope", "Max slope"],
            ] as const
          ).map(([key, label]) => (
            <label key={key}>
              {label} · {b[key]}%
              <input
                type="range"
                min={key === "max" ? b.min : 0}
                max={key === "min" ? b.max : 100}
                value={b[key]}
                onChange={(e) => set({ ...b, [key]: +e.target.value })}
              />
            </label>
          ))}
          <label>
            Tint
            <input
              type="color"
              value={b.color}
              onChange={(e) => set({ ...b, color: e.target.value })}
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={b.protect}
              onChange={(e) => set({ ...b, protect: e.target.checked })}
            />{" "}
            Protect this paint from later brushes
          </label>
        </div>
      </details>
      <details>
        <summary>Spark · Design a brush</summary>
        <p>
          Send a map preview, biome and elevation samples, waterways and linked
          names to Spark. Review the proposal before painting.
        </p>
        <textarea
          maxLength={700}
          aria-label="Describe terrain"
          value={prompt}
          onChange={(e) => describe(e.target.value)}
          placeholder="Silver forest with a dense canopy and dry violet undergrowth"
        />
        <SparkButton
          actions={["text"]}
          disabled={busy || !prompt.trim()}
          onClick={ask}
        >
          {busy ? "Designing…" : "Suggest brush"}
        </SparkButton>
        {error && <p role="alert">{error}</p>}
        {draft && (
          <div className="tl-picks">
            <Preview b={draft.brush} />
            <div>
              {draft.brush.biome} · {draft.reason}
            </div>
            <button
              onClick={() => {
                set(draft.brush);
                filter(catalog.get(draft.brush.biome)!.family);
                review(undefined);
              }}
            >
              Use brush
            </button>
          </div>
        )}
      </details>
    </div>
  );
}
