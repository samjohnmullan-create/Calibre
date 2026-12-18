import { useMemo, useRef, useState, type PointerEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import {
  featuresQuery,
  layersQuery,
  mapsQuery,
  loreIndexQuery,
  relationshipsQuery,
  type Feature,
  type MapRow,
  type Layer,
  type LoreEntry,
  type Relationship,
} from "@/lib/ek/api";
import {
  borderCatalog,
  borderParentsForMap,
  registeredDivisionOutline,
  mapBorderKind,
  nextBorderLevel,
  borderLevelNames,
  type BorderParentKind,
  borderAnchor,
  maxBorders,
  borderLayout,
  type BorderDivider,
  type BorderLevel,
} from "@/lib/ek/atlas-border-planner";
import { BorderSketch } from "./BorderSketch";
import { useBorderSketch } from "./useBorderSketch";
import { borderSections } from "@/lib/ek/atlas-border-drawing";
import { bbox, type Pt } from "@/lib/ek/geometry";
import { withRegionBoundaries } from "@/lib/ek/territories";
import { footprint } from "@/lib/ek/distance";
import { measureLength, measureArea } from "@/lib/ek/atlas-measure";
import { loreBoundary } from "@/lib/ek/lore-drafts";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  map: MapRow;
  spanKm?: number | null;
  features: Feature[];
  visible: Feature[];
  lore: LoreEntry[];
  relationships: Relationship[];
  layers: Layer[];
  selectedId: string | null;
  onSaved: (id: string) => void;
  imageUrl?: string | null;
  rivers?: Pt[][];
  hiddenLayers?: ReadonlySet<string>;
  onTraceContinents?: () => void;
  parentMap?: MapRow;
  parentFeatures?: Feature[];
};
const colours = ["#ebac5b", "#65c6bc", "#e78e85", "#a6a8ef", "#bdd876", "#85b3d9", "#c88bba"];
const box = "w-full min-w-0 rounded-md border bg-background p-2 text-sm min-h-11";
const message = (e: unknown) =>
  e instanceof Error ? e.message : "Could not check these outlines.";
const borderStamp = (features: Feature[]) =>
  JSON.stringify(
    features
      .filter((f) => f.kind === "area")
      .map((f) => [f.id, f.updated_at, f.geometry, f.layer_id, f.lore_entry_id, f.style])
      .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
  );
export function BorderPlanner(props: Props) {
  return props.open ? <Planner {...props} /> : null;
}
function Planner(props: Props) {
  const {
    map,
    lore,
    layers,
    relationships,
    features,
    visible,
    selectedId,
    onOpenChange,
    onTraceContinents,
  } = props;
  const [saving, setSaving] = useState(false);
  const catalog = useMemo(
    () => borderCatalog(features, lore, layers, relationships),
    [features, lore, layers, relationships],
  );
  const {parents:localParents,own}=borderParentsForMap(catalog,map,visible);
  const registered=useMemo(()=>own?null:registeredDivisionOutline(map,props.parentMap,props.parentFeatures??[],layers,lore,props.hiddenLayers),[own,map,props.parentMap,props.parentFeatures,layers,lore,props.hiddenLayers]);
  const parents=registered?[registered,...localParents]:localParents;
  const mapKind=mapBorderKind(map.scale);
  const allowLocal=!!mapKind;
  const [parentId, setParentId] = useState(
    () => parents.find((p) => p.id === selectedId)?.id ?? own?.id ?? registered?.id ?? (map.scale==="world"?parents[0]?.id:"") ?? "",
  );
  const [outline, setOutline] = useState<Pt[]>([]);
  const [local, setLocal] = useState<Feature | null>(null);
  const parent = parents.find((p) => p.id === parentId) ?? (!parentId ? local : null);
  const [directStates, setDirectStates] = useState(false);
  const parentKind = (parent===local||parent===own||parent===registered?mapKind:parent?catalog.kind(parent):mapKind) as BorderParentKind|null;
  const level: BorderLevel = nextBorderLevel(parentKind??"continent",directStates);
  const parentName = (f: Feature) =>
    catalog.byId.get(f.lore_entry_id ?? "")?.name ||
    f.label ||
    "Outline " + (features.indexOf(f) + 1);
  const width = map.width || 1000,
    height = map.height || 500;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!saving) onOpenChange(open);
      }}
    >
      <DialogContent className="w-[96vw] max-h-[92dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{map.scale==="province"?"Divide state into regions":map.scale==="region"?"Divide region into subregions / areas":"Divide geographic areas"}</DialogTitle>
          <DialogDescription>
            Choose an existing outline, then divide it into its next geographic level. Saved borders and artwork stay in place. Each saved division can be rendered independently.
          </DialogDescription>
        </DialogHeader>
        <fieldset className="min-w-0 space-y-3" disabled={saving}>
          {parents.length > 0 && (
            <label className="block text-sm font-medium">
              Choose a traced area
              <select
                className={box}
                value={parentId}
                onChange={(e) => setParentId(e.target.value)}
              >
                {parents.map((p) => (
                  <option value={p.id} key={p.id}>
                    {(p===own||p===registered)&&mapKind?mapKind:catalog.kind(p)} · {parentName(p)}
                  </option>
                ))}
                {allowLocal && <option value="">Draw the outline on this map</option>}
              </select>
            </label>
          )}
          {!parent && allowLocal && (
            <div className="space-y-2">
              <p className="text-sm">
                Tap around the {mapKind??"land"} on this map. This
                outline limits the new borders to the land you trace.
              </p>
              <svg
                viewBox={`0 0 ${width} ${height}`}
                className="w-full max-h-[40dvh] bg-muted cursor-crosshair"
                onClick={(e) => {
                  const p = coordinate(e.currentTarget, e.clientX, e.clientY, width, height);
                  if (p && p.every((n) => n >= 0 && n <= 1)) setOutline((prev) => [...prev, p]);
                }}
              >
                {props.imageUrl && (
                  <image
                    href={props.imageUrl}
                    width={width}
                    height={height}
                    preserveAspectRatio="none"
                  />
                )}
                <polygon
                  points={outline.map((p) => [p[0] * width, p[1] * height].join(",")).join(" ")}
                  stroke="#fbdb7a"
                  strokeWidth={2}
                  vectorEffect="non-scaling-stroke"
                  fill="#fbdb7a44"
                />
                {outline.map(([x, y], i) => (
                  <circle key={i} cx={x * width} cy={y * height} r={width / 180} fill="#fbdb7a" />
                ))}
              </svg>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  disabled={!outline.length}
                  onClick={() => setOutline(outline.slice(0, -1))}
                >
                  Undo point
                </Button>
                <Button
                  disabled={outline.length < 3}
                  onClick={() => {
                    const geometry = loreBoundary("region", outline, 1024);
                    if (!geometry) {
                      toast.error("Trace a closed area without crossing its edges.");
                      return;
                    }
                    setLocal({
                      id: "local",
                      geometry,
                      lore_entry_id: map.lore_entry_id,
                      kind: "area",
                      style: {},
                      label: map.name,
                    } as Feature);
                  }}
                >
                  Use outline
                </Button>
              </div>
            </div>
          )}
          {!parent && !allowLocal && (
            <p className="text-sm">
              Show a continent, country, state or region outline on this map to begin. Choose the full map view if your
              layers are filtered.
            </p>
          )}
          {parent === local && local && (
            <Button variant="outline" onClick={() => setLocal(null)}>
              Edit outline
            </Button>
          )}
          {parent && parentKind==="continent" && (
            <div
              className="flex items-center gap-2"
              role="group"
              aria-label="Divide this land into"
            >
              <Button
                aria-pressed={!directStates}
                variant={directStates ? "outline" : "default"}
                onClick={() => setDirectStates(false)}
              >
                Countries
              </Button>
              <Button
                aria-pressed={directStates}
                variant={directStates ? "default" : "outline"}
                onClick={() => setDirectStates(true)}
              >
                States
              </Button>
            </div>
          )}
          {parent===registered&&registered&&<p className="text-xs text-muted-foreground">Using the registered outline from the parent map.</p>}
          {parent && <p className="rounded border p-2 text-sm"><strong>{parentName(parent)}</strong> → {level==="area"?"Subregions / local areas":borderLevelNames[level].plural}</p>}
          {parent && (
            <Review
              key={parent.id + level}
              {...props}
              catalog={catalog}
              parent={parent}
              level={level}
              local={parent === local || parent === registered}
              registered={parent === registered}
              setSaving={setSaving}
              saving={saving}
            />
          )}
          {onTraceContinents && map.scale === "world" && (
            <Button
              variant="outline"
              className="w-full"
              onClick={() => {
                onOpenChange(false);
                onTraceContinents();
              }}
            >
              Trace continents
            </Button>
          )}
        </fieldset>
      </DialogContent>
    </Dialog>
  );
}
function coordinate(svg: SVGSVGElement, x: number, y: number, w: number, h: number): Pt | null {
  const m = svg.getScreenCTM();
  if (!m) return null;
  const p = new DOMPoint(x, y).matrixTransform(m.inverse());
  return [p.x / w, p.y / h];
}
function Review(
  props: Props & {
    catalog: ReturnType<typeof borderCatalog>;
    parent: Feature;
    level: BorderLevel;
    local: boolean;
    registered?: boolean;
    saving: boolean;
    setSaving: (v: boolean) => void;
  },
) {
  const {
    features,
    visible,
    layers,
    catalog,
    parent,
    level,
    map,
    hiddenLayers,
    imageUrl,
    setSaving,
    saving,
    local,
  } = props;
  const query = useQueryClient(),
    busy = useRef(false);
  const candidates = useMemo(() => catalog.choices(parent, level), [catalog, parent, level]);
  const fixed = useMemo(() => {
    try {
      const existing = catalog.existing(parent, level);
      if (existing.some((f) => !catalog.allowed(f) || !visible.some((v) => v.id === f.id)))
        throw Error("Review hidden or private political boundaries before dividing this area.");
      return { existing, error: "" };
    } catch (e) {
      return { existing: [], error: message(e) };
    }
  }, [catalog, parent, level, visible]);
  const existing = fixed.existing;
  const suggested = Math.min(maxBorders, existing.length + candidates.length || 3);
  const [count, setCount] = useState(String(suggested)),
    [seed, setSeed] = useState(1);
  const baseline = useRef(String(suggested));
  const [links, setLinks] = useState<Record<number, string>>(() =>
    Object.fromEntries(candidates.map((e, i) => [i, e.id])),
  );
  const [names, setNames] = useState<Record<number, string>>({});
  const [active, setActive] = useState(0);
  const [stored] = useState(() => borderStamp(features));
  const [registeredBasis]=useState(()=>JSON.stringify(parent.geometry));
  const width = map.width || 1000,
    height = map.height || 500;
  const [replay, setReplay] = useState<BorderDivider[] | undefined>();
  const [history, setHistory] = useState<
    {
      count: string;
      baseline: string;
      replay: BorderDivider[];
      active: number;
      chosenLine: number;
    }[]
  >([]);
  const [mode, setMode] = useState<"move" | "shape" | "insert" | "remove">("move");
  const [chosenLine, chooseLine] = useState(0);
  const [warning, warn] = useState("");
  const [dragPath, setDragPath] = useState<Pt[] | null>(null);
  const dragging = useRef<{
    pointerId: number;
    start: Pt;
    index: number;
    vertex: number | null;
    line: Pt[];
    x: number;
    y: number;
  } | null>(null);
  const layout = useMemo(
    () =>
      (replay?: BorderDivider[], total = Number(count), undivided = false) =>
        borderLayout(parent.geometry, total, {
          existing: existing.map((f) => f.geometry),
          seed,
          undivided,
          rivers: props.rivers,
          aspect: width / height,
          replay,
        }),
    [parent, count, seed, existing, props.rivers, width, height],
  );
  const geometry = useMemo(() => {
    try {
      if (fixed.error) throw Error(fixed.error);
      return { ...layout(replay), error: "" };
    } catch (e) {
      return { parts: [], dividers: [], error: message(e) };
    }
  }, [layout, replay, fixed.error]);
  const { parts, error, dividers } = geometry;
  const sketch = useBorderSketch(parts, dividers, width, height, finishLine, warn);
  const drawing = !!sketch.tool;
  function clearTool() {
    chooseLine(0);
    setActive(0);
    setMode("move");
    sketch.choose(null);
    cancelEdit();
  }
  function reset(total: string) {
    baseline.current = total;
    setCount(total);
    setReplay(undefined);
    setHistory([]);
    clearTool();
  }
  function remember() {
    const snapshot = { count, baseline: baseline.current, replay: dividers, active, chosenLine };
    setHistory((old) => [...old.slice(-47), snapshot]);
  }
  function undo() {
    const last = history.at(-1);
    if (!last) return;
    clearTool();
    setHistory(history.slice(0, -1));
    baseline.current = last.baseline;
    setCount(last.count);
    setReplay(last.replay);
    setActive(last.active);
    chooseLine(last.chosenLine);
  }
  function startUndivided() {
    try {
      const free = layout(undefined, 1, true);
      const total = free.parts.length + existing.length;
      if (!free.parts.length || total > maxBorders)
        throw Error("No more land can be divided here.");
      if (!error) remember();
      clearTool();
      setCount(String(total));
      baseline.current = String(total);
      setReplay([]);
    } catch (e) {
      warn(message(e));
    }
  }
  function finishLine(line: Pt[]) {
    try {
      const sections = borderSections(parts, line);
      const total = existing.length + parts.length + sections.length;
      if (total > maxBorders) throw Error("This cut would exceed " + maxBorders + " divisions.");
      // Replay every earlier edit and validate all new pieces as one operation.
      const updated = layout([...dividers, ...sections], total);
      remember();
      setCount(String(total));
      setReplay(updated.dividers);
      setActive(sections[0].index);
      chooseLine(dividers.length);
      setMode("move");
      sketch.choose(null);
    } catch (e) {
      warn(message(e));
    }
  }
  function applyEdit(index: number, line: Pt[]) {
    const proposed = dividers.map((d, i) => (i === index ? { ...d, path: line } : d));
    try {
      const updated = layout(proposed);
      remember();
      setReplay(updated.dividers);
      warn("");
    } catch {
      warn(
        "Move cancelled. Keep a continuous border inside the selected area without crossing another division.",
      );
    }
  }
  function beginEdit(e: PointerEvent<SVGElement>, index: number, vertex: number | null) {
    const svg = e.currentTarget.ownerSVGElement;
    if (!svg || drawing || saving || !e.isPrimary || e.button !== 0 || dragging.current) return;
    const start = coordinate(svg, e.clientX, e.clientY, width, height);
    if (!start) return;
    e.stopPropagation();
    chooseLine(index);
    warn("");
    const line = dividers[index].line;
    if (mode === "remove") {
      if (vertex === null) return;
      if (vertex === 0 || vertex === line.length - 1) {
        warn("The two ends must stay connected. Remove a point between them.");
        return;
      }
      applyEdit(
        index,
        line.filter((_, i) => i !== vertex),
      );
      setMode("shape");
      return;
    }
    if (mode === "insert") {
      let closest = Infinity,
        position = 1;
      for (let j = 1; j < line.length; j++) {
        const a = line[j - 1],
          b = line[j],
          dx = (b[0] - a[0]) * width,
          dy = (b[1] - a[1]) * height;
        const px = (start[0] - a[0]) * width,
          py = (start[1] - a[1]) * height;
        const t = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy)));
        const distance = Math.hypot(px - t * dx, py - t * dy);
        if (distance < closest) {
          closest = distance;
          position = j;
        }
      }
      const next = line.slice();
      next.splice(position, 0, start);
      applyEdit(index, next);
      setMode("shape");
      return;
    }
    if (mode === "shape" && vertex === null) return;
    svg.setPointerCapture(e.pointerId);
    dragging.current = {
      pointerId: e.pointerId,
      start,
      index,
      vertex,
      line,
      x: e.clientX,
      y: e.clientY,
    };
  }
  function shifted(
    e: PointerEvent<SVGSVGElement>,
    drag: NonNullable<typeof dragging.current>,
  ): Pt[] | null {
    const end = coordinate(e.currentTarget, e.clientX, e.clientY, width, height);
    if (!end) return null;
    return drag.line.map((p, i): Pt =>
      drag.vertex === null || drag.vertex === i
        ? [p[0] + end[0] - drag.start[0], p[1] + end[1] - drag.start[1]]
        : p,
    );
  }
  function cancelEdit() {
    dragging.current = null;
    setDragPath(null);
  }
  const {plural:levels,unit}=borderLevelNames[level];
  const political = layers.filter((l) => l.category === "political");
  const available = political.filter((l) => l.visible && !l.locked && !hiddenLayers?.has(l.id));
  const [chosen, setChosen] = useState(available[0]?.id ?? "");
  const layer = available.find((l) => l.id === chosen);
  const blocked = !layer && political.length > 0;
  const defaultName = (i: number) => unit + " " + (existing.length + i + 1);
  const label = (i: number) => names[i]?.trim() || defaultName(i);
  const bounds = bbox(parent.geometry),
    x = bounds.x0 * width,
    y = bounds.y0 * height,
    w = (bounds.x1 - bounds.x0) * width,
    h = (bounds.y1 - bounds.y0) * height,
    pad = Math.max(w, h) * 0.04;
  const points = (ring: Pt[]) => ring.map(([a, b]) => a * width + "," + b * height).join(" ");
  async function save() {
    if (busy.current || error || !parts.length || blocked || drawing || dragging.current) return;
    busy.current = true;
    setSaving(true);
    try {
      const [latest, latestLayers, latestLore, latestRels] = await Promise.all([
        query.fetchQuery({ ...featuresQuery(map.id), staleTime: 0 }),
        query.fetchQuery({ ...layersQuery(map.project_id), staleTime: 0 }),
        query.fetchQuery({ ...loreIndexQuery(map.project_id), staleTime: 0 }),
        query.fetchQuery({ ...relationshipsQuery(map.project_id), staleTime: 0 }),
      ]);
      const current = withRegionBoundaries(latest);
      if (stored !== borderStamp(current) || current.length >= 1000)
        throw Error(
          "Reopen the planner after checking that all outlines have loaded and are unchanged.",
        );
      const rechecked = borderCatalog(current, latestLore, latestLayers, latestRels);
      if (!local && !borderParentsForMap(rechecked,map,visible).parents.some((p) => p.id === parent.id))
        throw Error("The selected outline changed. Select it again.");
      if(props.registered){
        const [latestMaps,source]=await Promise.all([
          query.fetchQuery({...mapsQuery(map.project_id),staleTime:0}),
          query.fetchQuery({...featuresQuery(props.parentMap!.id),staleTime:0})
        ]);
        const freshMap=latestMaps.find(m=>m.id===map.id),freshParent=latestMaps.find(m=>m.id===props.parentMap!.id);
        const fresh=freshMap&&registeredDivisionOutline(freshMap,freshParent,source,latestLayers,latestLore,hiddenLayers);
        if(!fresh||freshMap?.scale!==map.scale||freshMap?.lore_entry_id!==map.lore_entry_id||fresh.id!==parent.id||JSON.stringify(fresh.geometry)!==registeredBasis)
          throw Error("The registered parent outline or calibration changed. Reopen the planner.");
      }
      const ids = new Set(rechecked.choices(parent, level).map((e) => e.id));
      const assignments = parts.map((_, i) => links[i]).filter(Boolean);
      if (
        assignments.some((id) => !ids.has(id)) ||
        assignments.length !== new Set(assignments).size
      )
        throw Error(
          "Check the linked lore. Choose an available entry for each border or leave it unlinked.",
        );
      let layerId = layer?.id;
      if (layerId) {
        if (
          !latestLayers.some(
            (l) => l.id === layerId && l.category === "political" && !l.locked && l.visible,
          )
        )
          throw Error("Choose an unlocked political layer.");
      } else {
        if (latestLayers.some((l) => l.category === "political"))
          throw Error("Show and unlock a political layer first.");
        const result = await supabase
          .from("overlay_layers")
          .insert({
            project_id: map.project_id,
            category: "political",
            name: "Political borders",
            sort: latestLayers.length,
            color: "#c0504d",
          })
          .select("id")
          .single();
        if (result.error) throw Error(result.error.message);
        layerId = result.data.id;
      }
      const sort = Math.max(-1, ...current.map((f) => f.sort)) + 1;
      const rows = parts.map((ring, i) => ({
        id: crypto.randomUUID(),
        project_id: map.project_id,
        map_id: map.id,
        layer_id: layerId,
        lore_entry_id: links[i] || null,
        label: links[i] ? null : label(i),
        kind: "area",
        geometry: ring,
        sort: sort + i,
        style: {
          atlas_border: level,
          ...(local ? {} : { atlas_parent: parent.id }),
          color: colours[i % colours.length],
          fill: level === "country" ? 0.19 : 0.11,
          border: level === "country" ? "solid" : "dashed",
        },
      }));
      const result = await supabase.from("map_features").insert(rows).select("id");
      if (result.error) throw Error(result.error.message);
      if (result.data.length !== rows.length)
        throw Error("Check the saved borders before trying again.");
      toast.success(
        rows.length +
          " " +
          (rows.length === 1 ? unit.toLowerCase() : levels.toLowerCase()) +
          " added. Terrain unchanged.",
      );
      props.onOpenChange(false);
      await query.invalidateQueries({
        predicate: (q) =>
          [
            "features",
            "entryFeatures",
            "childFeatures",
            "enclosingAreas",
            "atlas-shared-context",
          ].includes(String(q.queryKey[0])),
      });
      props.onSaved(rows[0].id);
    } catch (e) {
      toast.error(message(e));
    } finally {
      busy.current = false;
      setSaving(false);
      void query.invalidateQueries({ queryKey: ["layers", map.project_id] });
    }
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-sm font-medium">
          {levels} in total
          <input
            type="number"
            min={1}
            max={maxBorders}
            value={count}
            disabled={drawing}
            className={"mt-1 block " + box}
            onChange={(e) => reset(e.target.value)}
          />
        </label>
        <Button
          variant="outline"
          disabled={drawing}
          onClick={() => {
            reset(count);
            setSeed((v) => v + 1);
          }}
        >
          Try another layout
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        {existing.length} saved · {candidates.length} available in related lore · {parts.length}{" "}
        proposed.
      </p>
      {!fixed.error && (!!error || parts.length > 0) && (
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Draw borders">
          {(["line", "dots"] as const).map((t) => (
            <Button
              key={t}
              variant={sketch.tool === t ? "default" : "outline"}
              className="min-h-11 px-2 text-xs"
              aria-pressed={sketch.tool === t}
              size="sm"
              disabled={!parts.length || existing.length + parts.length >= maxBorders}
              onClick={() => {
                if (sketch.tool === t) return;
                cancelEdit();
                sketch.choose(t);
              }}
            >
              {t === "line" ? "Draw line" : "Tap points"}
            </Button>
          ))}
          {!drawing && (
            <Button
              variant="ghost"
              size="sm"
              className="min-h-11 px-2 text-xs"
              disabled={!error && !dividers.length}
              onClick={startUndivided}
            >
              Start undivided
            </Button>
          )}
          {drawing && (
            <Button
              variant="ghost"
              size="sm"
              className="min-h-11"
              onClick={() => sketch.choose(null)}
            >
              Cancel
            </Button>
          )}
        </div>
      )}
      {drawing && (
        <div className="flex items-center gap-2">
          <p className="flex-1 text-sm" role="status">
            {sketch.tool === "line"
              ? "Drag from one edge to another. Release when the end snaps to a coast or border."
              : "Tap two edges for a straight border. Tap inland between them to add bends."}
          </p>
          {sketch.tool === "dots" && (
            <Button
              variant="outline"
              size="sm"
              className="min-h-11 px-2"
              disabled={!sketch.dots.length}
              onClick={sketch.undo}
            >
              Undo point
            </Button>
          )}
        </div>
      )}
      {!drawing && dividers.length > 0 && (
        <>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Adjust proposed borders">
            {(["move", "shape", "insert", "remove"] as const).map((option) => (
              <Button
                key={option}
                variant={mode === option ? "default" : "outline"}
                aria-pressed={mode === option}
                className="min-h-10"
                size="sm"
                onClick={() => {
                  setMode(option);
                  warn("");
                }}
              >
                {
                  {
                    move: "Move border",
                    shape: "Shape",
                    insert: "Add point",
                    remove: "Remove point",
                  }[option]
                }
              </Button>
            ))}
          </div>
          <p className="text-sm" role="status">
            {
              {
                move: "Drag a dividing line to move it. Release to fit both sides to the land.",
                shape: "Tap a line to reveal its points. Drag a point to bend the shared border.",
                insert: "Tap a line where you want to add a new point.",
                remove: "Tap a point between the ends of the highlighted border to remove it.",
              }[mode]
            }
          </p>
        </>
      )}
      <svg
        aria-label="Border map"
        className={
          "block w-full max-h-[48dvh] select-none rounded-lg bg-muted " +
          (drawing ? "touch-none cursor-crosshair" : "")
        }
        viewBox={[x - pad, y - pad, w + pad * 2, h + pad * 2].join(" ")}
        onPointerDown={(e) => {
          if (!saving) sketch.down(e);
        }}
        onPointerMove={(e) => {
          const drag = dragging.current;
          if (drag?.pointerId === e.pointerId) {
            setDragPath(shifted(e, drag));
            return;
          }
          sketch.move(e);
        }}
        onPointerUp={(e) => {
          const drag = dragging.current;
          if (drag?.pointerId === e.pointerId) {
            const line = shifted(e, drag);
            cancelEdit();
            if (line && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 2)
              applyEdit(drag.index, line);
            return;
          }
          sketch.up(e);
        }}
        onPointerLeave={sketch.leave}
        onLostPointerCapture={(e) => {
          if (e.target !== e.currentTarget) return;
          if (dragging.current?.pointerId === e.pointerId) cancelEdit();
          sketch.cancel(e);
        }}
        onPointerCancel={(e) => {
          if (dragging.current?.pointerId === e.pointerId) cancelEdit();
          sketch.cancel(e);
        }}
      >
        {imageUrl && (
          <image href={imageUrl} width={width} height={height} preserveAspectRatio="none" />
        )}
        <polygon
          points={points(parent.geometry)}
          fill="#10161a33"
          stroke="white"
          strokeWidth={2}
          vectorEffect="non-scaling-stroke"
        />
        {existing.map((f) => (
          <polygon
            key={f.id}
            points={points(f.geometry)}
            stroke="white"
            fill="#1c283a9c"
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {parts.map((p, i) => {
          const [cx, cy] = borderAnchor(p);
          return (
            <g
              key={i}
              className={drawing ? "pointer-events-none" : "cursor-pointer"}
              onClick={() => {
                if (!drawing) setActive(i);
              }}
            >
              <polygon
                points={points(p)}
                stroke="white"
                strokeWidth={i === active ? 2.8 : 1}
                vectorEffect="non-scaling-stroke"
                fill={colours[i % colours.length]}
                fillOpacity={i === active ? 0.59 : 0.32}
              />
              <text
                x={cx * width}
                y={cy * height}
                textAnchor="middle"
                dominantBaseline="middle"
                fill="#fff"
                stroke="#17252e"
                strokeWidth={Math.max(w, h) * 0.008}
                paintOrder="stroke"
                fontSize={Math.max(w, h) * 0.044}
                fontWeight={700}
              >
                {i + 1}
              </text>
            </g>
          );
        })}
        {!drawing &&
          dividers.map((d, i) => {
            const line = dragPath && i === chosenLine ? dragPath : d.line;
            const selected = i === chosenLine;
            return (
              <g key={"divider" + i}>
                <polyline
                  points={points(line)}
                  fill="none"
                  stroke="#192a38"
                  strokeWidth={5}
                  vectorEffect="non-scaling-stroke"
                  pointerEvents="none"
                />
                <polyline
                  points={points(line)}
                  fill="none"
                  stroke={selected ? "#ffd258" : "#f5f5ef"}
                  strokeWidth={3}
                  vectorEffect="non-scaling-stroke"
                  pointerEvents="none"
                />
                <polyline
                  data-border={i}
                  aria-label={"Border " + (i + 1)}
                  points={points(line)}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={20}
                  vectorEffect="non-scaling-stroke"
                  className={
                    mode === "move" ? "touch-none cursor-move" : "touch-none cursor-pointer"
                  }
                  onPointerDown={(e) => beginEdit(e, i, null)}
                />
              </g>
            );
          })}
        {!drawing &&
          (mode === "shape" || mode === "remove") &&
          dividers[chosenLine] &&
          (dragPath ?? dividers[chosenLine].line).map(([px, py], i) => (
            <g
              key={"handle" + i}
              className="touch-none cursor-grab"
              onPointerDown={(e) => beginEdit(e, chosenLine, i)}
            >
              <circle
                cx={px * width}
                cy={py * height}
                r={Math.max(w, h) * 0.009}
                vectorEffect="non-scaling-stroke"
                stroke="#182937"
                strokeWidth={1.5}
                fill="#ffdf7b"
              />
              <circle
                aria-label={"Border point " + (i + 1)}
                cx={px * width}
                cy={py * height}
                r={Math.max(w, h) * 0.016}
                strokeWidth={7}
                vectorEffect="non-scaling-stroke"
                stroke="transparent"
                fill="transparent"
              />
            </g>
          ))}
        {drawing && <BorderSketch sketch={sketch} width={width} height={height} />}
      </svg>
      {warning && (
        <p className="text-sm text-destructive" role="alert">
          {warning}
        </p>
      )}
      {!drawing && history.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={undo}>
            Undo edit
          </Button>
          <Button variant="outline" onClick={() => reset(baseline.current)}>
            Reset borders
          </Button>
        </div>
      )}
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : !parts.length ? (
        <p className="text-sm">Saved borders already cover this area.</p>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">
            Check numbered assignments before saving. Names without links remain editable map
            labels. You can link lore later.
          </p>
          {parts.map((part, i) => {
            const size=props.spanKm&&map.width&&map.height?footprint(part,props.spanKm,map.height/map.width):null;
            return <div key={i} className="space-y-0.5">
            <div
              className={
                "flex items-center gap-2 rounded-md p-1 " + (i === active ? "bg-muted" : "")
              }
              onFocus={() => setActive(i)}
            >
              <button
                className="shrink-0 rounded-full size-8 font-semibold text-slate-950"
                onClick={() => setActive(i)}
                style={{ backgroundColor: colours[i % colours.length] }}
              >
                {i + 1}
              </button>
              {candidates.length > 0 && (
                <select
                  aria-label={unit + " " + (i + 1) + " lore"}
                  className={box}
                  value={links[i] ?? ""}
                  onChange={(e) => {
                    const id = e.target.value;
                    setLinks((prev) => {
                      const result = { ...prev, [i]: id };
                      const other = Object.keys(prev).find(
                        (k) => id && Number(k) !== i && prev[Number(k)] === id,
                      );
                      if (other) result[Number(other)] = prev[i] ?? "";
                      return result;
                    });
                  }}
                >
                  <option value="">Name only</option>
                  {candidates.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                </select>
              )}
              {!links[i] && (
                <input
                  className={box}
                  maxLength={120}
                  aria-label={unit + " " + (i + 1) + " name"}
                  placeholder={defaultName(i)}
                  value={names[i] ?? ""}
                  onChange={(e) => setNames({ ...names, [i]: e.target.value })}
                />
              )}
            </div>
            {size&&<p className="pl-10 text-xs text-muted-foreground">{measureLength(size.widthKm)} × {measureLength(size.heightKm)} · {measureArea(size.areaKm2)} {map.scale==="world"?"projected":""}</p>}
            </div>;
          })}
          {!props.spanKm&&<p className="text-xs text-muted-foreground">Set a physical map scale to measure these divisions.</p>}
          {blocked ? (
            <p role="alert" className="text-sm text-destructive">
              Show and unlock a political layer before saving.
            </p>
          ) : available.length ? (
            <label className="block text-sm">
              Save to layer
              <select className={box} value={chosen} onChange={(e) => setChosen(e.target.value)}>
                {available.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p className="text-sm">A Political borders layer will be added.</p>
          )}
          <Button
            className="w-full min-h-11"
            onClick={() => void save()}
            disabled={blocked || saving || drawing}
          >
            {saving
              ? "Saving…"
              : "Save " +
                parts.length +
                " new " +
                (parts.length === 1 ? unit.toLowerCase() : levels.toLowerCase())}
          </Button>
        </div>
      )}
    </div>
  );
}
