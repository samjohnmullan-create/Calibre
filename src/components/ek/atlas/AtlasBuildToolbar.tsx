import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { SparkIcon } from "@/components/ek/SparkIcon";

/** Keep the render entry point visible on a phone while the other editing
 * tools scroll independently. Opening a render review never starts billing. */
export function AtlasBuildToolbar({
  onRender, disabled, disabledReason, children,
}: {
  onRender: () => void;
  disabled: boolean;
  disabledReason?: string;
  children: ReactNode;
}) {
  return (
    <div role="toolbar" aria-label="Build map" className="flex min-w-0 shrink-0 items-center gap-1 border-b bg-muted/30 px-1 py-0.5">
      <Button
        type="button"
        size="sm"
        aria-label="Render map"
        title={disabledReason ?? "Open terrain and artwork rendering"}
        className="min-h-10 shrink-0 gap-1 px-2 text-xs"
        disabled={disabled}
        onClick={onRender}
      >
        <SparkIcon className="size-4" aria-hidden="true" />
        Render
      </Button>
      <div aria-label="Map editing tools" role="group" className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto sm:gap-2 [&>*]:shrink-0">
        {children}
      </div>
    </div>
  );
}
