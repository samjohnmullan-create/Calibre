import { memo, useId } from "react";
import {
  stampBounds,
  stampCanopyTexture,
  stampInfo,
  type StampPlacement,
  type StampProjection,
} from "@/lib/ek/atlas-stamps";
import type { Feature } from "@/lib/ek/api";
import type { Pt } from "@/lib/ek/geometry";
import { markerScale, stampRotation } from "@/lib/ek/marker-editing";

export type GroundStamp = StampPlacement & {
  projection?: StampProjection;
  opacity?: number;
};

type Projected = Feature & { stampProjection: StampProjection };
export type LinkedStamps = {
  parents: readonly (Projected & { childGeom: Pt[] })[];
  children: readonly (Projected & { parentPt: Pt })[];
  layers: ReadonlyMap<string, { opacity: number }>;
};

// The base image and this SVG share MapViewport's camera. No inverse zoom,
// icon-size limit or touch padding is allowed on the actual terrain artwork.
export const StampArtwork = memo(function StampArtwork({
  point,
  scale,
  rotation = 0,
  icon,
  projection,
  opacity,
  W,
  H,
  clipPath,
  spanKm,
}: GroundStamp & { W: number; H: number; clipPath?: string; spanKm?: number | null }) {
  const maskId = "canopy-" + useId();
  const stamp = stampInfo(icon);
  if (!stamp || !point) return null;
  const bounds = stampBounds(point, scale, W, H, projection);
  // Rotate in the original map's pixel space, before parent/child calibration.
  const turn = rotation
    ? `rotate(${rotation} ${bounds.x + bounds.width / 2} ${bounds.y + bounds.height / 2})`
    : "";
  const transform = [bounds.transform, turn].filter(Boolean).join(" ") || undefined;
  const canopy = stampCanopyTexture(icon, scale, W, H, spanKm, projection);
  const artwork = canopy ? (
    <g transform={transform} opacity={opacity} aria-label={stamp.label} data-canopy-texture>
      <defs>
        <radialGradient id={maskId + "-feather"}><stop offset="0%" stopColor="white"/><stop offset="64%" stopColor="white" stopOpacity={0.94}/><stop offset="100%" stopColor="white" stopOpacity={0}/></radialGradient>
        <mask id={maskId} maskUnits="userSpaceOnUse" x={bounds.x} y={bounds.y} width={bounds.width} height={bounds.height}>
          <rect x={bounds.x} y={bounds.y} width={bounds.width} height={bounds.height} fill={"url(#"+maskId+"-feather)"}/>
        </mask>
      </defs>
      <image href={canopy} x={bounds.x} y={bounds.y} width={bounds.width} height={bounds.height} mask={"url(#"+maskId+")"}/>
    </g>
  ) : (
    <image
      href={stamp.image}
      {...bounds}
      transform={transform}
      opacity={opacity}
      clipPath={rotation ? undefined : clipPath}
      aria-label={stamp.label}
    >
      {clipPath && <title>{stamp.label}</title>}
    </image>
  );
  // Keep the map edge stationary when a stamp crosses it.
  return (canopy || rotation) && clipPath ? <g clipPath={clipPath}>{artwork}</g> : artwork;
});

export function LinkedStampArtwork({
  links,
  W,
  H,
  clipPath,
  spanKm,
}: {
  links: LinkedStamps;
  W: number;
  H: number;
  clipPath?: string;
  spanKm?: number | null;
}) {
  function render(f: Projected, point: Pt, opacity: number) {
    const icon = f.style?.icon;
    if (f.kind !== "marker" || !icon || !stampInfo(icon) || !point) return null;
    return (
      <StampArtwork
        key={f.id}
        icon={icon}
        point={point}
        scale={markerScale(f)}
        rotation={stampRotation(f.style)}
        W={W}
        H={H}
        spanKm={spanKm}
        projection={f.stampProjection}
        opacity={opacity * (links.layers.get(f.layer_id ?? "")?.opacity ?? 1)}
      />
    );
  }
  return (
    <g pointerEvents="none" clipPath={clipPath}>
      {links.parents.map((f) => render(f, f.childGeom[0], 0.55))}
      {links.children.map((f) => render(f, f.parentPt, 1))}
    </g>
  );
}
