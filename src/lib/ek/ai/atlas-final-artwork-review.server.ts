import {decode} from "jpeg-js";
import {decodeAtlasMaskPng} from "./atlas-png-decode.server";
import {sampleWorldArtwork} from "../atlas-artwork-coastline";
import {ATLAS_ARTWORK_REJECTED,guidedArtworkFailure,reviewArtworkPixels} from "../world-artwork-review";
import type {WorldPlan} from "../world-plan";
import {ATLAS_FINAL_MAX_BYTES} from "../atlas-final-artwork";

/** Validate supported native final formats before storing or settling Spark
 * coins. Bounded decoding prevents oversized provider images exhausting memory.
 * WebP is checked in the browser before it can be selected or imported. */
export function assertFinalArtworkAlignment(bytes:Uint8Array,format:string,plan:WorldPlan){
 if(format!=="jpg"&&format!=="jpeg"&&format!=="png")return;
 let sampled:Uint8ClampedArray;
 try{
  if(!bytes.length||bytes.length>ATLAS_FINAL_MAX_BYTES)throw Error("Invalid artwork size");
  const decoded=format==="png"?decodeAtlasMaskPng(bytes,true):decode(bytes,{useTArray:true,formatAsRGBA:true,tolerantDecoding:false,maxResolutionInMP:17,maxMemoryUsageInMB:384});
  const rgba="rgba" in decoded?decoded.rgba:new Uint8ClampedArray(decoded.data.buffer,decoded.data.byteOffset,decoded.data.byteLength);
  sampled=sampleWorldArtwork(rgba,decoded.width,decoded.height,768,384);
 }catch{throw Error(ATLAS_ARTWORK_REJECTED+" the returned image could not be decoded safely.");}
 const reason=guidedArtworkFailure(reviewArtworkPixels(plan,sampled,768,384,true));
 if(reason)throw Error(reason);
}
