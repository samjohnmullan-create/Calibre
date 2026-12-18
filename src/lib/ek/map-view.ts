// Per-person map viewing options (reference grid, live sky). Stored with the other profile preferences,
// never on the map, so one person's view does not change what collaborators see.
export type MapViewPrefs = {
  /** Overlay accepted heights on the flat map and placement tools. */
  relief: boolean;
  /** Undefined means automatic: guides on blank drafting surfaces, off on artwork. */
  paintedWater?: boolean;
  /** Neutral background where the world has not yet been illustrated. */
  uncharted?: boolean;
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
  const pick = (key: Exclude<keyof MapViewPrefs,"paintedWater"|"uncharted">) => (typeof r[key] === "boolean" ? (r[key] as boolean) : DEFAULT_MAP_VIEW[key]);
  return { ...(typeof r.paintedWater==="boolean"?{paintedWater:r.paintedWater}:{}), ...(typeof r.uncharted==="boolean"?{uncharted:r.uncharted}:{}), relief: pick("relief"), grid: pick("grid"), metricGrid: pick("metricGrid"), parentGrid: pick("parentGrid"), sky: pick("sky"), clouds: pick("clouds"), birds: pick("birds"), weather: pick("weather") };
}


// The untouched drawing ocean is only a working reference, not completed art.
// Never infer coverage from colours or whiten an accepted parent image.
export const UNCHARTED_COLOUR="#eeeae0";
export function paintedWaterVisible(view:MapViewPrefs,blankWorld:boolean,hasParentArtwork:boolean){
  return view.paintedWater??(blankWorld&&!hasParentArtwork);
}
export function unchartedVisible(view:MapViewPrefs,blankWorld:boolean,hasParentArtwork:boolean){
  return view.uncharted!==false&&blankWorld&&!hasParentArtwork;
}
