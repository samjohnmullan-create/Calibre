import {generateNaturalCoastlines} from "./natural-coastlines";
import type {ProceduralCoastlineSettings} from "./procedural-coastlines";
self.onmessage=(event:MessageEvent<ProceduralCoastlineSettings>)=>{
 try{self.postMessage({ok:true,result:generateNaturalCoastlines(event.data)});}
 catch(e){self.postMessage({ok:false,error:e instanceof Error?e.message:"Natural geography could not be generated."});}
};
