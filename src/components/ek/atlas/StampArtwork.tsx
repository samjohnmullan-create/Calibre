import { memo } from "react";
import {
  stampBounds,
  stampInfo,
  type StampPlacement,
  type StampProjection,
} from "@/lib/ek/atlas-stamps";
import type { Feature } from "@/lib/ek/api";
import type { Pt } from "@/lib/ek/geometry";
import { markerScale } from "@/lib/ek/marker-editing";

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
  icon,
  projection,
  opacity,
  W,
  H,
  clipPath,
}: GroundStamp & { W: number; H: number; clipPath?: string }) {
  const stamp = stampInfo(icon);
  if (!stamp || !point) return null;
  return (
    <image
      href={stamp.image}
      {...stampBounds(point, scale, W, H, projection)}
      opacity={opacity}
      clipPath={clipPath}
      aria-label={stamp.label}
    >
      {clipPath && <title>{stamp.label}</title>}
    </image>
  );
});

export function LinkedStampArtwork({
  links,
  W,
  H,
  clipPath,
}: {
  links: LinkedStamps;
  W: number;
  H: number;
  clipPath?: string;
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
        W={W}
        H={H}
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
