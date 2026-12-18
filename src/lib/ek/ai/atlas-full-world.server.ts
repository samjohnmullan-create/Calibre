import {z} from "zod";
import type {SparkMode} from "../spark-modes";
import {worldPlanningInputSchema} from "../world-planning-input";
import {atlasMapBaseMetaSchema,atlasMapQueueMetaSchema,type AtlasMapQueueMeta} from "../atlas-map-queue";
import {isGlobeMapSize} from "../globe-map-format";
import {isHdSize} from "../coins";
import {isHexColor,LORE_BIOME_ID} from "../climate";
import {plannedWorldArtworkPrompt} from "../world-artwork-prompt";
import {atlasGeographyPng} from "./atlas-geography-png.server";
import {gptSatelliteDirection} from "./atlas-render-prompt";
import {atlasBenchmarkPrompt} from "./atlas-map-benchmark";
import {TENCENT_IMAGE_MODEL} from "./cloud-artwork-models";
import {executeWorldPlanning,type PreparedWorldPlanning} from "./world-plan-prepared.server";
import {WorldPlanningFailure} from "./world-planning-failure.server";
const styleString=z.string().max(20000);
const styleSchema=z.object({palette:z.object({land:styleString,water:styleString,ink:styleString,accent:styleString,paper:styleString}).optional(),linework:styleString,terrain:styleString,typography:z.enum(["none","minimal"]),texture:styleString,view:styleString,forbidden:z.array(styleString).max(100),notes:styleString.default("")});
const planningSchema=z.object({
 version:z.literal(1),data:worldPlanningInputSchema,instructions:z.string().min(1).max(200000),text:z.string().min(1).max(1000000),
 loreBiomes:z.array(z.object({id:z.string().regex(LORE_BIOME_ID),entryId:z.string().uuid(),name:z.string().max(80),kind:z.string().max(80),fantasy:z.boolean(),color:z.string().refine(isHexColor),analogue:z.string().max(40).optional(),look:z.string().max(300)})).max(20),
 variation:z.object({landShares:z.array(z.number().positive()).min(1).max(99),layoutSeed:z.number().int().nonnegative()}),
 project:z.object({name:z.string().max(10000),description:z.string().max(100000).nullable()}),
});
export const preparedFullAtlasSchema=z.object({version:z.literal(2),planning:planningSchema,meta:atlasMapBaseMetaSchema,rules:styleSchema,context:z.string().max(1900)});
export type PreparedFullAtlas=z.infer<typeof preparedFullAtlasSchema>;
export function parseFullAtlasInput(raw:unknown,projectId:string){
 const input=preparedFullAtlasSchema.parse(raw);
 const {planning,meta}=input,d=planning.data,[w,h]=meta.size.split("x").map(Number);
 if(d.projectId!==projectId||d.imageDataUrl!==null||d.aspect!==w/h||!!d.globeTexture!==isGlobeMapSize(meta.size)||d.focusEntryId!==meta.focusEntryId||d.brief!==meta.brief)throw Error("Stored world request no longer matches the map settings.");
 return input;
}
export async function planFullAtlas(raw:unknown,mode:SparkMode,projectId:string):Promise<AtlasMapQueueMeta>{
 let input:PreparedFullAtlas;
 try{input=parseFullAtlasInput(raw,projectId);}catch{throw new WorldPlanningFailure("request","The saved world settings could not be validated. No artwork was requested.");}
 const result=await executeWorldPlanning(input.planning as PreparedWorldPlanning,mode);
 if(!result.ok)throw new WorldPlanningFailure(result.code,result.error);
 const metadata=atlasMapQueueMetaSchema.safeParse({...input.meta,plan:result.plan});
 if(!metadata.success)throw new WorldPlanningFailure("invalid-plan","The resulting geography could not be saved with the original map settings. No artwork was requested.");
 return metadata.data;
}
export function prepareFullAtlasArtwork(raw:unknown,metadata:unknown,projectId:string){
 const input=parseFullAtlasInput(raw,projectId),meta=atlasMapQueueMetaSchema.parse(metadata);
 for(const key of ["size","styleRef","brief","regionDensity","focusEntryId","label","artworkModel"] as const)if(meta[key]!==input.meta[key])throw Error("World plan and artwork settings differ.");
 const [w,h]=meta.size.split("x").map(Number),globe=isGlobeMapSize(meta.size);
 const png=atlasGeographyPng(meta.plan,w/h,globe);
 return {version:1,prompt:meta.artworkModel&&meta.artworkModel!==TENCENT_IMAGE_MODEL?[gptSatelliteDirection(meta.styleRef,meta.artworkModel,"world",meta.plan.spanKm),atlasBenchmarkPrompt(input.rules,meta.brief,globe,meta.plan)].filter(Boolean).join("\n\n"):plannedWorldArtworkPrompt({project:input.planning.project,rules:input.rules,styleRef:meta.styleRef,plan:meta.plan,brief:meta.brief,context:input.context,globeMap:globe}),size:meta.size,
  ...(meta.artworkModel?{artworkModel:meta.artworkModel}:{}),aspectRatio:globe?"2:1":w>h?"3:2":w<h?"2:3":"1:1",resolution:isHdSize(meta.size)?"4K":globe?"2K":"1.5K",guide:{mime:"image/png",data:png.toString("base64")}};
}
