export function Brand({ small, night }: { small?: boolean; night?: boolean }) {
  return <span className="inline-flex shrink-0 items-center" aria-label="Calibre">
    {small ? <img src="/calibre-mark.svg" width={36} height={36} alt="" className="shrink-0" /> : night ?
      <img src="/calibre-title-white.png" alt="" className="h-9 w-auto max-w-[150px] object-contain" /> :
      <><img src="/calibre-title-black.png" alt="" className="h-9 w-auto max-w-[150px] object-contain dark:hidden" /><img src="/calibre-title-white.png" alt="" className="hidden h-9 w-auto max-w-[150px] object-contain dark:block" /></>}
  </span>;
}
