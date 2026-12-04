import type { ReactNode } from "react";

/** Common responsive editor chrome. Content and persistence remain owned by the caller. */
export function WorkspaceEditorHeader({ breadcrumbs, actions }: { breadcrumbs: ReactNode; actions?: ReactNode }) {
  return <header className="sticky top-0 z-20 flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-border/60 bg-background/95 py-2 backdrop-blur-sm">
    <div className="min-w-0 max-w-full">{breadcrumbs}</div>
    {actions && <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">{actions}</div>}
  </header>;
}
