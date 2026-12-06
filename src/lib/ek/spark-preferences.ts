import {isArtStyle,isArtFormat,ART_COMPOSITIONS,type ArtStyle,type ArtFormat,type ArtComposition} from "./artwork-controls";
import {getCloudArtworkModel,TENCENT_RESOLUTIONS,TENCENT_ASPECT_RATIOS,type TencentResolution,type TencentAspectRatio} from "./ai/cloud-artwork-models";
export type SparkPreferences={model:string;resolution:TencentResolution;ratio:TencentAspectRatio|"";photo:boolean;artStyle?:ArtStyle;artFormat?:ArtFormat;artComposition?:ArtComposition};
export const DEFAULT_SPARK_PREFERENCES:SparkPreferences={model:"",resolution:"1K",ratio:"",photo:false};
export function parseSparkPreferences(raw:string|null):SparkPreferences{
 try{
 const p=JSON.parse(raw??"null");
 if(!p||typeof p!=="object")return {...DEFAULT_SPARK_PREFERENCES};
 return {model:typeof p.model==="string"&&getCloudArtworkModel(p.model)?p.model:"",resolution:TENCENT_RESOLUTIONS.find(r=>r===p.resolution)??"1K",ratio:TENCENT_ASPECT_RATIOS.find(r=>r===p.ratio)??"",photo:p.photo===true,...(isArtStyle(p.artStyle)?{artStyle:p.artStyle}:{}),...(isArtFormat(p.artFormat)?{artFormat:p.artFormat}:{}),...(ART_COMPOSITIONS.some(c=>c===p.artComposition)?{artComposition:p.artComposition as ArtComposition}:{})};
 }catch{return {...DEFAULT_SPARK_PREFERENCES};}
}
export function sparkPreferenceKey(projectId:string,kind:string){return "calibre:spark-preferences:v1:"+projectId+":"+kind;}
export function readSparkPreferences(key:string){try{return parseSparkPreferences(localStorage.getItem(key));}catch{return {...DEFAULT_SPARK_PREFERENCES};}}
export function writeSparkPreferences(key:string,value:SparkPreferences){try{localStorage.setItem(key,JSON.stringify(value));}catch{/* Storage unavailable: current controls still work. */}}
