import {useQuery} from "@tanstack/react-query";
import {supabase} from "@/integrations/supabase/client";
import {loadProjectChronology} from "./project-chronology";
export function useProjectChronology(projectId:string){
 return useQuery({queryKey:["chronology",projectId,"context"],queryFn:()=>loadProjectChronology(supabase,projectId)});
}
