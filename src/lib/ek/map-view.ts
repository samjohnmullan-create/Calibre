// Per-person map viewing options (reference grid, live sky). Stored with the other profile preferences,
// never on the map, so one person's view does not change what collaborators see.
export type MapViewPrefs = {
  /** Overlay accepted heights on the flat map and placement tools. */
  relief: boolean;
  /** Lettered/numbered reference grid. */
  grid: boolean;
  /** Physical distance grid, separate from stable alphanumeric references. */
  metricGrid: boolean;
  /** On a zoomed-in map, also draw the wider map's squares. */
  parentGrid: boolean;
  /** Master switch for the animated sky. */
  sky: boolean;
  clouds: boolean; birds: boolean; weather: boolean;
};
export const DEFAULT_MAP_VIEW: MapViewPrefs = { relief: true, grid: false, metricGrid: false, parentGrid: true, sky: true, clouds: true, birds: true, weather: true };

export function parseMapView(raw: unknown): MapViewPrefs {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const pick = (key: keyof MapViewPrefs) => (typeof r[key] === "boolean" ? (r[key] as boolean) : DEFAULT_MAP_VIEW[key]);
  return { relief: pick("relief"), grid: pick("grid"), metricGrid: pick("metricGrid"), parentGrid: pick("parentGrid"), sky: pick("sky"), clouds: pick("clouds"), birds: pick("birds"), weather: pick("weather") };
}
