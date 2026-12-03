import { queryOptions, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { readAllPages } from "./pagination";
export const castQuery=(projectId:string)=>queryOptions({queryKey:["storyCast",projectId],queryFn:()=>readAllPages(async(offset,size)=>{const {data,error}=await supabase.from("chapter_cast").select("*").eq("project_id",projectId).order("sort_order").order("id").range(offset,offset+size-1);if(error) throw error;return data??[];})});
export const beatsQuery=(chapterId:string)=>queryOptions({queryKey:["storyBeats",chapterId],queryFn:()=>readAllPages(async(offset,size)=>{const {data,error}=await supabase.from("chapter_beats").select("*").eq("chapter_id",chapterId).order("sort_order").order("id").range(offset,offset+size-1);if(error) throw error;return data??[];})});
export const ideasQuery=(bookId:string)=>queryOptions({queryKey:["storyIdeas",bookId],queryFn:()=>readAllPages(async(offset,size)=>{const {data,error}=await supabase.from("story_ideas").select("*").eq("manuscript_id",bookId).neq("sort_order",-2147483648).neq("sort_order",-2147483647).order("sort_order").order("id").range(offset,offset+size-1);if(error) throw error;return data??[];})});
export const useStoryCast=(projectId:string)=>useQuery(castQuery(projectId));
