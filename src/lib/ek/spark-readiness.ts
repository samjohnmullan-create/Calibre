import {ALL_COIN_ACTIONS,TASK_MODELS} from "./spark-modes";
import {cloudArtworkModels} from "./ai/cloud-artwork-models";
import {ATLAS_FINAL_GPT,ATLAS_FINAL_SEEDREAM_45,ATLAS_FINAL_SEEDREAM_55} from "./atlas-final-artwork";
import {ATLAS_MAP_TEST_MODELS} from "./ai/atlas-map-benchmark";
import {VOICE_MODELS} from "./character-voice";
import {MUSIC_MODEL,MUSIC_PRO_MODEL} from "./music-forge";
export type SparkDependencyCheck={id:string;label:string;state:"pass"|"warning"|"unknown";detail:string};
const check=(id:string,label:string,ok:boolean,good:string,bad:string):SparkDependencyCheck=>({id,label,state:ok?"pass":"warning",detail:ok?good:bad});
export const SPARK_QUEUE_TABLES=["calibre_spark_review_jobs","calibre_spark_tencent_jobs","calibre_spark_atlas_jobs","calibre_spark_audio_jobs","spark_image_jobs"] as const;
export const SPARK_RESULT_BUCKETS=["calibre-spark-atlas","calibre-spark-tencent","spark-audio-results","spark-job-results"] as const;
export function sparkConfigChecks(env:Readonly<Record<string,string|undefined>>):SparkDependencyCheck[]{
 const key=(name:string)=>!!env[name]?.trim(),flag=(name:string)=>env[name]==="1";
 const config=(id:string,label:string,ok:boolean,detail:string)=>check(id,label,ok,"Configured; live generation not tested.",detail);
 return [
 config("router","OpenRouter",key("OPENROUTER_API_KEY"),"Missing server API key."),
 config("runpod","Runpod",key("RUNPOD_API_KEY"),"Missing server API key."),
 config("sound","ElevenLabs sound effects",key("ELEVENLABS_API_KEY"),"Sound effects and ambience generation require an ElevenLabs API key. Voice models served by OpenRouter are separate."),
 config("service","Server coin accounting",key("SUPABASE_URL")&&key("SUPABASE_SERVICE_ROLE_KEY"),"Server database credentials are missing."),
 config("reviews","Lore review background queue",flag("CALIBRE_DURABLE_LORE_REVIEWS"),"Durable lore reviews disabled."),
 config("characters","Character drafts",flag("CALIBRE_DURABLE_CHARACTER_DRAFTS"),"Durable character drafts disabled."),
 config("tencent","Tencent background artwork",flag("CALIBRE_DURABLE_TENCENT"),"Durable Tencent queue disabled."),
 config("atlas","Atlas artwork",flag("CALIBRE_DURABLE_ATLAS"),"Durable Atlas queue disabled."),
 config("world","Full world generation",flag("CALIBRE_DURABLE_ATLAS")&&flag("CALIBRE_DURABLE_ATLAS_FULL_WORLD"),"Requires both Atlas background flags."),
 config("audio","Background audio",flag("CALIBRE_DURABLE_AUDIO")&&key("OPENROUTER_API_KEY"),"Requires audio queue and OpenRouter."),
 config("scenes","Scene narration",flag("CALIBRE_DURABLE_AUDIO")&&flag("CALIBRE_DURABLE_SCENES"),"Requires audio and scene background flags."),
 config("chapters","Chapter narration",flag("CALIBRE_DURABLE_AUDIO")&&flag("CALIBRE_DURABLE_SCENES")&&flag("CALIBRE_CHAPTER_AUDIO"),"Requires audio, scene and chapter flags."),
 config("lore-audio","Lore audio & music",flag("CALIBRE_DURABLE_AUDIO")&&flag("CALIBRE_DURABLE_LORE_AUDIO"),"Requires audio and lore-audio flags."),
 config("music-pro","Full Lyria songs",flag("CALIBRE_DURABLE_AUDIO")&&flag("CALIBRE_DURABLE_LORE_AUDIO")&&flag("CALIBRE_LYRIA_PRO")&&key("OPENROUTER_API_KEY"),"Requires background lore audio, Lyria Pro flag and OpenRouter."),
 config("library","World audio library",env.WORLD_AUDIO_ENABLED==="true","World audio library disabled."),
 config("mcp","Paid MCP tools",env.CALIBRE_MCP_PAID_GENERATION==="true","Paid generation through MCP is not enabled.")
 ];
}
export function sparkPriceCheck(prices:readonly {action:string;coins:number}[]|null):SparkDependencyCheck{
 if(prices===null)return {id:"prices",label:"Spark prices",state:"unknown",detail:"Price table could not be read."};
 const missing=ALL_COIN_ACTIONS.filter(a=>!prices.some(p=>p.action===a&&Number.isInteger(p.coins)&&p.coins>=0));
 return check("prices","Spark prices",!missing.length,"All "+ALL_COIN_ACTIONS.length+" priced actions have valid coin entries.","Missing or invalid: "+missing.join(", "));
}
type Model={id:string;input:string[];output:string[];dedicatedImage:boolean};
type Catalogue={connected:boolean;models:readonly Model[];error:string;imageError:string};
export function sparkCatalogueChecks(catalogue:Catalogue|undefined,defaultImage="openai/gpt-image-2.6-flare"):SparkDependencyCheck[]{
 const modelGroups=[
 {id:"text-models",label:"Text, writing & lore",ids:[...new Set(Object.values(TASK_MODELS).flatMap(m=>Object.values(m)))],output:"text",images:false},
 {id:"image-models",label:"Artwork & Atlas",ids:[...new Set([defaultImage,...cloudArtworkModels.map(m=>m.id),...ATLAS_MAP_TEST_MODELS.map(m=>m.id),ATLAS_FINAL_GPT,ATLAS_FINAL_SEEDREAM_45,ATLAS_FINAL_SEEDREAM_55,"sourceful/riverflow-v2.6-pro","openai/gpt-image-2.5-sunburst"])],output:"image",images:true},
 {id:"voice-models",label:"Built-in narration voices",ids:Object.keys(VOICE_MODELS),output:"speech",images:false},
 {id:"music-models",label:"Lyria clip & full songs",ids:[MUSIC_MODEL,MUSIC_PRO_MODEL],output:"audio",images:false}
 ];
 return modelGroups.map(g=>{
  if(!catalogue?.connected||(g.images?catalogue.imageError:catalogue.error))return {id:g.id,label:g.label,state:"unknown",detail:"Provider catalogue unavailable; do not infer a missing model or working generation."};
  const unavailable=g.ids.filter(id=>!catalogue.models.some(m=>m.id===id&&(g.images?m.dedicatedImage:m.output.includes(g.output)||(g.output==="speech"&&m.output.includes("audio")))));
  return check(g.id,g.label,!unavailable.length,g.ids.length+" configured model IDs listed. No paid request made.","Not confirmed in this catalogue: "+unavailable.join(", ")+". Check the provider before generating; absence is not proof of retirement.");
 });
}
