import { useSignedUrl, type LoreEntry } from "@/lib/ek/api";
import { bannerPath } from "@/lib/ek/banner";

export function EntryArtwork({ entry }: { entry: LoreEntry }) {
  const banner = bannerPath(entry.properties);
  const { data: url } = useSignedUrl(entry.cover_path || banner);
  if (!url) return null;
  return <img src={url} alt="" loading="lazy" className={entry.cover_path ? "max-h-48 w-full rounded-md bg-muted/40 object-contain" : "h-24 w-full object-contain py-2"} />;
}