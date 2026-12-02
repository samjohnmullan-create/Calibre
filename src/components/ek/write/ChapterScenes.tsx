import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { SparkButton } from "@/components/ek/SparkButton";
import { supabase } from "@/integrations/supabase/client";
import { beatsQuery } from "@/lib/ek/studio-data";
import { streamImage } from "@/lib/ek/ai/stream-image";
import { deliverArtwork, usePreparedArtwork } from "@/lib/ek/artwork-download";
import { toast } from "sonner";

const prepare = async (url: string) => (await fetch(url)).blob();
const empty = { Viewpoint: "", Location: "", Goal: "", Obstacle: "", Outcome: "" };
export function ChapterScenes({
  projectId,
  bookId,
  chapterId,
  stage,
  selection,
}: {
  projectId: string;
  bookId: string;
  chapterId: string;
  stage: (s: string) => void;
  selection: () => string;
}) {
  const beats = useQuery(beatsQuery(chapterId)),
    qc = useQueryClient();
  const override = useQuery({
    queryKey: ["chapterVoice", chapterId],
    queryFn: async () => {
      const r = await supabase
        .from("story_ideas")
        .select("text")
        .eq("id", chapterId)
        .eq("chapter_id", chapterId)
        .eq("sort_order", -2147483648)
        .maybeSingle();
      if (r.error) throw r.error;
      return r.data?.text ?? "";
    },
  });
  const [voice, setVoice] = useState<string | null>(null),
    [fields, setFields] = useState(empty),
    [name, setName] = useState("");
  const [brief, setBrief] = useState(""),
    [image, setImage] = useState(""),
    [busy, setBusy] = useState(false);
  const download = usePreparedArtwork(image || undefined, prepare);
  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await task();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not complete the request.");
    } finally {
      setBusy(false);
    }
  }
  async function saveVoice() {
    const r = await supabase
      .from("story_ideas")
      .upsert({
        id: chapterId,
        manuscript_id: bookId,
        project_id: projectId,
        chapter_id: chapterId,
        sort_order: -2147483648,
        used: true,
        text: voice ?? "",
      });
    if (r.error) throw new Error(r.error.message);
    await override.refetch();
    setVoice(null);
    toast.success("Chapter voice saved");
  }
  async function add() {
    const note = Object.entries(fields)
      .filter(([, v]) => v.trim())
      .map(([k, v]) => k + ": " + v)
      .join("\n");
    const r = await supabase
      .from("chapter_beats")
      .insert({
        chapter_id: chapterId,
        project_id: projectId,
        text: name.trim(),
        note,
        sort_order: (beats.data?.at(-1)?.sort_order ?? -1) + 1,
      });
    if (r.error) throw new Error(r.error.message);
    setName("");
    setFields(empty);
    await qc.invalidateQueries({ queryKey: ["storyBeats", chapterId] });
  }
  async function illustrate() {
    const auth = await supabase.auth.getSession();
    if (!auth.data.session) throw new Error("Sign in to generate scene artwork.");
    let final = "";
    await streamImage(
      "/api/generate-artwork",
      { project_id: projectId, entry_id: chapterId, manuscriptScene: true, brief },
      (img, done) => {
        if (done) final = img;
      },
      undefined,
      { Authorization: "Bearer " + auth.data.session.access_token },
    );
    if (!final) throw new Error("Spark returned no scene image.");
    setImage(final);
  }
  return (
    <details className="my-4 rounded border p-3">
      <summary>Scene cards, artwork &amp; chapter voice</summary>
      <fieldset disabled={busy} className="mt-3 space-y-3">
        <label className="block">
          Chapter voice override
          <Textarea
            maxLength={2000}
            placeholder="Leave blank to use the book voice"
            value={voice ?? override.data ?? ""}
            onChange={(e) => setVoice(e.target.value)}
          />
        </label>
        <Button
          variant="outline"
          disabled={voice === null || !override.isSuccess}
          onClick={() => run(saveVoice)}
        >
          Save chapter voice
        </Button>
        <details>
          <summary>New scene card</summary>
          <label>
            Scene title
            <Input maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          {Object.entries(fields).map(([k, v]) => (
            <label className="block" key={k}>
              {k}
              <Input
                maxLength={500}
                value={v}
                onChange={(e) => setFields({ ...fields, [k]: e.target.value })}
              />
            </label>
          ))}
          <Button disabled={!name.trim() || !beats.isSuccess} onClick={() => run(add)}>
            Add scene card
          </Button>
        </details>
        {beats.data?.map((b) => (
          <article key={b.id} className="rounded border p-2">
            <strong>{b.text}</strong>
            <p className="whitespace-pre-wrap">{b.note}</p>
            <Button variant="ghost" onClick={() => stage([b.text, b.note].join("\n"))}>
              Draft this scene
            </Button>
            <Button
              variant="ghost"
              onClick={() => setBrief([b.text, b.note].join("\n").slice(0, 2000))}
            >
              Illustrate this scene
            </Button>
          </article>
        ))}
        <label className="block">
          Scene to illustrate
          <Textarea
            rows={4}
            maxLength={2000}
            value={brief}
            onChange={(e) => setBrief(e.target.value)}
          />
        </label>
        <Button
          variant="outline"
          onClick={() => {
            const s = selection();
            if (s) setBrief(s.slice(0, 2000));
            else toast.info("Select a passage in the chapter first.");
          }}
        >
          Use selected passage
        </Button>
        <SparkButton actions={["cover"]} disabled={!brief.trim()} onClick={() => run(illustrate)}>
          Generate scene image
        </SparkButton>
        {image && (
          <div>
            <img src={image} alt="Generated manuscript scene" />
            <Button
              disabled={!download?.value}
              onClick={() =>
                run(async () => {
                  if (download?.value)
                    await deliverArtwork(
                      download.value,
                      "scene." + (download.value.type.split("/")[1] || "png"),
                    );
                })
              }
            >
              Download image
            </Button>
          </div>
        )}
        {busy && <p role="status">Working…</p>}
      </fieldset>
    </details>
  );
}
