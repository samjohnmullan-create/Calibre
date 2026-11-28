import lockupOnDark from "@/assets/brand/horizontal_compact_white.svg.asset.json";
import lockupOnLight from "@/assets/brand/horizontal_compact_black.svg.asset.json";
import iconOnDark from "@/assets/brand/symbol_small_white.svg.asset.json";
import iconOnLight from "@/assets/brand/symbol_small_black.svg.asset.json";

/** Forge & Ink lockup. `night` forces the on-dark artwork (landing page); otherwise follows the theme mode. */
export function Brand({ small, night }: { small?: boolean; night?: boolean }) {
  const [dark, light] = small ? [iconOnDark, iconOnLight] : [lockupOnDark, lockupOnLight];
  const [w, h] = small ? [36, 36] : [117.34, 36];
  const cls = small ? "h-9 w-9 object-contain" : "h-9 w-auto object-contain";
  return (
    <span className="inline-flex shrink-0 items-center" aria-label="Forge & Ink">
      {night ? <img src={dark.url} alt="" width={w} height={h} className={cls} /> : <>
        <img src={light.url} alt="" width={w} height={h} className={`${cls} dark:hidden`} />
        <img src={dark.url} alt="" width={w} height={h} className={`${cls} hidden dark:block`} />
      </>}
    </span>
  );
}
