import { useId } from "react";
import type { Pt } from "@/lib/ek/geometry";
import type { Hydrology } from "@/lib/ek/hydrology";

/** Keep authored water in map coordinates. Older survey outlines describe
 * existing artwork and should only be highlighted in the physical view. */
export function PaintedWater({
  water,
  width,
  height,
  land,
}: {
  water: Hydrology;
  width: number;
  height: number;
  land?: Pt[][];
}) {
  const id = useId().replace(/[^A-Za-z0-9_-]/g, "");
  const lakes = water.lakes.filter((lake) => lake.painted);
  const rivers = water.rivers.filter((river) => river.width !== undefined);
  if ((!rivers.length && !lakes.length) || land?.length === 0) return null;
  const points = (pts: Pt[]) => pts.map(([x, y]) => x * width + "," + y * height).join(" ");
  const tile = height * 0.15;
  return (
    <svg
      aria-label="Painted water"
      className="pointer-events-none absolute inset-0 size-full"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
    >
      <defs>
        {land && (
          <clipPath id={id + "-coast"}>
            {land.map((ring, i) => (
              <polygon key={i} points={points(ring)} />
            ))}
          </clipPath>
        )}
        {(["lake", "river"] as const).map((kind) => (
          <pattern
            key={kind}
            id={id + "-" + kind}
            width={tile}
            height={tile}
            patternUnits="userSpaceOnUse"
          >
            <rect width={tile} height={tile} fill={kind === "lake" ? "#2e92cf" : "#339ce5"} />
            <image width={tile} height={tile} href={`/atlas-textures/${kind}.webp`} opacity={0.7} />
          </pattern>
        ))}
      </defs>
      <g clipPath={land ? `url(#${id}-coast)` : undefined}>
        {lakes.map((lake, i) => (
          <polygon key={i} points={points(lake.pts)} fill={`url(#${id}-lake)`} />
        ))}
        {rivers.map((river, i) => (
          <polyline
            key={i}
            points={points(river.pts)}
            fill="none"
            stroke={`url(#${id}-river)`}
            strokeWidth={river.width! * height}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
      </g>
    </svg>
  );
}
