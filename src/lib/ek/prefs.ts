import { useEffect, useRef } from "react";
import { useQuery, useMutation, useQueryClient, useIsMutating } from "@tanstack/react-query";
import { toast } from "sonner";
import { getRouteApi } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { applyPrefs, DEFAULT_PREFS, parsePrefs, type Prefs } from "./theme";
import type { SparkMode } from "./spark-modes";
import { DEFAULT_MAP_VIEW, type MapViewPrefs } from "./map-view";

const prefsKey = (userId: string) => ["ek-prefs", userId] as const;
const savePrefsKey = (userId:string)=>["ek-prefs-save",userId] as const;

async function loadPrefs(userId: string): Promise<Prefs & { stored: boolean }> {
  const { data, error } = await supabase.from("profiles").select("theme").eq("id", userId).maybeSingle();
  if (error) throw error;
  const p = parsePrefs(data?.theme);
  applyPrefs(p);
  return { ...p, stored: true };
}

export function usePrefs() {
  const { user } = getRouteApi("/_authenticated").useRouteContext();
  return useQuery({ queryKey: prefsKey(user.id), queryFn: () => loadPrefs(user.id), staleTime: 5 * 60_000 });
}

export function useSavePrefs() {
  const qc = useQueryClient();
  const { user } = getRouteApi("/_authenticated").useRouteContext();
  return useMutation({
    mutationKey:savePrefsKey(user.id),scope:{id:"ek-prefs-save:"+user.id},
    onError:async()=>{toast.error("Settings could not be saved. Checking your saved preferences.");await qc.invalidateQueries({queryKey:prefsKey(user.id),exact:true});},
    mutationFn: async (p: Prefs) => {
      applyPrefs(p);
      qc.setQueryData(prefsKey(user.id), { ...p, stored: true });
      const { error } = await supabase.from("profiles").upsert({ id: user.id, theme: JSON.stringify(p) });
      if (error) throw error;
      return p;
    },
  });
}

/** Map viewing options for this person, with a setter that saves them to their profile. */
export function useMapView(): [MapViewPrefs, (patch: Partial<MapViewPrefs>) => void] {
  const { data: prefs } = usePrefs();
  const save = useSavePrefs();
  const view = prefs?.mapView ?? DEFAULT_MAP_VIEW;
  return [view, (patch) => save.mutate({ ...(prefs ?? DEFAULT_PREFS), mapView: { ...view, ...patch } })];
}

/** This person's Spark mode (Lite unless they chose Thinking), saved with their profile so the server charges the same. */
export function useSparkMode(): [SparkMode,(mode:SparkMode)=>void,{ready:boolean;saving:boolean;error:boolean;retry:()=>void}] {
  const {user}=getRouteApi("/_authenticated").useRouteContext();
  const query=usePrefs(),prefs=query.data,save=useSavePrefs();
  const saving=useIsMutating({mutationKey:savePrefsKey(user.id),exact:true})>0;
  const ready=!!prefs&&!query.isError&&!saving;
  return [prefs?.sparkMode??"lite",sparkMode=>{if(ready&&prefs)save.mutate({...prefs,sparkMode});},{ready,saving,error:query.isError,retry:()=>void query.refetch()}];
}

/** Which lore detail boxes this person keeps open or folded, remembered across entries and devices. */
export function usePackBoxes(): [Record<string, boolean>, (id: string, open: boolean) => void] {
  const { data: prefs } = usePrefs();
  const save = useSavePrefs();
  const waiting = useRef<Record<string, boolean>>({});
  const boxes = prefs?.packsOpen ?? {};
  // A box folded before the saved preferences arrive is kept here, then saved with them rather than over them.
  useEffect(() => {
    if (!prefs || !Object.keys(waiting.current).length) return;
    const packsOpen = { ...(prefs.packsOpen ?? {}), ...waiting.current };
    waiting.current = {};
    save.mutate({ ...prefs, packsOpen });
  }, [prefs, save]);
  return [boxes, (id, open) => {
    if (prefs) save.mutate({ ...prefs, packsOpen: { ...boxes, [id]: open } });
    else waiting.current = { ...waiting.current, [id]: open };
  }];
}
