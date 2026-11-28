/** Independent Calibre identity; inherits the current theme. */
export function Brand({ small, night }: { small?: boolean; night?: boolean }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-2 ${night ? "text-white" : "text-foreground"}`} aria-label="Calibre">
      <svg viewBox="0 0 36 36" width="36" height="36" fill="none" aria-hidden="true">
        <path d="M18 2 32 10v16L18 34 4 26V10Z" stroke="currentColor" strokeWidth="1.5"/>
        <path d="M25 11a10 10 0 1 0 0 14M18 6v4m0 16v4" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
      </svg>
      {!small && <span className="font-display text-2xl font-semibold tracking-[0.14em] uppercase">Calibre</span>}
    </span>
  );
}
