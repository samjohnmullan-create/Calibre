import {
  listWorlds,
  loadWorld,
  saveWorld,
} from "@/components/ek/atlas/terrain-storage";
import type {
  Workspace,
  Document as LabDocument,
  Revision,
} from "@/components/ek/atlas/terrain-document";
import { useMyRole } from "@/lib/ek/api";
import { useBlocker } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ocean } from "@/components/ek/atlas/terrain-lab";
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
  return <Studio key={projectId} projectId={projectId} />;
}
function Studio({ projectId }: { projectId: string }) {
  const maps = useMaps(projectId),
    role = useMyRole(projectId);
  const versions = useQuery({
    queryKey: ["terrain-lab-v1", projectId],
    queryFn: () => listWorlds(projectId),
    retry: 1,
  });
  const [source, pick] = useState("sample"),
    [initial, setInitial] = useState<LabDocument>(),
    [version, setVersion] = useState<Revision>(),
    [key, restart] = useState(0);
  const [busy, wait] = useState(false),
    [dirty, change] = useState(false),
    [error, fail] = useState("");
  const current = maps.data?.find((m) => m.id === source);
  const editable = role.data === "owner" || role.data === "editor";
  const leave = () =>
    !dirty ||
    window.confirm("Leave without saving the latest Terrain Lab edits?");
  useBlocker({
    shouldBlockFn: () => busy || !leave(),
    enableBeforeUnload: dirty || busy,
  });
  async function switchTo(id: string, rev?: Revision) {
    if (busy || !leave()) return;
    wait(true);
    fail("");
    try {
      const doc = rev ? await loadWorld(projectId, rev) : undefined;
      setInitial(doc);
      setVersion(rev);
      pick(doc?.source ?? id);
      change(false);
      restart((n) => n + 1);
    } catch {
      fail("Could not open that version. Your current work is still here.");
    } finally {
      wait(false);
    }
  }
  const workspace: Workspace = {
    initial,
    editable,
    name:
      version?.name ??
      (source === "sample"
        ? "Island study"
        : source === "ocean"
          ? "New ocean"
          : (current?.name ?? "Terrain study")),
    dirty: change,
    save: async (name, data, copy) => {
      if (!editable || busy) throw Error("Saving is unavailable");
      wait(true);
      try {
        const rev = await saveWorld(
          projectId,
          copy || !version ? crypto.randomUUID() : version.id,
          name,
          source,
          data,
        );
        setVersion(rev);
        void versions.refetch();
      } finally {
        wait(false);
      }
    },
  };
  const all = versions.data ?? [],
    latest = all.filter(
      (v, i) => all.findIndex((item) => item.id === v.id) === i,
    );
  return (
    <div className="tl-page">
      <Link to="/p/$projectId/atlas" params={{ projectId }}>
        ← Atlas
      </Link>
      <div className="tl-heading">
        <div>
          <h1>Atlas Terrain Lab</h1>
          <p>
            Save versions to this project. Atlas studies follow their source map
            without changing it.
          </p>
        </div>
        <button
          className="tl-new"
          disabled={busy}
          onClick={() => switchTo("ocean")}
        >
          + New ocean world
        </button>
      </div>
      <div className="tl-worlds">
        <label>
          Open world
          <select
            aria-label="Open world"
            disabled={busy}
            value=""
            onChange={(e) => {
              const id = e.target.value;
              if (id)
                void switchTo(
                  id,
                  all.find((v) => v.file === id),
                );
            }}
          >
            <option value="">
              {version?.name ??
                (source === "sample"
                  ? "Sample island"
                  : source === "ocean"
                    ? "Blank ocean"
                    : (current?.name ?? "Choose a world"))}
            </option>
            <optgroup label="Terrain Lab saves">
              {latest.map((v) => (
                <option key={v.file} value={v.file}>
                  {v.name} · {new Date(v.time).toLocaleDateString()}
                </option>
              ))}
            </optgroup>
            <optgroup label="Start a study">
              <option value="sample">Sample island · fictional lore</option>
              {maps.data?.map((m) => (
                <option
                  value={m.id}
                  key={m.id}
                  disabled={!displayArtworkPath(m)}
                >
                  {m.name}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
        {version && (
          <label>
            Version history
            <select
              disabled={busy}
              value={version.file}
              onChange={(e) => {
                const v = all.find((i) => i.file === e.target.value);
                if (v) void switchTo(source, v);
              }}
            >
              {all
                .filter((v) => v.id === version.id)
                .map((v) => (
                  <option key={v.file} value={v.file}>
                    {new Date(v.time).toLocaleString()} · {v.name}
                  </option>
                ))}
            </select>
          </label>
        )}
        {versions.isError && (
          <button onClick={() => versions.refetch()}>Retry saved worlds</button>
        )}
        {maps.isError && (
          <button onClick={() => maps.refetch()}>Retry Atlas maps</button>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
      <div key={key} inert={busy || undefined}>
        {source === "sample" || source === "ocean" ? (
          <Fresh
            blank={source === "ocean"}
            projectId={projectId}
            workspace={workspace}
          />
        ) : current ? (
          <Saved map={current} maps={maps.data ?? []} workspace={workspace} />
        ) : (
          <p>Source map unavailable.</p>
        )}
      </div>
    </div>
  );
}
function Fresh({
  blank,
  projectId,
  workspace,
}: {
  blank: boolean;
  projectId: string;
  workspace: Workspace;
}) {
  const [s, set] = useState<Surface>();
  const lore = useLoreIndex(projectId, blank);
  useEffect(() => {
    const frame = requestAnimationFrame(() => set(blank ? ocean() : sample()));
    return () => cancelAnimationFrame(frame);
  }, [blank]);
  return s ? (
    <TerrainLab
      workspace={workspace}
      s={s}
      entries={blank ? (lore.data ?? []) : demo}
      saved={blank ? [] : pins}
      open={
        blank
          ? (id) =>
              window.open(
                "/p/" +
                  encodeURIComponent(projectId) +
                  "/lore/" +
                  encodeURIComponent(id),
                "_blank",
                "noopener,noreferrer",
              )
          : undefined
      }
      frame={
        blank
          ? {
              metres: 40000000,
              origin: [0, 0],
              angle: 0,
              source: "Ocean preset",
            }
          : undefined
      }
    />
  ) : (
    <p>Preparing terrain…</p>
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
function Saved({
  map,
  maps,
  workspace,
}: {
  map: MapRow;
  maps: MapRow[];
  workspace: Workspace;
}) {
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
          workspace={workspace}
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
