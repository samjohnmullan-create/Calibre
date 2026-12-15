import type { useBorderSketch } from "./useBorderSketch";
import type { Pt } from "@/lib/ek/geometry";

export function BorderSketch({
  sketch,
  width,
  height,
}: {
  sketch: ReturnType<typeof useBorderSketch>;
  width: number;
  height: number;
}) {
  const { dots, preview, snap } = sketch;
  const line = [...dots, ...preview];
  const points = line.map(([x, y]) => x * width + "," + y * height).join(" ");
  // Zero-length segments with round caps remain finger-visible at all zoom levels.
  function dot(p: Pt, colour: string, size: number, key: string) {
    return (
      <line
        key={key}
        x1={p[0] * width}
        x2={p[0] * width}
        y1={p[1] * height}
        y2={p[1] * height}
        stroke={colour}
        strokeLinecap="round"
        strokeWidth={size}
        vectorEffect="non-scaling-stroke"
      />
    );
  }
  return (
    <g pointerEvents="none" aria-hidden="true">
      {line.length > 1 && (
        <>
          <polyline
            points={points}
            fill="none"
            stroke="#102a39"
            strokeWidth="5"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
          <polyline
            points={points}
            fill="none"
            stroke="#ffcf55"
            strokeWidth="3"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </>
      )}
      {line.length > 0 && dot(line[0], "#102a39", 15, "origin")}
      {line.length > 0 && dot(line[0], "#ffeea9", 11, "start")}
      {dots.slice(1).map((p, i) => (
        <g key={i}>
          {dot(p, "#102a39", 12, "outer")}
          {dot(p, "#ffca4d", 8, "inner")}
        </g>
      ))}
      {snap && (
        <>
          {dot(snap, "#102a39", 20, "edge")}
          {dot(snap, "#91ffe5", 15, "target")}
          {dot(snap, "#136559", 5, "center")}
        </>
      )}
    </g>
  );
}
