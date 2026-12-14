import {z} from "zod";
import {temperatureC} from "./climate";

/** Artwork-only preferences. Never use these in climate, terrain generation,
 * map acceptance, lore or any geographic data model. */
export const atlasEnvironmentStyleSchema=z.object({
 biomeContrast:z.enum(["subtle","balanced","strong"]),
 coastalWater:z.enum(["off","normal","vivid"]),
 paletteRichness:z.enum(["low","medium","high"]),
 aridTerrain:z.enum(["neutral","mixed","red"]),
 tropicalRichness:z.enum(["low","medium","lush"]),
 // Optional for artwork generated before coastal materials were introduced.
 coastalMaterials:z.enum(["off","natural","visible"]).optional(),
});
export type AtlasEnvironmentStyle=z.infer<typeof atlasEnvironmentStyleSchema>;
export const DEFAULT_ATLAS_ENVIRONMENT:AtlasEnvironmentStyle={
 biomeContrast:"strong",coastalWater:"vivid",paletteRichness:"high",aridTerrain:"mixed",tropicalRichness:"lush",coastalMaterials:"visible",
};
export type ArtRGB=[number,number,number];
const clamp=(v:number)=>Math.max(0,Math.min(1,v));
const mix=(a:ArtRGB,b:ArtRGB,t:number):ArtRGB=>a.map((v,i)=>v+(b[i]-v)*clamp(t)) as ArtRGB;
const smooth=(v:number)=>{v=clamp(v);return v*v*(3-2*v);};
const MATERIALS:Record<string,[ArtRGB,ArtRGB]>={
 ice:[[218,231,233],[249,250,247]],
 tundra:[[115,132,113],[190,179,151]],
 alpine:[[119,113,108],[193,184,166]],
 taiga:[[40,76,48],[99,131,77]],
 steppe:[[144,125,77],[194,181,118]],
 "temperate-forest":[[44,101,46],[126,156,69]],
 "temperate-rainforest":[[23,91,61],[77,151,82]],
 grassland:[[123,147,58],[194,193,100]],
 mediterranean:[[138,121,65],[191,163,104]],
 savanna:[[153,130,55],[220,189,91]],
 "tropical-forest":[[19,103,42],[93,184,63]],
 desert:[[187,145,85],[237,203,139]],
};
/** Mineral colours are artistic regional variation, not simulated mineral
 * deposits. Only an existing dry desert biome may receive red sand. */
export function environmentalLandColor(id:string,base:ArtRGB,variation:number,rain:number,settings:AtlasEnvironmentStyle):ArtRGB{
 const pair=MATERIALS[id];if(!pair)return base;
 const region=clamp(variation*.5+.5),richness={low:.2,medium:.55,high:1}[settings.paletteRichness];
 const contrast={subtle:.30,balanced:.65,strong:1}[settings.biomeContrast];
 let material=mix(pair[0],pair[1],.5+(region-.5)*richness);
 if(id==="desert"){
  const neutral=mix([190,146,89],[239,210,157],region);
  const red=mix([150,67,40],[223,143,77],region);
  const redShare=settings.aridTerrain==="neutral"?0:settings.aridTerrain==="red"?.90:smooth((region-.40)/.30)*.94;
  material=mix(neutral,red,redShare);
 }else if(id==="tropical-forest"){
  const lush={low:.25,medium:.65,lush:1}[settings.tropicalRichness];
  material=mix(material,[21,151,61],lush*(.20+.25*clamp((rain-1300)/2200)));
 }
 return mix(base,material,contrast);
}
/** Exact-raster distance to permanent land. Longitude wraps; lakes do not
 * create ocean shelves. Used solely for visual colour at small islands. */
export function visualCoastDistances(mainland:Uint8Array,width:number,height:number,source:0|1=1){
 const dist=new Int32Array(mainland.length).fill(-1),queue=new Int32Array(mainland.length);let tail=0;
 for(let i=0;i<mainland.length;i++)if(mainland[i]===source){dist[i]=0;queue[tail++]=i;}
 for(let k=0;k<tail;k++){
  const i=queue[k],x=i%width,y=Math.floor(i/width);
  for(const j of [y*width+(x+width-1)%width,y*width+(x+1)%width,y>0?i-width:-1,y<height-1?i+width:-1])if(j>=0&&dist[j]<0){dist[j]=dist[i]+1;queue[tail++]=j;}
 }
 return dist;
}
export function visualDepthAt(distanceKm:number){
 const km=Math.max(0,distanceKm);
 return km<=150?20+180*km/150:km<=800?200+3300*(km-150)/650:3500+1000*Math.min(1,(km-800)/1000);
}
/** A palette based on modelled depth and latitude, not measured sea
 * temperature, reef presence or substrate. Never add new geography. */
export function environmentalWaterColor(depth:number,latitude:number,variation:number,settings:AtlasEnvironmentStyle):ArtRGB{
 if(settings.coastalWater==="off")return [31,83,122];
 const warm=smooth((temperatureC(latitude,0)-8)/18);
 const vivid=settings.coastalWater==="vivid";
 const shallow=mix(vivid?[82,158,170]:[70,137,157],vivid?[86,210,198]:[69,169,177],warm);
 const shelf=mix([46,115,150],[26,145,164],warm);
 const mid:ArtRGB=[31,91,139],deep:ArtRGB=[15,40,79];
 // Smooth the shelf-to-slope transition. Local texture varies tone, not
 // coast ownership or water depth. Blue/cyan remains recognisable as water.
 const d=Math.max(0,depth);
 const rgb=d<200?mix(shallow,shelf,smooth(d/200)):d<1200?mix(shelf,mid,smooth((d-200)/1000)):mix(mid,deep,smooth((d-1200)/3300));
 return mix(rgb,[105,198,202],vivid&&d<200?Math.max(0,variation)*.09*(1-d/200):0);
}
export function atlasEnvironmentPrompt(s:AtlasEnvironmentStyle){
 return [
  "Keep each biome's core in place. Feather internal edges with irregular, intermingled vegetation and terrain colours; never paint straight polygon edges, rectangular cutoffs or abrupt colour bands.",
  "Biome contrast: "+s.biomeContrast+"; material variation: "+s.paletteRichness+".",
  "Tropical forests: "+({low:"restrained greens",medium:"rich varied green canopy",lush:"lush emerald and varied dense green canopy"}[s.tropicalRichness])+"; fertile plains green, dry savannas golden, scrub muted olive, alpine rock grey and cold tundra/frost pale.",
  "Existing deserts only: "+({neutral:"pale sand and ochre",mixed:"regionally varied pale, ochre and iron-red sand",red:"predominantly rust-red sand and ochre"}[s.aridTerrain])+". Do not create deserts elsewhere.",
  s.coastalWater==="off"?"Keep ocean colour restrained and uniform.":s.coastalWater==="vivid"?"Vivid pale turquoise in existing shallow warm shelves, cooler blue-green shallows in cold areas, rich blue shelf slopes and dark deep ocean. Preserve shoreline, islands and lakes. No invented reefs.":"Subtle shallow-to-deep ocean colour gradients following the reference.",
  (s.coastalMaterials??"visible")==="off"?"No added beach accents.":(s.coastalMaterials??"visible")==="visible"?"Clearly visible narrow cream-white tropical and golden/red arid beaches ON LAND, distinct from turquoise water. Follow the reference: broken sandy stretches on low gentle shores, grey rocky headlands, cold icy shores, muted wet river mouths. No continuous halo or new land.":"Subtle narrow sandy stretches on suitable low shores, rocky steep shores and muted river mouths, inside the reference coastline.",
  "Retain distinctive authored fantasy and custom biome colours in their cores; blend their margins naturally into neighbouring biomes.",
 ].join(" ");
}
