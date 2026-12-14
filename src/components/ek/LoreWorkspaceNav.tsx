import type { Ref } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { adjacentLoreWorkspacePages, resolveLoreWorkspacePage, type LoreWorkspacePage, type LoreWorkspacePageId } from "@/lib/ek/lore-workspace";

type LoreNavigationProps = {
  pages: readonly LoreWorkspacePage[];
  value: LoreWorkspacePageId;
  onChange: (page: LoreWorkspacePageId) => void;
  disabled?: boolean;
};

/** One shared navigation for every lore type. All available pages are optional and freely revisitable. */
export function LoreWorkspaceNav({ pages, value, onChange, disabled = false, headingRef, contentId = "lore-workspace-content" }: LoreNavigationProps & {
  headingRef?: Ref<HTMLHeadingElement>;
  contentId?: string;
}) {
  const current = resolveLoreWorkspacePage(value, pages);
  return <div className="mt-4 min-w-0 space-y-3">
    <label className="block text-xs font-medium text-muted-foreground md:hidden">
      Lore page
      <select aria-label="Lore page" aria-controls={contentId} value={current.id} disabled={disabled}
        onChange={event => { const page = pages.find(item => item.id === event.target.value); if (page) onChange(page.id); }}
        className="mt-1 min-h-12 w-full rounded-lg border bg-card px-3 text-sm text-foreground">
        {pages.map(page => <option key={page.id} value={page.id}>{page.label}</option>)}
      </select>
    </label>
    <nav aria-label="Lore pages" className="hidden min-w-0 gap-2 md:grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))" }}>
      {pages.map((page, index) => <button key={page.id} type="button" disabled={disabled}
        aria-current={page.id === current.id ? "page" : undefined} aria-controls={contentId}
        onClick={() => onChange(page.id)}
        className={cn("flex min-h-12 min-w-0 items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50", page.id === current.id ? "border-primary bg-primary/10 text-primary" : "bg-card text-muted-foreground hover:border-primary/50 hover:text-foreground")}>
        <span aria-hidden="true" className="text-xs opacity-60">{index + 1}</span><span className="min-w-0 break-words">{page.label}</span>
      </button>)}
    </nav>
    <div className="rounded-lg border bg-card/60 px-3 py-3 sm:px-4">
      <h2 id="lore-workspace-heading" ref={headingRef} tabIndex={-1} className="scroll-mt-24 font-display text-xl focus:outline-none">{current.label}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{current.description}</p>
    </div>
  </div>;
}

export function LoreWorkspaceFooter({ pages, value, onChange, disabled = false }: LoreNavigationProps) {
  const { previous, next } = adjacentLoreWorkspacePages(value, pages);
  if (!previous && !next) return null;
  return <nav aria-label="Continue through lore pages" className="mt-5 flex min-w-0 flex-wrap items-center justify-between gap-3 border-t pt-4">
    {previous ? <Button type="button" variant="outline" disabled={disabled} className="min-h-11 whitespace-normal text-left" onClick={() => onChange(previous.id)}>
      <ArrowLeft aria-hidden="true" className="size-4 shrink-0" />Back to {previous.label.toLowerCase()}
    </Button> : <span />}
    {next && <Button type="button" variant="outline" disabled={disabled} className="ml-auto min-h-11 whitespace-normal text-left" onClick={() => onChange(next.id)}>
      Continue to {next.label.toLowerCase()}<ArrowRight aria-hidden="true" className="size-4 shrink-0" />
    </Button>}
  </nav>;
}
