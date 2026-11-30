import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { readAllPages } from "./pagination";
import type { Database } from "@/integrations/supabase/types";

export type GalleryImage = Database["public"]["Tables"]["lore_gallery_images"]["Row"];
export const galleryKey = (entryId: string) => ["lore-gallery", entryId] as const;
export function useLoreGallery(projectId: string, entryId: string, enabled = true) {
  return useQuery({ queryKey: galleryKey(entryId), enabled, staleTime: 60000, refetchOnWindowFocus: false, queryFn: () => readAllPages(async (offset, size) => {
    const { data, error } = await supabase.from("lore_gallery_images").select("*").eq("project_id", projectId).eq("lore_entry_id", entryId).order("created_at", { ascending: false }).order("id").range(offset, offset + size - 1);
    if (error) throw new Error(error.message);
    return data ?? [];
  }) });
}