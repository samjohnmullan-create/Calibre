import {TENCENT_RESOLUTIONS,type TencentResolution} from "@/lib/ek/ai/cloud-artwork-models";
import {SparkSelect} from "./SparkGenerationControls";
const labels:Record<TencentResolution,string>={"1K":"1K · Standard","1.5K":"1.5K · Enhanced","2K":"2K · High","4K":"4K · Ultra"};
export function TencentResolutionPicker({value,onChange,disabled=false}:{value:TencentResolution;onChange:(value:TencentResolution)=>void;disabled?:boolean}){
 return <SparkSelect label="Tencent output resolution" value={value} onChange={v=>{if(TENCENT_RESOLUTIONS.some(r=>r===v))onChange(v as TencentResolution);}} disabled={disabled} hint="Native provider resolution. Larger images can cost more and take longer.">{TENCENT_RESOLUTIONS.map(r=><option key={r} value={r}>{labels[r]}</option>)}</SparkSelect>;
}
