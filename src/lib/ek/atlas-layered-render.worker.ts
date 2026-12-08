import {layeredRaster} from "./atlas-layered-render";
import type {WorldPlan} from "./world-plan";
self.onmessage=(event:MessageEvent<{plan:WorldPlan;styleRef:string;texture?:Uint8ClampedArray}>)=>{
 try{const {plan,styleRef,texture}=event.data,result=layeredRaster(plan,styleRef,1024,texture);self.postMessage({ok:true,result});}
 catch(e){self.postMessage({ok:false,error:e instanceof Error?e.message:"Layered terrain render failed."});}
};
