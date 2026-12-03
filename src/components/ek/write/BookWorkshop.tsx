import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ek/write/WritingFields";
import { Textarea } from "@/components/ek/write/WritingFields";
import { SparkButton } from "@/components/ek/SparkButton";
import { supabase } from "@/integrations/supabase/client";
import { useLoreIndex } from "@/lib/ek/api";
import { ideasQuery } from "@/lib/ek/studio-data";
import { readProfile, styleFields, type Profile } from "@/lib/ek/manuscript-style";
import { planManuscript } from "@/lib/ek/ai/manuscript.functions";
import { toast } from "sonner";

type Props = {
  mindDumpSeed?: string;
  projectId: string;
  bookId: string;
  chapters: { title: string; summary: string | null; sort_order: number }[];
};
type Card = { id: string; title: string; summary: string; keep: boolean };
export function BookWorkshop(props: Props) {
  const profile = useQuery({
    queryKey: ["bookVoice", props.bookId],
    queryFn: async () => {
      const r = await supabase
        .from("story_ideas")
        .select("text")
        .eq("manuscript_id", props.bookId)
        .eq("id", props.bookId)
        .eq("sort_order", -2147483648)
        .maybeSingle();
      if (r.error) throw r.error;
      return readProfile(r.data?.text);
    },
  });
  if (profile.isError)
    return <Button onClick={() => profile.refetch()}>Retry loading genre &amp; voice</Button>;
  return profile.data ? (
    <Workshop {...props} initial={profile.data} />
  ) : (
    <p>Loading book profile…</p>
  );
}
function Workshop({
  projectId,
  bookId,
  chapters,
  initial,
  mindDumpSeed,
}: Props & { initial: Profile }) {
  const [profile, setProfile] = useState(initial),
    [sample, setSample] = useState(""),
    [preview, setPreview] = useState("");
  const [count, setCount] = useState(""),
    [cards, setCards] = useState<Card[]>([]),
    [busy, setBusy] = useState(false);
  const inMindDump = mindDumpSeed !== undefined;
  const [directions, setDirections] = useState<{ title: string; summary: string }[]>([]);
  const [chosen, setChosen] = useState("");
  const [reply, setReply] = useState("");
  const [includeSaved, setIncludeSaved] = useState(true);
  const [search, setSearch] = useState("");
  const ideas = useQuery(ideasQuery(bookId)),
    lore = useLoreIndex(projectId),
    qc = useQueryClient();
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not complete the request.");
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (JSON.stringify(profile).length > 8000)
      throw new Error("Shorten the book profile to 8,000 characters including linked entries.");
    const r = await supabase.from("story_ideas").upsert({
      id: bookId,
      project_id: projectId,
      manuscript_id: bookId,
      chapter_id: null,
      used: true,
      sort_order: -2147483648,
      text: JSON.stringify(profile),
    });
    if (r.error) throw new Error(r.error.message);
    qc.setQueryData(["bookVoice", bookId], profile);
    toast.success("Book profile saved");
  }
  async function suggest(
    task: "brainstorm" | "outline" | "preview" | "analyse" | "chapter",
    index = 0,
  ) {
    const notes = (inMindDump && !includeSaved ? [] : (ideas.data ?? []))
      .filter((i) => !i.chapter_id && !i.used)
      .map((i) => i.text);
    const material =
      task === "analyse"
        ? sample
        : task === "preview"
          ? sample || notes[0] || ""
          : JSON.stringify({
              ideas: notes,
              ...(task === "brainstorm" && directions.length
                ? { previousDirections: directions }
                : {}),
              ...(inMindDump
                ? { seed: mindDumpSeed, chosenDirection: chosen, authorReply: reply }
                : {}),
              existing: chapters.map((c) => [c.title, c.summary]),
              ...(task === "chapter"
                ? { target: index + 1, proposed: cards.map((c) => [c.title, c.summary]) }
                : {}),
            });
    if (material.length > 24000)
      throw new Error(
        "This request exceeds 24,000 characters. Shorten the material before generating.",
      );
    const out = await planManuscript({
      data: { bookId, profile, task, material, count: Number(count) },
    });
    if (!out.ok) throw new Error(out.error);
    if (task === "brainstorm") setDirections(out.chapters);
    if (task === "preview") setPreview(out.text);
    if (task === "analyse") setProfile({ ...profile, voice: out.text });
    if (task === "outline")
      setCards(out.chapters.map((c) => ({ ...c, id: crypto.randomUUID(), keep: true })));
    if (task === "chapter")
      setCards(cards.map((c, i) => (i === index ? { ...c, ...out.chapters[0] } : c)));
  }
  async function accept() {
    const selected = cards.filter((c) => c.keep);
    if (!selected.length || selected.some((c) => !c.title.trim()))
      throw new Error("Give each selected chapter a title.");
    const start = (chapters.at(-1)?.sort_order ?? -1) + 1;
    const r = await supabase.from("chapters").upsert(
      selected.map((c, i) => ({
        id: c.id,
        project_id: projectId,
        manuscript_id: bookId,
        title: c.title.trim(),
        summary: c.summary,
        status: "outline",
        sort_order: start + i,
      })),
      { ignoreDuplicates: true },
    );
    if (r.error) throw new Error(r.error.message);
    setCards(cards.filter((c) => !c.keep));
    await qc.invalidateQueries({ queryKey: ["chapters", bookId] });
    toast.success("Selected chapters added");
  }
  const canStart = !!(
    mindDumpSeed?.trim() ||
    chosen ||
    reply.trim() ||
    (includeSaved && ideas.data?.some((i) => !i.chapter_id && !i.used && i.text.trim()))
  );
  const directionText = (d: { title: string; summary: string }) => d.title + "\n" + d.summary;
  const spark = (label: string, action: () => Promise<void>, disabled = false) => (
    <SparkButton actions={["write"]} disabled={disabled || busy} onClick={() => run(action)}>
      {label}
    </SparkButton>
  );
  return (
    <fieldset disabled={busy} className="mx-auto max-w-3xl space-y-4 px-4 py-6">
      {!inMindDump && (
        <>
          <h2 className="font-display text-2xl">Genre &amp; voice</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {Object.entries(styleFields).map(([key, label]) => (
              <label key={key}>
                {label}
                <Textarea
                  rows={2}
                  maxLength={6000}
                  value={profile[key as keyof typeof styleFields]}
                  onValueChange={(value) => setProfile({ ...profile, [key]: value })}
                />
              </label>
            ))}
          </div>
          <details>
            <summary>Story bible · {profile.lore.length} linked entries</summary>
            <Input
              aria-label="Search world lore"
              placeholder="Find a character, place or event"
              value={search}
              onValueChange={(value) => setSearch(value)}
            />
            {(lore.data ?? [])
              .filter(
                (l) =>
                  !l.is_secret &&
                  (profile.lore.includes(l.id) ||
                    l.name.toLowerCase().includes(search.toLowerCase())),
              )
              .sort(
                (a, b) => Number(profile.lore.includes(b.id)) - Number(profile.lore.includes(a.id)),
              )
              .slice(0, 60)
              .map((l) => (
                <label className="block" key={l.id}>
                  <input
                    type="checkbox"
                    checked={profile.lore.includes(l.id)}
                    disabled={!profile.lore.includes(l.id) && profile.lore.length >= 30}
                    onChange={(e) =>
                      setProfile({
                        ...profile,
                        lore: e.target.checked
                          ? [...profile.lore, l.id]
                          : profile.lore.filter((id) => id !== l.id),
                      })
                    }
                  />{" "}
                  {l.name}
                </label>
              ))}
          </details>
          <Button onClick={() => run(save)}>Save book profile</Button>
          <details>
            <summary>Try a voice or analyse your writing</summary>
            <Textarea
              aria-label="Writing sample or scene"
              rows={5}
              maxLength={10000}
              placeholder="Paste your own prose or describe a moment to preview."
              value={sample}
              onValueChange={(value) => setSample(value)}
            />
            <div className="flex flex-wrap gap-2">
              {spark("Suggest voice from sample", () => suggest("analyse"), !sample.trim())}
              {spark(
                "Preview two voices",
                () => suggest("preview"),
                !sample.trim() && !ideas.data?.some((i) => !i.chapter_id && !i.used),
              )}
            </div>
            {preview && <p className="whitespace-pre-wrap">{preview}</p>}
          </details>
        </>
      )}
      {inMindDump ? (
        <>
          <h3 className="font-display text-xl">Talk it through with Spark</h3>
          {!!ideas.data?.some((i) => !i.chapter_id && !i.used) && (
            <label className="flex gap-2">
              <input
                type="checkbox"
                checked={includeSaved}
                onChange={(e) => setIncludeSaved(e.target.checked)}
              />
              Include saved mind dump ideas
            </label>
          )}
          {spark(
            directions.length ? "Suggest other directions" : "Suggest story directions",
            () => suggest("brainstorm"),
            !canStart || !!cards.length || (includeSaved && !ideas.isSuccess),
          )}
          {directions.map((d, i) => (
            <article key={i} className="space-y-2 rounded border p-3">
              <strong>{d.title}</strong>
              <p>{d.summary}</p>
              <Button
                variant="outline"
                disabled={!!cards.length}
                aria-pressed={chosen === directionText(d)}
                onClick={() => setChosen(chosen === directionText(d) ? "" : directionText(d))}
              >
                {chosen === directionText(d) ? "Direction selected" : "Explore this direction"}
              </Button>
            </article>
          ))}
          {chosen && (
            <p className="text-sm">
              Following: {chosen.split("\n")[0]}{" "}
              <Button variant="ghost" disabled={!!cards.length} onClick={() => setChosen("")}>
                Clear
              </Button>
            </p>
          )}
          <label className="block">
            Your reply or twist
            <Textarea
              rows={2}
              maxLength={3000}
              value={reply}
              onValueChange={setReply}
              placeholder="What if Claire already knows who took it?"
            />
          </label>
        </>
      ) : (
        <h3 className="font-display text-xl">Outline from your mind dump</h3>
      )}
      <label>
        Chapter count
        <Input
          type="number"
          min={1}
          max={24}
          placeholder="Let Spark choose"
          value={count}
          onValueChange={(value) => setCount(value)}
        />
      </label>
      {spark(
        inMindDump ? "Draft a book outline" : "Suggest book outline",
        () => suggest("outline"),
        (inMindDump && !canStart) ||
          !!cards.length ||
          !ideas.isSuccess ||
          (!!count &&
            (!Number.isInteger(Number(count)) || Number(count) < 1 || Number(count) > 24)),
      )}
      {cards.map((card, index) => (
        <article key={card.id} className="space-y-2 rounded border p-3">
          <label>
            <input
              type="checkbox"
              checked={card.keep}
              onChange={(e) =>
                setCards(
                  cards.map((c) => (c.id === card.id ? { ...c, keep: e.target.checked } : c)),
                )
              }
            />{" "}
            Keep chapter {index + 1}
          </label>
          <Input
            aria-label="Proposed chapter title"
            value={card.title}
            onValueChange={(value) =>
              setCards(cards.map((c) => (c.id === card.id ? { ...c, title: value } : c)))
            }
          />
          <Textarea
            aria-label="Proposed chapter summary"
            value={card.summary}
            onValueChange={(value) =>
              setCards(cards.map((c) => (c.id === card.id ? { ...c, summary: value } : c)))
            }
          />
          <div className="flex flex-wrap gap-2">
            {[-1, 1].map((d) => (
              <Button
                key={d}
                variant="outline"
                disabled={!cards[index + d]}
                onClick={() => {
                  const next = cards.slice();
                  next[index] = next[index + d];
                  next[index + d] = card;
                  setCards(next);
                }}
              >
                {d < 0 ? "Move up" : "Move down"}
              </Button>
            ))}
            {spark("Regenerate chapter", () => suggest("chapter", index))}
          </div>
        </article>
      ))}
      {!!cards.length && (
        <div className="flex gap-2">
          <Button disabled={!cards.some((c) => c.keep)} onClick={() => run(accept)}>
            Add selected chapters
          </Button>
          <Button variant="ghost" onClick={() => setCards([])}>
            Discard proposals
          </Button>
        </div>
      )}
      {busy && <p role="status">Working…</p>}
    </fieldset>
  );
}
