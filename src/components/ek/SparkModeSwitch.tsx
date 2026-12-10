import { Brain, Zap } from "lucide-react";
import { useSparkMode } from "@/lib/ek/prefs";
import { SPARK_MODE_LABEL, SPARK_MODES, type SparkMode } from "@/lib/ek/spark-modes";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

const ICON: Record<SparkMode, typeof Zap> = { lite: Zap, thinking: Brain };
export const SPARK_MODE_HINT: Record<SparkMode, string> = {
  lite: "Fast and frugal: a capable model at a lower price.",
  thinking: "The strongest model for each task, with deeper reasoning and higher-quality images.",
};

/** Lite / Thinking choice saved to the member's profile; every Spark button and the server follow it. */
export function SparkModeSwitch({ compact = false, className, disabled = false }: { compact?: boolean; className?: string; disabled?: boolean }) {
  const [mode, setMode,status] = useSparkMode();
  return <div role="radiogroup" aria-label="Spark mode" className={cn("grid grid-cols-2 gap-1 rounded-lg border bg-background p-1", className)}>
    {SPARK_MODES.map((m) => {
      const Icon = ICON[m];
      return <Button key={m} type="button" variant="ghost" size="sm" role="radio" aria-checked={mode === m} disabled={disabled||status?.ready===false} title={SPARK_MODE_HINT[m]} onClick={(e) => { e.preventDefault(); e.stopPropagation(); if (mode !== m) setMode(m); }}
        className={cn("h-9 min-w-0 gap-1.5 px-2 text-xs font-medium",
          mode === m ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground")}>
        <Icon aria-hidden="true" className="size-3.5 shrink-0" />{SPARK_MODE_LABEL[m]}
      </Button>;
    })}
    {!compact && <p className="col-span-2 px-1 pt-1 text-xs text-muted-foreground">{SPARK_MODE_HINT[mode]}</p>}
    {status?.error&&<Button type="button" variant="ghost" size="sm" className="col-span-2 min-h-9" onClick={e=>{e.preventDefault();e.stopPropagation();status.retry();}}>Retry mode</Button>}
  </div>;
}
