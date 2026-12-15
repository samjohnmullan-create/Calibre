import { useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, PencilLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { qk, useLoreIndex, useMyRole, useRealms } from "@/lib/ek/api";
import { BUILTIN_STYLES, DEFAULT_STYLE_REF } from "@/lib/ek/map-styles";
import { useStyles } from "@/lib/ek/ai/map-gen-client";
import { drawingWorlds } from "@/lib/ek/atlas-blank";
import { createBlankMap } from "@/lib/ek/atlas-blank-data";

export function BlankMapForm({ projectId }: { projectId: string }) {
  const navigate = useNavigate(),
    qc = useQueryClient();
  const role = useMyRole(projectId),
    lore = useLoreIndex(projectId),
    realms = useRealms(projectId);
  const { data: styles = BUILTIN_STYLES } = useStyles(projectId);
  const choices = drawingWorlds(projectId, lore.data ?? [], realms.data ?? []);
  const [picked, setPicked] = useState<string | null>(null);
  const [title, setTitle] = useState<string | null>(null);
  const [span, setSpan] = useState("40000"),
    [styleRef, setStyleRef] = useState(DEFAULT_STYLE_REF);
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const ids = choices.filter((choice) => choice.entryId);
  const worldKey =
    picked ?? (ids.length === 1 ? ids[0].key : choices.length === 1 ? choices[0].key : "");
  const world = choices.find((choice) => choice.key === worldKey);
  const name = title ?? (world?.entryId ? world.label : "");
  const loading = role.isPending || lore.isPending || realms.isPending;
  const failed = role.isError || lore.isError || realms.isError;
  const canEdit = role.data === "owner" || role.data === "editor";
  const canSubmit =
    canEdit &&
    !failed &&
    !loading &&
    !busy &&
    name.trim() &&
    (!choices.length || world) &&
    Number.isFinite(Number(span)) &&
    Number(span) > 0;
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const mapId = await createBlankMap({
        projectId,
        name,
        styleRef,
        spanKm: Number(span),
        entryId: world?.entryId ?? null,
        realmId: world?.realmId ?? null,
      });
      await Promise.all([
        qc.invalidateQueries({ queryKey: qk.maps(projectId) }),
        qc.invalidateQueries({ queryKey: qk.layers(projectId) }),
      ]);
      await navigate({
        to: "/p/$projectId/atlas/$mapId",
        params: { projectId, mapId },
        search: { flat: true, draw: true },
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create the blank map.");
      void qc.invalidateQueries({ queryKey: qk.maps(projectId) });
      void qc.invalidateQueries({ queryKey: qk.layers(projectId) });
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <main className="mx-auto w-full max-w-lg px-4 py-6">
      <Link
        to="/p/$projectId/atlas"
        params={{ projectId }}
        className="inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground"
      >
        <ArrowLeft className="size-4" />
        Atlas
      </Link>
      <h1 className="font-display text-3xl">Draw a world</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Start on blank parchment. Draw your coastlines, then add borders and places. Creating the
        canvas uses no Spark credits.
      </p>
      {loading ? (
        <p role="status" className="py-6">
          Loading your worlds…
        </p>
      ) : failed ? (
        <p role="alert" className="py-6">
          Could not read world settings.{" "}
          <button
            className="underline"
            onClick={() => {
              void role.refetch();
              void lore.refetch();
              void realms.refetch();
            }}
          >
            Try again
          </button>
        </p>
      ) : !canEdit ? (
        <p className="py-6">Only project editors can create maps.</p>
      ) : (
        <form onSubmit={submit} className="mt-5 space-y-4 rounded-xl border bg-card p-4">
          <fieldset className="space-y-4" disabled={busy}>
            {choices.length > 0 ? (
              <div className="space-y-1.5">
                <Label htmlFor="drawing-world">World</Label>
                <select
                  id="drawing-world"
                  required
                  value={worldKey}
                  onChange={(e) => setPicked(e.target.value)}
                  className="block min-h-11 w-full rounded-md border bg-background px-3 text-sm"
                >
                  <option value="" disabled>
                    Choose a world
                  </option>
                  {choices.map((choice) => (
                    <option key={choice.key} value={choice.key}>
                      {choice.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                You can link this map to world lore later.
              </p>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="drawing-name">Map name</Label>
              <Input
                id="drawing-name"
                required
                value={name}
                placeholder="Name your map"
                className="h-11"
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="drawing-km">Equatorial circumference (km)</Label>
              <Input
                id="drawing-km"
                required
                type="number"
                step="any"
                min="0"
                inputMode="decimal"
                value={span}
                className="h-11"
                onChange={(e) => setSpan(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">Earth is about 40,000 km around.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="drawing-style">Artwork style</Label>
              <select
                id="drawing-style"
                value={styleRef}
                onChange={(e) => setStyleRef(e.target.value)}
                className="block min-h-11 w-full rounded-md border bg-background px-3 text-sm"
              >
                {styles.map((style) => (
                  <option key={style.ref} value={style.ref}>
                    {style.name}
                  </option>
                ))}
              </select>
            </div>
          </fieldset>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" disabled={!canSubmit} className="min-h-11 w-full">
            <PencilLine className="size-4" />
            {busy ? "Preparing parchment…" : "Start drawing"}
          </Button>
          <p className="text-center text-xs text-muted-foreground">
            3,840 × 1,920 px · Globe compatible
          </p>
        </form>
      )}
    </main>
  );
}
