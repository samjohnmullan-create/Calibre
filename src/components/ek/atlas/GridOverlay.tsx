import type { Pt, Rect } from "@/lib/ek/geometry";
import { cellLabel, colLabel, type MapGrid } from "@/lib/ek/map-grid";
import { useViewport } from "./MapViewport";

const INK = { fill: "white", stroke: "rgba(0,0,0,.75)", style: { paintOrder: "stroke" as const } };

/**
 * Lettered/numbered reference grid drawn inside the map's own coordinate space, so it stays glued to the
 * artwork at any zoom. Up close every square carries its reference; zoomed out, letters run along the top
 * edge and numbers down the left.
 */
export function GridOverlay({ grid, visible }: { grid: MapGrid; visible: Rect | null }) {
  const { k, W, H } = useViewport();
  const s = 1 / k; const cw = W / grid.cols, ch = H / grid.rows;
  const cellPx = Math.min(cw, ch) * k;
  let d = "";
  for (let i = 0; i <= grid.cols; i++) d += `M${i * cw} 0V${H}`;
  for (let j = 0; j <= grid.rows; j++) d += `M0 ${j * ch}H${W}`;
  const v = visible ?? { x0: 0, y0: 0, x1: 1, y1: 1 };
  const c0 = Math.max(0, Math.floor(v.x0 * grid.cols)), c1 = Math.min(grid.cols - 1, Math.floor(v.x1 * grid.cols));
  const r0 = Math.max(0, Math.floor(v.y0 * grid.rows)), r1 = Math.min(grid.rows - 1, Math.floor(v.y1 * grid.rows));
  const cols = Array.from({ length: Math.max(0, c1 - c0 + 1) }, (_, i) => c0 + i), rows = Array.from({ length: Math.max(0, r1 - r0 + 1) }, (_, i) => r0 + i);
  const edge = Math.max(8, Math.min(12, cellPx * 0.42)) * s;
  return (
    <g pointerEvents="none" data-grid aria-label={`Reference grid, columns A to ${colLabel(grid.cols - 1)}, rows 1 to ${grid.rows}`}>
      <path d={d} fill="none" stroke="rgba(0,0,0,.4)" strokeWidth={3} vectorEffect="non-scaling-stroke" />
      <path d={d} fill="none" stroke="rgba(255,255,255,.75)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
      {cellPx >= 40
        ? rows.flatMap((row) => cols.map((col) => <text key={`${col}-${row}`} x={col * cw + 4 * s} y={row * ch + 13 * s} fontSize={11 * s} fontWeight={700} strokeWidth={3 * s} {...INK}>{cellLabel({ col, row })}</text>))
        : <>
          {cols.map((col) => <text key={`c${col}`} x={(col + 0.5) * cw} y={edge * 1.15} textAnchor="middle" fontSize={edge} fontWeight={700} strokeWidth={3 * s} {...INK}>{colLabel(col)}</text>)}
          {rows.map((row) => <text key={`r${row}`} x={3 * s} y={(row + 0.5) * ch + edge * 0.36} fontSize={edge} fontWeight={700} strokeWidth={3 * s} {...INK}>{row + 1}</text>)}
        </>}
    </g>
  );
}

/** The wider map's squares laid across this zoomed-in map, so both references can be read at once. */
export function ParentGridOverlay({ lines, labels, parentName }: { lines: [Pt, Pt][]; labels: { at: Pt; ref: string }[]; parentName: string }) {
  const { k, W, H } = useViewport(); const s = 1 / k;
  if (!lines.length && !labels.length) return null;
  const d = lines.map(([a, b]) => `M${a[0] * W} ${a[1] * H}L${b[0] * W} ${b[1] * H}`).join("");
  return (
    <g pointerEvents="none" data-parent-grid aria-label={`Squares of ${parentName}`}>
      <path d={d} fill="none" stroke="rgba(0,0,0,.45)" strokeWidth={4} vectorEffect="non-scaling-stroke" />
      <path d={d} fill="none" className="stroke-primary" strokeWidth={2} strokeDasharray="10 7" vectorEffect="non-scaling-stroke" />
      {labels.map((l) => <text key={l.ref} x={l.at[0] * W} y={l.at[1] * H} textAnchor="middle" dominantBaseline="middle" fontSize={22 * s} fontWeight={700} className="fill-primary font-display" opacity={0.75} stroke="rgba(0,0,0,.6)" strokeWidth={4 * s} style={{ paintOrder: "stroke" }}>{l.ref}</text>)}
    </g>
  );
}
