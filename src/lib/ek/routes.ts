// Route types and waypoint kinds for map overlays. Stored inside map_features.style (no schema change).
import { Coins, BedDouble, TowerControl, Ship, Tent, Anchor, DoorOpen, Castle, type LucideIcon } from "lucide-react";

export type RouteTypeId = "road" | "highway" | "track" | "path" | "shipping" | "caravan" | "trade";
export type Traffic = "quiet" | "steady" | "busy" | "major";

export const ROUTE_TYPES: { id: RouteTypeId; label: string; color: string; width: number; dash?: string; casing: boolean; water?: boolean; hint: string }[] = [
  { id: "road", label: "Road", color: "#b08850", width: 2.5, casing: true, hint: "an ordinary road between settlements" },
  { id: "highway", label: "Highway", color: "#e0a83c", width: 4, casing: true, hint: "a major paved highway or king's road" },
  { id: "track", label: "Track", color: "#9b7b55", width: 2, dash: "6 5", casing: true, hint: "a rough cart track or farm lane" },
  { id: "path", label: "Footpath", color: "#b9a27a", width: 1.5, dash: "2 5", casing: false, hint: "a narrow footpath or mountain trail" },
  { id: "shipping", label: "Shipping lane", color: "#4a8fd1", width: 2, dash: "10 7", casing: false, water: true, hint: "a sea or river shipping lane that stays on water" },
  { id: "caravan", label: "Caravan route", color: "#cf7f3a", width: 3, dash: "0.5 7", casing: false, hint: "a desert or steppe caravan route between oases and waystations" },
  { id: "trade", label: "Trade route", color: "#c8913a", width: 2.5, dash: "12 4 2 4", casing: false, hint: "a long-distance trade route" },
];
export const TRAFFIC: { id: Traffic; label: string; scale: number }[] = [
  { id: "quiet", label: "Quiet", scale: 0.75 }, { id: "steady", label: "Steady", scale: 1 },
  { id: "busy", label: "Busy", scale: 1.4 }, { id: "major", label: "Major artery", scale: 1.9 },
];

export const WAYPOINTS: { id: string; label: string; icon: LucideIcon }[] = [
  { id: "toll", label: "Toll", icon: Coins }, { id: "inn", label: "Inn", icon: BedDouble }, { id: "lighthouse", label: "Lighthouse", icon: TowerControl },
  { id: "ferry", label: "Ferry", icon: Ship }, { id: "waystation", label: "Waystation", icon: Tent }, { id: "port", label: "Port", icon: Anchor },
  { id: "gate", label: "Gate / checkpoint", icon: DoorOpen }, { id: "fort", label: "Fort", icon: Castle },
];
export const waypoint = (id?: string) => WAYPOINTS.find((w) => w.id === id);
export const routeType = (id?: string) => ROUTE_TYPES.find((r) => r.id === id);

/** Resolved stroke for a route: explicit colour/pattern override the type; traffic scales width. */
export function routeStroke(style: { route?: string; traffic?: string; color?: string; pattern?: string }, fallbackColor: string) {
  const t = routeType(style.route);
  const scale = TRAFFIC.find((x) => x.id === style.traffic)?.scale ?? 1;
  const width = (t?.width ?? 2.5) * scale;
  const dash = style.pattern === "dashed" ? "8 6" : style.pattern === "solid" ? undefined : t?.dash;
  return { color: style.color ?? t?.color ?? fallbackColor, width, dash, casing: t ? t.casing : true };
}

/** Places (markers) the route passes, ordered along it, with distance from the start as a fraction of map width. */
export function routeStops<T extends { id: string; geometry: [number, number][] }>(line: [number, number][], markers: T[], aspect = 1, tol = 0.015): { f: T; along: number }[] {
  const out: { f: T; along: number }[] = [];
  for (const f of markers) {
    const [px, py] = f.geometry[0]; let best = Infinity, at = 0, run = 0;
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = line[i - 1], [bx, by] = line[i];
      const dx = bx - ax, dy = (by - ay) * aspect, l2 = dx * dx + dy * dy || 1e-12;
      const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * aspect * dy) / l2));
      const d = Math.hypot(px - (ax + t * dx), (py - ay) * aspect - t * dy);
      if (d < best) { best = d; at = run + t * Math.sqrt(l2); }
      run += Math.sqrt(l2);
    }
    if (best <= tol) out.push({ f, along: at });
  }
  return out.sort((a, b) => a.along - b.along);
}
