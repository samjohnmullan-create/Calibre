import { mapFrame } from "@/components/ek/atlas/terrain-scale";
import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  signedUrl,
  useMaps,
  useLoreIndex,
  useFeatures,
  type MapRow,
} from "@/lib/ek/api";
import { displayArtworkPath } from "@/lib/ek/atlas-visual-revisions";
import { loadElevation } from "@/lib/ek/map-files";
import {
  heightfield,
  elevationPath,
  matchesMapArtwork,
} from "@/lib/ek/elevation";
import { TerrainLab } from "@/components/ek/atlas/TerrainLab";
import {
  sample,
  type Surface,
  type Mark,
} from "@/components/ek/atlas/terrain-lab";
export const Route = createFileRoute(
  "/_authenticated/p/$projectId/terrain-lab",
)({ staticData: { sitemap: false }, component: Lab });
const demo = [
  {
    id: "peak",
    type: "Mountain",
    name: "Glass Peak",
    summary: "Pilgrims follow a trail of black glass to the summit.",
  },
  {
    id: "vale",
    type: "Region",
    name: "Ember Vale",
    summary: "A sheltered valley of hot springs.",
  },
  {
    id: "bay",
    type: "Settlement",
    name: "Eastwatch",
    summary: "A signal tower guards the eastern pass. Select Pin to place it.",
  },
];
const pins: Mark[] = [
  {
    kind: "Boundary",
    entry: "vale",
    points: [
      [0.21, 0.51],
      [0.33, 0.46],
      [0.46, 0.56],
      [0.42, 0.71],
      [0.24, 0.69],
    ],
  },
  { kind: "Pin", entry: "peak", points: [[0.52, 0.43]] },
];
function Lab() {
  const { projectId } = Route.useParams();
  const maps = useMaps(projectId);
  const [id, pick] = useState(""),
    [example, set] = useState<Surface>();
  useEffect(() => {
    if (!id && !example) {
      const frame = requestAnimationFrame(() => set(sample()));
      return () => cancelAnimationFrame(frame);
    }
  }, [example, id]);
  const current = maps.data?.find((m) => m.id === id);
  return (
    <div className="tl-page">
      <Link to="/p/$projectId/atlas" params={{ projectId }}>
        ← Atlas
      </Link>
      <div className="tl-heading">
        <div>
          <h1>Atlas Terrain Lab</h1>
          <p>
            Draw in 2D or explore animated relief in 3D. Trial edits clear on
            exit or map change.
          </p>
        </div>
        <select
          aria-label="Choose terrain"
          value={id}
          onChange={(e) => pick(e.target.value)}
        >
          <option value="">Sample island · fictional lore</option>
          {maps.data?.map((m) => (
            <option key={m.id} value={m.id} disabled={!displayArtworkPath(m)}>
              {m.name}
              {displayArtworkPath(m) ? "" : " · needs artwork"}
            </option>
          ))}
        </select>
      </div>
      {maps.isError && (
        <button onClick={() => maps.refetch()}>Maps unavailable · Retry</button>
      )}
      {id ? (
        current ? (
          <Saved key={id} map={current} maps={maps.data ?? []} />
        ) : (
          <p>Map unavailable</p>
        )
      ) : example ? (
        <TerrainLab s={example} entries={demo} saved={pins} />
      ) : (
        <p>Building island…</p>
      )}
    </div>
  );
}
async function readSurface(
  project: string,
  id: string,
  path: string,
  base: string | null,
): Promise<Surface> {
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.src = await signedUrl(path);
  await image.decode();
  const canvas = document.createElement("canvas"),
    scale = Math.min(1, 2048 / Math.max(image.width, image.height));
  const w = (canvas.width = Math.max(1, Math.round(image.width * scale))),
    h = (canvas.height = Math.max(1, Math.round(image.height * scale)));
  canvas.getContext("2d")!.drawImage(image, 0, 0, w, h);
  const cols = Math.max(2, Math.round((256 * w) / Math.max(w, h))),
    rows = Math.max(2, Math.round((256 * h) / Math.max(w, h)));
  const model = await loadElevation(elevationPath(project, id)).catch(
    () => null,
  );
  if (model && matchesMapArtwork(model, base)) {
    const heights = heightfield(model, null, cols, rows, w / h).map((v) =>
      Math.max(0, Math.min(1, v / 6000)),
    );
    return {
      canvas,
      cols,
      rows,
      heights,
      source: "Saved elevation · scaled for display",
    };
  }
  return {
    canvas,
    cols,
    rows,
    heights: new Float32Array(cols * rows),
    source: "No matching elevation · try Ridge",
  };
}
function Saved({ map, maps }: { map: MapRow; maps: MapRow[] }) {
  const frame = useMemo(() => mapFrame(map, maps), [map, maps]);
  const lore = useLoreIndex(map.project_id),
    features = useFeatures(map.id);
  const [s, set] = useState<Surface>(),
    [error, fail] = useState(false),
    [retry, again] = useState(0);
  const path = displayArtworkPath(map);
  useEffect(() => {
    let active = true;
    fail(false);
    set(undefined);
    if (path)
      readSurface(map.project_id, map.id, path, map.image_path)
        .then((v) => {
          if (active) set(v);
        })
        .catch(() => {
          if (active) fail(true);
        });
    else fail(true);
    return () => {
      active = false;
    };
  }, [map.id, map.project_id, path, map.image_path, retry]);
  const entries = useMemo(
    () =>
      lore.data?.filter(
        (e) => !map.realm_id || !e.realm_id || e.realm_id === map.realm_id,
      ) ?? [],
    [lore.data, map.realm_id],
  );
  const saved = useMemo(() => {
    const ids = new Set(entries.map((e) => e.id)),
      out: Mark[] = [];
    for (const f of features.data ?? []) {
      if (
        !f.lore_entry_id ||
        !ids.has(f.lore_entry_id) ||
        !Array.isArray(f.geometry)
      )
        continue;
      const points = f.geometry.filter(
        (p) =>
          Array.isArray(p) &&
          p.length === 2 &&
          p.every((n) => Number.isFinite(n) && n >= 0 && n <= 1),
      );
      if (!points.length) continue;
      const area =
        ["region", "polygon", "area"].includes(f.kind) && points.length >= 3;
      out.push({
        kind: area ? "Boundary" : "Pin",
        entry: f.lore_entry_id,
        points: area ? points : [points[0]],
      });
    }
    return out;
  }, [features.data, entries]);
  if (error)
    return (
      <button onClick={() => again(retry + 1)}>
        Couldn’t load this artwork · Retry
      </button>
    );
  return (
    <>
      {(lore.isError || features.isError) && (
        <button
          onClick={() => {
            lore.refetch();
            features.refetch();
          }}
        >
          Some links unavailable · Retry
        </button>
      )}
      {s ? (
        <TerrainLab
          frame={frame}
          mapProperties={
            entries.find((e) => e.id === map.lore_entry_id)?.properties
          }
          s={s}
          entries={entries}
          saved={saved}
          open={(id) =>
            window.open(
              "/p/" +
                encodeURIComponent(map.project_id) +
                "/lore/" +
                encodeURIComponent(id),
              "_blank",
              "noopener,noreferrer",
            )
          }
        />
      ) : (
        <p>Loading artwork and elevation…</p>
      )}
    </>
  );
}
