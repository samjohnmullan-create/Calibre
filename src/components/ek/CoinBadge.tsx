import { Link } from "@tanstack/react-router";
import { Coins } from "lucide-react";
import { useCoinAccess, useWallet } from "@/lib/ek/beta";
import { cn } from "@/lib/utils";

export function CoinBadge({ className }: { className?: string }) {
  const { data } = useWallet();
  const { data: unlimited } = useCoinAccess();
  return (
    <Link to="/coins" className={cn("inline-flex min-h-9 items-center gap-1.5 rounded-md px-2.5 text-sm hover:bg-accent", className)} aria-label={unlimited ? "Unlimited Spark coins" : `${data ?? 0} Spark coins`}>
      <Coins className="h-4 w-4 text-primary" /><span className="font-medium tabular-nums">{unlimited ? "∞" : data ?? "…"}</span><span className="hidden text-muted-foreground sm:inline">{unlimited ? "unlimited" : "coins"}</span>
    </Link>
  );
}
