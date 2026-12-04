/** The visible view is separate from the map's stored layers and the tool
 * currently being used. Physical views share the existing physical lens. */
export type TerrainView="elevation"|"temperature"|"biomes"|"water"|"planning";
export type AtlasView="all"|"political"|"economy"|"arcana"|"fog"|TerrainView;
export const TERRAIN_VIEWS=["elevation","temperature","biomes","water","planning"] as const;
export const PRIMARY_ATLAS_VIEWS=["all","political",...TERRAIN_VIEWS] as const;
export const EXTRA_ATLAS_VIEWS=["economy","arcana","fog"] as const;
export const isTerrainView=(view: string):view is TerrainView=>(TERRAIN_VIEWS as readonly string[]).includes(view);
export function atlasViewFor(lens:string,terrain:TerrainView):AtlasView{
 if(lens==="physical")return terrain;
 if(lens==="political"||lens==="economy"||lens==="arcana"||lens==="fog")return lens;
 return "all";
}
export function atlasViewTarget(view:AtlasView){
 return isTerrainView(view)?{lens:"physical",terrain:view,group:"terrain" as const,open:true}:{lens:view,terrain:null,group:"select" as const,open:false};
}
