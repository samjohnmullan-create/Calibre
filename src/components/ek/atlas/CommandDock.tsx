import type { ComponentType, ReactNode } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type CommandGroup = "select" | "place" | "territory" | "route" | "terrain" | "spark";
export type CommandCategory = { key: CommandGroup; label: string; icon: ComponentType<{ className?: string }> };

/** Presentation only: the editor owns tools, selection and all persistence. */
export function CommandDock({ categories, group, expanded, onCategory, onCollapse, children, hidden, onAction }: {
  categories: CommandCategory[]; group: CommandGroup; expanded: boolean;
  onCategory: (group: CommandGroup) => void; onCollapse: () => void;
  children: ReactNode; hidden?: boolean; onAction: () => void;
}) {
  const category = categories.find((c) => c.key === group);
  return <div className="command-dock pointer-events-none absolute inset-x-0 bottom-0 z-30 px-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] md:px-3 md:pb-3">
    {expanded && !hidden && category && <section aria-label={`${category.label} tools`} className="command-tools pointer-events-auto mx-auto mb-2 flex max-h-[min(48dvh,36rem)] w-full max-w-xl flex-col overflow-hidden rounded-lg border bg-popover/95 shadow-panel backdrop-blur">
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center border-b px-3 py-1">
        <div className="flex min-w-0 items-center gap-2 text-sm font-medium"><category.icon className="h-4 w-4 shrink-0 text-primary" /><span className="truncate">{category.label}</span></div>
        <Button variant="ghost" size="icon" aria-label="Minimise tools" onClick={onCollapse} className="h-11 w-11 shrink-0"><ChevronDown /></Button>
      </header>
      <div className="min-h-0 overscroll-contain overflow-y-auto p-3" onClick={(event) => {
        const target = event.target;
        if (target instanceof Element && target.closest('[data-map-action]')) onAction();
      }}>{children}</div>
    </section>}
    <nav aria-label="Map commands" className="pointer-events-auto mx-auto grid w-full max-w-2xl gap-1 rounded-lg border bg-popover/95 p-1 shadow-panel backdrop-blur" style={{gridTemplateColumns:`repeat(${Math.max(1,categories.length)},minmax(0,1fr))`}}>
      {categories.map((c) => <Button key={c.key} variant={group === c.key ? "default" : "ghost"} aria-label={c.label} aria-pressed={group === c.key} aria-expanded={group === c.key && expanded && !hidden} onClick={() => onCategory(c.key)}
        className="h-11 min-w-0 flex-col gap-0.5 px-0.5 text-[10px] md:h-12 md:flex-row md:gap-2 md:px-2 md:text-xs">
        <c.icon className="h-4 w-4 shrink-0" /><span className="w-full truncate md:w-auto">{c.key === "route" ? "Roads" : c.key === "territory" ? "Borders" : c.label}</span>
        {group === c.key && expanded && !hidden && <ChevronUp className="hidden h-3 w-3 md:block" />}
      </Button>)}
    </nav>
  </div>;
}