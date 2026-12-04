import { ChevronRight } from "lucide-react";
import { Component, useEffect, useState,type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** A broken optional tool must not take down the entire lore editor. */
class SectionRecovery extends Component<{title:string;children:ReactNode},{failed:boolean}> {
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  render(){
    if(!this.state.failed)return this.props.children;
    return <div role="alert" className="space-y-2 text-sm">
      <p>{this.props.title} could not load. Other sections are still available.</p>
      <p className="text-xs text-muted-foreground">Retry this section or reopen the entry. Unsaved input inside the failed section may need to be entered again.</p>
      <button type="button" className="rounded-md border px-3 py-2 text-xs" onClick={()=>this.setState({failed:false})}>Retry section</button>
    </div>;
  }
}

/** Optional lazy mounting for expensive tools. Once activated, retain children so closing a section or switching tabs never discards drafts or interrupts generation. */
export function EntrySection({ id, title, children, hidden = false, onOpenChange, loadOn }: { id?: string; title: string; children: ReactNode; hidden?: boolean; onOpenChange?: (open: boolean) => void; loadOn?:"open"|"visible" }) {
  const [loaded,setLoaded]=useState(!loadOn||loadOn==="visible"&&!hidden);
  useEffect(()=>{if(loadOn==="visible"&&!hidden)setLoaded(true);},[loadOn,hidden]);
  const renderChildren=!loadOn||loaded||loadOn==="visible"&&!hidden;
  return <details id={id} data-entry-section hidden={hidden} onToggle={event => { if (event.target === event.currentTarget) {if(event.currentTarget.open)setLoaded(true);onOpenChange?.(event.currentTarget.open);} }} className={cn("group/entry scroll-mt-20 min-w-0 rounded-lg border bg-card", hidden && "hidden")}>
    <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm font-medium hover:bg-accent/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
      <span className="min-w-0 break-words">{title}</span>
      <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none group-open/entry:rotate-90" />
    </summary>
    <div className="min-w-0 border-t p-2.5 sm:p-4">{renderChildren&&<SectionRecovery title={title}>{children}</SectionRecovery>}</div>
  </details>;
}

export function revealEntrySection(id: string): HTMLElement | null {
  const target = document.getElementById(id);
  if (!target) return null;
  // Open every enclosing disclosure, including nested tool panels. Opening only
  // the closest panel can leave it hidden inside a collapsed parent.
  const disclosure = target.closest<HTMLDetailsElement>("details[data-entry-section]");
  let panel = target.closest<HTMLDetailsElement>("details");
  while (panel) {
    panel.open = true;
    panel = panel.parentElement?.closest<HTMLDetailsElement>("details") ?? null;
  }
  return disclosure ?? target;
}

export function SectionNav({ items }: { items: { id: string; label: string }[] }) {
  const [active,setActive]=useState("");
  useEffect(() => {
    function revealHash() {
      const id = window.location.hash.slice(1);
      if (!id) return;
      const target = revealEntrySection(id);
      if (target) requestAnimationFrame(() => target.scrollIntoView?.({ block: "start" }));
    }
    revealHash();
    window.addEventListener("hashchange", revealHash);
    return () => window.removeEventListener("hashchange", revealHash);
  }, []);
  return <nav aria-label="On this page" className="mt-3 space-y-2"><div className="flex min-w-0 items-center justify-between gap-2"><label className="text-xs font-medium text-muted-foreground" htmlFor="entry-section-jump">Jump to section</label><select id="entry-section-jump" aria-label="Jump to section" className="min-h-10 max-w-[70%] rounded border bg-background px-2 text-xs" value={active} onChange={e=>{setActive(e.target.value);if(e.target.value)revealEntrySection(e.target.value)?.scrollIntoView?.({block:"start"});}}><option value="">Select section…</option>{items.map(i=><option key={i.id} value={i.id}>{i.label}</option>)}</select></div><div className="flex min-w-0 gap-1.5 overflow-x-auto pb-2">
    {items.map(item => <a key={item.id} href={`#${item.id}`} onClick={event => {
      if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {setActive(item.id);revealEntrySection(item.id)?.scrollIntoView?.({ block: "start" });}
    }} className="inline-flex min-h-11 shrink-0 items-center rounded-md border px-3 text-xs text-muted-foreground transition hover:border-primary hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring">{item.label}</a>)}
  </div></nav>;
}
