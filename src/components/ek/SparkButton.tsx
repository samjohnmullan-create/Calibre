import { forwardRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { Coins } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { pricesQuery, useCoinAccess } from "@/lib/ek/beta";
import { actionCost } from "@/lib/ek/coins";
import { useSparkMode } from "@/lib/ek/prefs";
import { resolveAction, SPARK_MODE_LABEL, type SparkBase } from "@/lib/ek/spark-modes";
import { cn } from "@/lib/utils";
import { SparkModeSwitch } from "./SparkModeSwitch";

/** A Spark action button priced for the member's saved mode, matching what the server charges. */
export const SparkButton = forwardRef<HTMLButtonElement, Omit<ButtonProps, "asChild"> & { actions: readonly SparkBase[] }>(
  ({ actions, children, className, disabled, variant = "spark", ...props }, ref) => {
    const { data, isPending,isError,refetch } = useQuery(pricesQuery);
    const { data: unlimited } = useCoinAccess();
    const [mode,,modeStatus] = useSparkMode();
    const modeReady=modeStatus?.ready!==false;
    const cost = data ? actionCost(data, actions.map((a) => resolveAction(a, mode))) : null;
    return <span className={cn("inline-flex max-w-full flex-wrap items-center gap-2 align-middle", className?.split(/\s+/).includes("w-full") && "w-full")}>
    <Button ref={ref} type="button" variant={variant} className={cn("h-auto min-h-9 min-w-0 max-w-full flex-wrap whitespace-normal", className)} disabled={disabled || !modeReady || (!unlimited && (cost === null||isError))} {...props}>
      {children}
      <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-normal tabular-nums" title={unlimited ? "Unlimited Spark coins on this account" : `Spark ${SPARK_MODE_LABEL[mode]} mode`}>
        <Coins aria-hidden="true" className="size-3.5" />
        {!modeReady?(modeStatus?.saving?"Saving mode…":modeStatus?.error?"Mode unavailable":"Checking mode…"):unlimited ? "Unlimited" : cost === null||isError ? (isPending ? "Loading cost…" : "Cost unavailable") : `${SPARK_MODE_LABEL[mode]} · ${cost.toLocaleString()} ${cost === 1 ? "coin" : "coins"}`}
      </span>
    </Button>
    <SparkModeSwitch compact disabled={disabled||!modeReady} className="shrink-0" />
    {!disabled&&!unlimited&&(isError||!isPending&&cost===null)&&<Button type="button" variant="ghost" size="sm" className="min-h-9" onClick={e=>{e.preventDefault();e.stopPropagation();void refetch();}}>Retry cost</Button>}
    </span>;
  },
);
SparkButton.displayName = "SparkButton";
