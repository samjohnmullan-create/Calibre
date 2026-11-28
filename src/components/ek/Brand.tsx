export function Brand({ small, night }: { small?: boolean; night?: boolean }) {
  return <span className={`inline-flex shrink-0 items-center gap-2 ${night ? "text-starlight" : "text-foreground"}`} aria-label="Calibre">
    <img src="/calibre-mark.svg" width={36} height={36} alt="" className="shrink-0" />
    {!small && <span className="calibre-wordmark font-display text-2xl font-semibold uppercase">Calibre</span>}
  </span>;
}
