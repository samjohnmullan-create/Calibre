import {useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {Button} from "@/components/ui/button";
import {ideasQuery} from "@/lib/ek/studio-data";
import {BIBLE_SECTIONS,buildStoryBible,type BibleSection} from "@/lib/ek/story-bible-export";
import type {LoreEntry} from "@/lib/ek/api";
import type {StoryThread} from "@/lib/ek/story-tracker";
import type {ManuscriptChapter} from "@/lib/ek/manuscript-intelligence";
export function StoryBibleExport({title,projectId,bookId,entries,selected,chapters,threads,ready}:{title:string;projectId:string;bookId:string;entries:LoreEntry[];selected:string[];chapters:ManuscriptChapter[];threads:StoryThread[];ready:boolean}){
 const [sections,setSections]=useState<BibleSection[]>(["outline","lore"]),[preview,setPreview]=useState(false);
 const ideas=useQuery({...ideasQuery(bookId),enabled:sections.includes("ideas")});
 const valid=ready&&sections.length>0&&(!sections.includes("ideas")||ideas.isSuccess);
 const content=valid?buildStoryBible({title,projectId,entries,selected,chapters,threads,ideas:(ideas.data??[]).filter(i=>i.project_id===projectId&&i.manuscript_id===bookId),sections}):"";
 function download(){if(!valid)return;const url=URL.createObjectURL(new Blob([content],{type:"text/markdown;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="story-bible.md";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 return <section className="rounded-xl border bg-card p-3 space-y-3" aria-label="Story Bible"><h3 className="font-display text-xl">Story Bible</h3><p className="text-xs text-muted-foreground">Choose export sections. Plot plans and unused ideas are opt-in because they can contain spoilers. Preview the exact document before sharing.</p><div className="grid gap-2 sm:grid-cols-2">{BIBLE_SECTIONS.map(s=><label key={s} className="flex gap-2 items-center text-sm"><input type="checkbox" checked={sections.includes(s)} onChange={e=>setSections(old=>e.target.checked?[...old,s]:old.filter(x=>x!==s))}/>{{outline:"Chapter outline & metadata",threads:"Character arcs & plot plans",lore:"Selected canonical lore ("+selected.length+")",ideas:"Unused mind dump & chapter ideas"}[s]}</label>)}</div>{sections.includes("ideas")&&ideas.isError&&<p role="alert" className="text-xs text-destructive">Ideas could not load. Retry or deselect that section.</p>}<div className="flex flex-wrap gap-2"><Button variant="outline" disabled={!valid} onClick={()=>setPreview(v=>!v)}>{preview?"Hide preview":"Preview export"}</Button><Button disabled={!valid} onClick={download}>Export Markdown</Button></div>{preview&&valid&&<pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded border p-3 text-xs font-sans">{content}</pre>}</section>;
}
