import {layeredRaster} from "./atlas-layered-render";
import type {WorldPlan} from "./world-plan";
import type {AtlasEnvironmentStyle} from "./atlas-environment-style";
self.onmessage=(event:MessageEvent<{plan:WorldPlan;styleRef:string;texture?:Uint8ClampedArray;environment?:AtlasEnvironmentStyle}>)=>{
 try{const {plan,styleRef,texture,environment}=event.data,result=layeredRaster(plan,styleRef,1024,texture,environment);self.postMessage({ok:true,result});}
 catch(e){self.postMessage({ok:false,error:e instanceof Error?e.message:"Layered terrain render failed."});}
};
