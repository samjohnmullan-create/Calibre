import { useState } from "react";
import { useSignedUrl } from "@/lib/ek/api";
import { tokenPath } from "@/lib/ek/token";
import { typeDef } from "@/lib/ek/lore-types";
import { cn } from "@/lib/utils";

/** Every lore entry has a token: its Spark/imported token when set, otherwise a generic stamp from its type icon. */
export function LoreTokenSvg({ properties, type, name, r = 16, active }: { properties?: unknown; type: string; name: string; r?: number; active?: boolean }) {
  const { data: url } = useSignedUrl(tokenPath(properties));
  const [failed, setFailed] = useState<string | null>(null);
  if (url && url !== failed) return <image href={url} x={-r} y={-r} width={r * 2} height={r * 2} preserveAspectRatio="xMidYMid meet" aria-label={`${name} token`} onError={() => setFailed(url)} pointerEvents="none" />;
  return <GenericTokenSvg type={type} r={r} active={active} />;
}

export function GenericTokenSvg({ type, r = 16, active, fill }: { type: string; r?: number; active?: boolean; fill?: string }) {
  const Icon = typeDef(type).icon; const s = r * 1.1;
  return <g pointerEvents="none">
    <circle r={r} fill={fill} className={cn(!fill && (active ? "fill-primary" : "fill-card"), "stroke-primary")} strokeWidth={Math.max(1.5, r / 8)} />
    <Icon x={-s / 2} y={-s / 2} width={s} height={s} strokeWidth={2} className={fill || active ? "text-background" : "text-primary"} />
  </g>;
}

export function LoreTokenBadge({ properties, type, name, className }: { properties?: unknown; type: string; name: string; className?: string }) {
  const { data: url } = useSignedUrl(tokenPath(properties));
  const [failed, setFailed] = useState<string | null>(null);
  const Icon = typeDef(type).icon;
  if (url && url !== failed) return <img src={url} alt={`${name} token`} onError={() => setFailed(url)} className={cn("h-6 w-6 shrink-0 object-contain", className)} />;
  return <span aria-hidden className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 border-primary bg-card text-primary", className)}><Icon className="h-[55%] w-[55%]" /></span>;
}
