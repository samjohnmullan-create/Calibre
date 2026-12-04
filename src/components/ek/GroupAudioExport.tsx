import {useEffect,useRef,useState} from "react";
import {useServerFn} from "@tanstack/react-start";
import {useQueryClient} from "@tanstack/react-query";
import {Button} from "@/components/ui/button";
import {SparkButton} from "./SparkButton";
import {SceneAudioExport} from "./write/SceneAudioExport";
import {generateVoiceSample} from "@/lib/ek/ai/character-voice.functions";
import {supportedDeliveries,deliveryLabel,type Delivery} from "@/lib/ek/audio-director";
import {groupAudioPlan} from "@/lib/ek/group-audio";
import type {GroupTurn} from "@/lib/ek/group-conversation";
import type {LoreEntry} from "@/lib/ek/api";
export function GroupAudioExport({projectId,history,entries,year,beforeSend}:{projectId:string;history:GroupTurn[];entries:LoreEntry[];year?:number;beforeSend:()=>Promise<void>}){
 const [clips,setClips]=useState<Record<string,string>>({}),[deliveries,setDeliveries]=useState<Record<string,Delivery>>({}),[busy,setBusy]=useState(false),[error,setError]=useState(""),[index,setIndex]=useState(0);
 const cache=useRef<Record<string,string>>({}),running=useRef(false),active=useRef(true),request=useServerFn(generateVoiceSample),qc=useQueryClient();
 useEffect(()=>{active.current=true;return()=>{active.current=false;Object.values(cache.current).forEach(url=>URL.revokeObjectURL(url));cache.current={};};},[]);
 let plan:ReturnType<typeof groupAudioPlan>|null=null,invalid="";try{plan=groupAudioPlan(history,entries,projectId,year);}catch(e){invalid=(e as Error).message;}
 const parts=plan?.parts??[],part=parts[index],complete=!!parts.length&&!plan?.unavailable.length&&parts.every(p=>clips[p.id]);
 async function generate(){if(!part||running.current||cache.current[part.id])return;running.current=true;setBusy(true);setError("");try{
 await beforeSend();const r=await request({data:{projectId,entryId:part.entryId,text:part.text,delivery:deliveries[part.id]??"saved"}});
 if(!active.current)return;if(!r.ok)throw new Error(r.error);
 const url=URL.createObjectURL(new Blob([Uint8Array.from(atob(r.audio),c=>c.charCodeAt(0))],{type:r.mime}));cache.current={...cache.current,[part.id]:url};setClips(cache.current);
 }catch(e){if(active.current)setError(e instanceof Error?e.message:"Speech generation failed.");}finally{running.current=false;if(active.current)setBusy(false);void qc.invalidateQueries({queryKey:["coins","wallet"]});void qc.invalidateQueries({queryKey:["wallet"]});}}
 return <details className="rounded border p-3"><summary className="cursor-pointer font-medium text-sm">Group dialogue recording</summary><div className="mt-2 space-y-2"><p className="text-xs text-muted-foreground">Record the current transcript using each character's saved voice. Author directions are omitted. Each new clip is a separate paid request; no automatic generation. Individual reply auditions above are separate from this recording workspace.</p>{invalid&&<p role="alert" className="text-xs text-destructive">{invalid}</p>}{plan?.unavailable.map((e,i)=><p key={i} className="text-xs text-destructive">{e}</p>)}{parts.length>0&&<><p className="text-xs">{parts.filter(p=>clips[p.id]).length} / {parts.length} clips recorded</p><label className="block text-xs">Dialogue clip<select className="min-h-11 w-full rounded border bg-background p-2" value={index} disabled={busy} onChange={e=>setIndex(Number(e.target.value))}>{parts.map((p,i)=><option key={p.id} value={i}>{i+1}. {p.name}{clips[p.id]?" · Recorded":""}</option>)}</select></label>{part&&<><p className="text-sm whitespace-pre-wrap break-words">{part.text}</p>{supportedDeliveries(part.profile).length>1&&<label className="block text-xs">Delivery<select className="min-h-10 w-full rounded border bg-background p-2" value={deliveries[part.id]??"saved"} disabled={busy||!!clips[part.id]} onChange={e=>setDeliveries(old=>({...old,[part.id]:e.target.value as Delivery}))}>{supportedDeliveries(part.profile).map(d=><option key={d} value={d}>{deliveryLabel(d)}</option>)}</select></label>}{clips[part.id]?<audio controls className="w-full" src={clips[part.id]}/>:<SparkButton type="button" actions={["write"]} disabled={busy} onClick={()=>void generate()}>{busy?"Generating…":"Record selected clip"}</SparkButton>}<Button type="button" variant="outline" size="sm" disabled={busy||parts.every(p=>!!clips[p.id])} onClick={()=>setIndex(parts.findIndex(p=>!clips[p.id]))}>Next unrecorded clip</Button></>}</>}{complete&&<SceneAudioExport projectId={projectId} label="Group dialogue" clips={parts.map(p=>({id:p.id,url:clips[p.id]!}))}/>}<p className="text-xs text-muted-foreground">Changing the transcript or saved voices resets this temporary recording session. Save exported audio before continuing the conversation.</p>{error&&<p role="alert" className="text-xs text-destructive">{error}</p>}</div></details>;
}
