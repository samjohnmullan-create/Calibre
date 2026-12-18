import {assertNoProtectedZones} from "@/lib/ek/atlas-blueprint-store";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { qk, useSignedUrl, type MapRow } from "@/lib/ek/api";
import { previewRestoredOcean } from "@/lib/ek/atlas-detail-ocean";
import { validMapTransform } from "@/lib/ek/atlas-integrity";
import { coverageFromAffine } from "@/lib/ek/geometry";
import {
  activeVisual,
  displayArtworkPath,
  MAX_VISUAL_REVISIONS,
  visualHistory,
} from "@/lib/ek/atlas-visual-revisions";
import { saveVisualArtwork } from "@/lib/ek/atlas-visual-storage";

type Props = { map: MapRow; maps: MapRow[]; disabled: boolean };

function basis(m: MapRow) {
  return JSON.stringify([
    m.id,
    m.project_id,
    m.realm_id,
    m.parent_map_id,
    m.generated,
    m.updated_at,
    m.image_path,
    displayArtworkPath(m),
    m.width,
    m.height,
    m.calibration_status,
    m.transform,
  ]);
}

export function OceanRepair(props: Props) {
  const { map, maps } = props;
  if (!map.generated || !map.parent_map_id || !map.image_path || !map.width || !map.height)
    return null;
  const parent = maps.find((m) => m.id === map.parent_map_id && m.project_id === map.project_id);
  const tf = validMapTransform(map.transform);
  if (
    !parent?.image_path ||
    !parent.width ||
    !parent.height ||
    parent.id === map.id ||
    (map.realm_id && parent.realm_id && map.realm_id !== parent.realm_id) ||
    !["calibrated", "approximate"].includes(map.calibration_status) ||
    !tf ||
    !coverageFromAffine(tf).every((p) => p.every((n) => n >= -1e-7 && n <= 1 + 1e-7))
  )
    return null;
  // Drop a pending preview as soon as either source or the crop registration changes.
  return <Review key={basis(map) + basis(parent)} {...props} parent={parent} />;
}

function Review({ map, parent, maps, disabled }: Props & { parent: MapRow }) {
  const qc = useQueryClient();
  const current = useSignedUrl(displayArtworkPath(map));
  const [preview, setPreview] = useState<string | null>(null);
  const [blendShore,setBlendShore]=useState(false);
  const [loaded, setLoaded] = useState(false);
  const [before, setBefore] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const history = visualHistory(map);
  const blocked = disabled || !!busy || (map.visual_artwork != null && !history);
  const full = (history?.revisions.length ?? 0) >= MAX_VISUAL_REVISIONS;

  async function prepare(blend=false) {
    if (blocked || full) return;
    setBlendShore(blend);
    setBusy(blend?"Blending the coastline…":"Restoring water for preview…");
    setError("");
    setBefore(false);
    setLoaded(false);
    try {
      await assertNoProtectedZones(map);
      setPreview(await (blend?previewRestoredOcean(map,parent,maps,true):previewRestoredOcean(map,parent,maps)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read the parent coastline.");
    } finally {
      setBusy("");
    }
  }

  async function approve() {
    if (blocked || full || !preview || !loaded || before) return;
    setBusy("Saving artwork…");
    setError("");
    try {
      // saveVisualArtwork protects the destination. Also recheck the source
      // immediately before committing a preview based on two different maps.
      const { data, error } = await supabase
        .from("maps")
        .select("*")
        .eq("project_id", map.project_id)
        .in("id", [map.id, parent.id]);
      if (error) throw Error("Could not verify both maps. Try saving again.");
      if (![map, parent].every((m) => data?.some((r) => r.id === m.id && basis(r) === basis(m)))) {
        setPreview(null);
        const reason = "The maps changed or could not be verified. Preview the repair again.";
        setError(reason);
        // Refetching changed maps remounts this review and clears its inline message.
        toast.error(reason);
        await qc.invalidateQueries({ queryKey: qk.maps(map.project_id) });
        return;
      }
      await assertNoProtectedZones(map);
      const shown = activeVisual(map);
      await saveVisualArtwork(
        map,
        [],
        preview,
        "terrain",
        shown?.children ?? [],
        shown ? shown.sites : history?.originalSites,
      );
      setPreview(null);
      await qc.invalidateQueries({ queryKey: qk.maps(map.project_id) });
      toast.success(blendShore?"Coastline blended. The previous artwork is in revision history.":"Water restored. The previous artwork is in revision history.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the water repair.");
    } finally {
      setBusy("");
    }
  }

  return (
    <section aria-label="Restore water" className="space-y-2 rounded border p-3">
      <h3 className="text-sm font-medium">Restore water</h3>
      <p className="break-words text-xs text-muted-foreground">
        Use the coastline of {parent.name} to restore water on {map.name}.{" "}
        {map.style_ref==="builtin:satellite"&&"Atlas rebuilds registered ocean detail at this map’s scale. "}
        You can undo this free
        repair in artwork history.
      </p>
      {full ? (
        <p className="text-xs">Artwork revision history is full.</p>
      ) : !preview ? (
        <div className="flex flex-wrap gap-2">
          {map.style_ref==="builtin:satellite"&&<Button type="button" variant="outline" className="min-h-11" disabled={blocked} onClick={()=>void prepare(true)}>Blend coastline · free</Button>}
          <Button type="button" variant="outline" className="min-h-11" disabled={blocked} onClick={()=>void prepare()}>
            Preview restored water
          </Button>
        </div>
      ) : (
        <>
          <div className="relative">
            <img
              src={preview}
              alt={blendShore?"Blended coastline preview":"Restored water preview"}
              aria-hidden={before}
              className="mx-auto max-h-[48dvh] w-full object-contain"
              onLoad={() => setLoaded(true)}
              onError={() => {
                setPreview(null);
                setError("Could not display the water repair.");
              }}
            />
            {before && (
              <img
                src={current.data}
                alt="Current map"
                className="absolute inset-0 size-full bg-background object-contain"
                onError={() => {
                  setBefore(false);
                  setError("Could not load the current artwork for comparison.");
                }}
              />
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            {map.calibration_status === "approximate" && "This map’s alignment is approximate. "}
            Check the coastline and small islands before saving.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={blocked || (!current.data && !before)}
              onClick={() => setBefore(!before)}
            >
              {before ? "Show preview" : "Show current map"}
            </Button>
            <Button
              type="button"
              className="min-h-11"
              disabled={blocked || !loaded || before}
              onClick={approve}
            >
              {blendShore?"Approve blended coastline":"Approve restored water"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="min-h-11"
              disabled={!!busy}
              onClick={() => {
                setPreview(null);
                setError("");
              }}
            >
              Cancel
            </Button>
          </div>
        </>
      )}
      {busy && (
        <p role="status" className="text-xs">
          {busy}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
