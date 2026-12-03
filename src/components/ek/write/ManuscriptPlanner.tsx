import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ek/write/WritingFields";
import { LinkedWriting, Textarea } from "@/components/ek/write/WritingFields";
import { supabase } from "@/integrations/supabase/client";
import { BookWorkshop } from "./BookWorkshop";
import { ideasQuery } from "@/lib/ek/studio-data";

type Chapter = { id: string; title: string; summary: string | null; sort_order: number };

export function ManuscriptPlanner({ projectId, bookId, chapters, mode, openChapter, moveChapter }: {
  projectId: string; bookId: string; chapters: Chapter[]; mode: "dump" | "outline";
  openChapter: (id: string) => void; moveChapter: (id: string, dir: -1 | 1) => Promise<void>;
}) {
  const qc = useQueryClient();
  const ideas = useQuery(ideasQuery(bookId));
  const [note, setNote] = useState("");
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [busy, setBusy] = useState(false);
  const [sparkOpen,setSparkOpen] = useState(false);
  const [sparkStarted,setSparkStarted] = useState(false);
  const [compose, setCompose] = useState(false);
  const bookIdeas = ideas.data?.filter(idea => idea.chapter_id === null) ?? [];

  async function saveNote() {
    if (!note.trim() || busy) return;
    setBusy(true);
    try {
      const { error } = await supabase.from("story_ideas").insert({
        project_id: projectId, manuscript_id: bookId, chapter_id: null,
        text: note.trim(), sort_order: (ideas.data?.at(-1)?.sort_order ?? -1) + 1,
      });
      if (error) throw error;
      setNote("");
      await qc.invalidateQueries({ queryKey: ["storyIdeas", bookId] });
    } catch { toast.error("Could not save your idea. Your text is still here."); }
    finally { setBusy(false); }
  }

  async function addChapter() {
    if (!title.trim() || busy) return;
    setBusy(true);
    try {
      const { error } = await supabase.from("chapters").insert({
        project_id: projectId, manuscript_id: bookId, title: title.trim(),
        summary: summary.trim(), status: "outline", sort_order: (chapters.at(-1)?.sort_order ?? -1) + 1,
      });
      if (error) throw error;
      setCompose(false); setTitle(""); setSummary("");
      await qc.invalidateQueries({ queryKey: ["chapters", bookId] });
      toast.success("Chapter added to the outline");
    } catch { toast.error("Could not add the chapter. Your outline draft is still here."); }
    finally { setBusy(false); }
  }

  return <section className="mx-auto max-w-3xl space-y-4 px-4 py-6">
    <h2 className="font-display text-2xl">{mode === "dump" ? "Mind dump" : "Book outline"}</h2>
    {mode === "dump" ? <>
      <label className="block space-y-2"><span>What’s on your mind?</span>
        <Textarea rows={6} value={note} disabled={busy} onValueChange={value => setNote(value)}
          placeholder="A scene you can picture, a line of dialogue, a twist you haven’t figured out yet…" /></label>
      <Button disabled={busy || !note.trim() || !ideas.isSuccess} onClick={saveNote}>Save idea</Button>
      <Button variant="outline" aria-expanded={sparkOpen} onClick={()=>{setSparkStarted(true);setSparkOpen(!sparkOpen);}}>
        {sparkOpen ? "Hide writing friend" : "Ask Spark about these ideas"}
      </Button>
      {sparkStarted && <div hidden={!sparkOpen}><BookWorkshop projectId={projectId} bookId={bookId} chapters={chapters} mindDumpSeed={note}/></div>}
      {ideas.isError && <Button variant="outline" onClick={() => ideas.refetch()}>Retry loading ideas</Button>}
      {bookIdeas.map(idea => <article key={idea.id} className="space-y-3 rounded-lg border bg-card p-4">
        <p className="whitespace-pre-wrap break-words"><LinkedWriting text={idea.text}/></p>
        <Button variant="outline" size="sm" disabled={compose || busy} onClick={() => {
          setSummary(idea.text); setTitle(""); setCompose(true);
        }}>Plan a chapter from this</Button>
      </article>)}
    </> : <>
      {!chapters.length && <p>Add the first chapter when you know where the story begins.</p>}
      <ol className="space-y-2">{chapters.map((chapter, i) => <li key={chapter.id} className="rounded-lg border bg-card p-4">
        <div className="flex flex-wrap items-center gap-2">
          <button className="min-w-0 flex-1 text-left font-semibold" onClick={() => openChapter(chapter.id)}>{i + 1}. {chapter.title}</button>
          <Button variant="ghost" size="sm" aria-label={`Move ${chapter.title} up`} disabled={busy || i === 0} onClick={async () => {setBusy(true); try {await moveChapter(chapter.id,-1);} finally {setBusy(false);} }}>↑</Button>
          <Button variant="ghost" size="sm" aria-label={`Move ${chapter.title} down`} disabled={busy || i === chapters.length-1} onClick={async () => {setBusy(true); try {await moveChapter(chapter.id,1);} finally {setBusy(false);} }}>↓</Button>
        </div>
        {chapter.summary && <p className="mt-2 whitespace-pre-wrap text-sm"><LinkedWriting text={chapter.summary}/></p>}
      </li>)}</ol>
      {!compose && <Button onClick={() => setCompose(true)}>Outline a chapter</Button>}
    </>}
    {compose && <form className="space-y-3 rounded-lg border p-4" onSubmit={e => {e.preventDefault(); void addChapter();}}>
      <label className="block">Chapter title<Input value={title} autoFocus disabled={busy} onValueChange={value => setTitle(value)} /></label>
      <label className="block">What happens in this chapter?<Textarea rows={5} value={summary} disabled={busy} onValueChange={value => setSummary(value)} /></label>
      <div className="flex gap-2"><Button disabled={busy || !title.trim()}>Add to outline</Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={() => {setCompose(false); setSummary(""); setTitle("");}}>Cancel</Button></div>
    </form>}
  </section>;
}
