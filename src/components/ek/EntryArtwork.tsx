import {PrivateThumbnail} from "@/components/ek/PrivateThumbnail";
import { type LoreEntry } from "@/lib/ek/api";
import { bannerPath } from "@/lib/ek/banner";

export function EntryArtwork({ entry }: { entry: LoreEntry }) {
  const banner = bannerPath(entry.properties);
  const path=entry.cover_path||banner;
  if(!path)return null;
  return <PrivateThumbnail path={path} className={entry.cover_path ? "max-h-48 w-full rounded-md bg-muted/40 object-contain" : "h-24 w-full object-contain py-2"} />;
}