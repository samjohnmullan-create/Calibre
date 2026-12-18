import type {RenderZone} from "./atlas-render-blueprint";

/** Presets are editable render instructions, not stamps or painted colours.
 * Each uses the same registered polygons, density, feather and scale as a
 * hand-authored zone. The name is included in the persisted instruction. */
type BrushPreset={id:string;name:string;kind:RenderZone["kind"];brief:string;density:number;feather:number};
function preset(id:string,name:string,kind:BrushPreset["kind"],brief:string,density=70,feather=25):BrushPreset{
 return {id,name,kind,brief:name+": "+brief,density,feather};
}
export const BRUSH_GROUPS=[
 {name:"Coast & ocean",presets:[
  preset("coral-reef","Coral reef","reef","Submerged coral gardens and irregular reef ridges under clear water, turquoise shallows blending into deep blue; no exposed land.",80,30),
  preset("barrier-reef","Barrier reef","reef","Narrow, broken offshore reef ridges parallel to the coast with a sheltered lagoon; keep all reefs submerged.",75,25),
  preset("kelp","Kelp forest","shelf","Dense dark-green underwater kelp beds, seen through clear water; no trees above the surface.",65,35),
  preset("seagrass","Seagrass meadow","shelf","Soft olive-green patches of submerged seagrass and pale sandy seabed.",60,35),
  preset("lagoon","Turquoise lagoon","shallows","Clear shallow water with pale sandy bottom, subtle depth gradients and soft tidal patterns.",80,35),
  preset("tidal-flats","Tidal flats","shelf","Shallow intertidal flats with branching tidal channels and fine sediment, preserving existing coastline.",75,30),
  preset("sandbanks","Submerged sandbanks","shallows","Pale sand ribbons just below the water with smoothly graded depth, never new islands.",70,30),
  preset("ocean-trench","Ocean trench","ocean","Dark deep-water trough with subtle bathymetric shading and natural current texture.",75,40),
 ]},
 {name:"Forests & vegetation",presets:[
  preset("ancient","Ancient woodland","trees","Old-growth mixed woodland with irregular canopy, glades and varied ages.",85,30),
  preset("rainforest","Tropical rainforest","trees","Dense layered tropical canopy, emergent crowns only when resolution permits, and humid river valleys.",95,30),
  preset("pine","Pine forest","trees","Natural evergreen conifer coverage, fine canopy texture and irregular forest edges.",85,25),
  preset("birch","Birch woodland","trees","Pale green deciduous groves with dappled openings and irregular edges.",65,30),
  preset("autumn","Autumn forest","trees","Mixed natural russet, gold and deep green deciduous canopy with gradual transitions.",80,30),
  preset("bamboo","Bamboo grove","trees","Dense fine-textured bamboo vegetation with natural clustering.",75,25),
  preset("orchard","Orchard","farmland","Ordered small tree rows following terrain, scaled to recorded map dimensions.",65,15),
  preset("savanna","Savanna","natural","Golden grasses with sparse small tree clusters and subtle meandering paths.",55,35),
 ]},
 {name:"Landforms & geology",presets:[
  preset("golden-dunes","Golden sand dunes","land","Wind-shaped golden dune ridges and fine sand ripple texture, soft gradual margins.",80,30),
  preset("red-dunes","Red desert dunes","land","Rust-red sand seas with flowing sculpted dunes matching prevailing terrain.",80,30),
  preset("rocky","Rocky badlands","land","Eroded layered rock, small gullies and arid rough ground; no unrealistic giant boulders.",75,25),
  preset("salt","Salt flats","land","Pale mineral crust, subtle polygonal patterns and shallow wet areas only where already present.",75,30),
  preset("karst","Karst limestone","mountains","Irregular limestone ridges and weathered depressions integrated into existing relief.",70,25),
  preset("volcanic","Volcanic field","land","Dark ancient lava terrain, basalt formations and natural ash deposits at physical scale.",80,25),
  preset("glacier","Glacier & ice field","natural","Natural pale glacier ice, crevasses and moraine edges following existing relief.",85,30),
  preset("meadow","Wildflower meadow","natural","Varied grassy ground with subtle coloured flower patches, not oversized flowers.",60,35),
 ]},
 {name:"Wetlands & waterways",presets:[
  preset("marsh","Reed marsh","natural","Fine reed beds and wetland vegetation around registered waterways.",75,30),
  preset("mangrove","Mangrove forest","trees","Salt-tolerant coastal groves following the existing shoreline and tidal channels.",80,25),
  preset("bog","Peat bog","natural","Dark mossy wet ground, hummocks and small pools only where supported by mapped water.",60,35),
  preset("oasis","Oasis vegetation","trees","Small dense green groves around existing water; palms and trees at actual physical scale.",65,25),
  preset("delta","River delta vegetation","natural","Fine sediment and vegetation patterns around existing distributaries, with no altered channels.",65,30),
  preset("floodplain","Floodplain","land","Low alluvial ground, natural grassy patches and subtle former channels; preserve present rivers.",65,35),
 ]},
 {name:"Mystical & fantasy",presets:[
  preset("mystical-forest","Mystical forest","fantasy","Ancient enchanted woodland, subtle luminous undergrowth and mysterious mist woven into realistic canopy; no giant symbols.",85,35),
  preset("glowing-grove","Bioluminescent grove","fantasy","Forest with delicate luminous blue-green foliage and soft scattered light, integrated into the natural canopy.",75,30),
  preset("crystal","Crystal field","fantasy","Clusters of translucent mineral crystals within rocky ground at physically plausible size, no floating icons.",70,25),
  preset("cursed","Cursed woodland","fantasy","Twisted dark woodland, desaturated with subtle unnatural purple foliage and mist.",80,30),
  preset("fungal","Giant fungal woodland","fantasy","Unusual mushroom-like canopies and organic ground cover; size consistent with recorded lore and map scale.",75,30),
  preset("silver","Silverleaf forest","fantasy","Soft silvery foliage with irregular woodland coverage and delicate pale canopy texture.",75,35),
  preset("magic-sea","Enchanted ocean","magical-sea","Subtle luminous currents and magical colour within existing sea, depth and coast preserved.",65,40),
  preset("obsidian","Obsidian wasteland","fantasy","Black glassy volcanic terrain, fine fractured ground and subtle magical mineral seams.",70,25),
  preset("fairy","Fairy glade","fantasy","Small natural woodland clearing with delicate luminous plants and soft mist, proportionate to the map.",65,35),
  preset("ash","Ashen forest","fantasy","Sparse charcoal woodland and ash-covered ground with natural transitions into neighbouring terrain.",70,30),
 ]},
] as const;
export const BRUSH_PRESETS=BRUSH_GROUPS.flatMap(group=>group.presets);

import type {WorldMask,WorldMaskType} from "./atlas-world-masks";
/** Translate explicitly marine zone polygons into the existing ocean shader's
 * independent depth/reef/magic channels. This lets a reef survive the final
 * coastline lock without allowing generated land to change registered sea. */
export function marineZoneMasks(zones:readonly RenderZone[]):WorldMask[]{
 const types:Partial<Record<RenderZone["kind"],WorldMaskType>>={
  shelf:"shelf",ocean:"deep-ocean",reef:"reef",shallows:"shallows","magical-sea":"magical-sea",
 };
 return zones.flatMap((z,i)=>{
  const type=types[z.kind];
  if(!type||z.locked||z.density<=0)return [];
  return [{id:z.id,geometry:z.geometry,meta:{version:1,type,mode:"area",width:.035,strength:z.density,feather:z.feather},name:z.brief.slice(0,80),loreId:z.loreId??null,sort:1_000_000+i,layerId:null}];
 });
}
