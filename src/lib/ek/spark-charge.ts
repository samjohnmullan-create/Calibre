import {NOT_ENOUGH_COINS,RATE_LIMITED} from "./coins";
import type {SparkBase,SparkMode} from "./spark-modes";
type CoinFailure={ok:false;error:string;coins:true};
/** One foreground multi-step request. Always reconcile known reservations
 * even when a later reservation throws; never retry an ambiguous spend
 * and never call the provider until every step has been reserved. */
export async function runChargedSteps<T extends {ok:boolean}>(bases:readonly SparkBase[],mode:SparkMode,run:(mode:SparkMode)=>Promise<T>,deps:{
 reserve:(base:SparkBase,mode:SparkMode)=>Promise<string|null>;
 refund:(id:string)=>Promise<unknown>;
 onRefundError?:(id:string)=>void;
}):Promise<T|CoinFailure>{
 const ids:string[]=[];
 let succeeded=false;
 try{
  for(const base of bases){
   const id=await deps.reserve(base,mode);
   if(!id||id==="limited")return {ok:false,error:id==="limited"?RATE_LIMITED:NOT_ENOUGH_COINS,coins:true};
   ids.push(id);
  }
  const result=await run(mode);
  succeeded=result.ok;
  return result;
 }finally{
  if(!succeeded){
   // A failed refund must not prevent the other known charges being
   // reconciled or mask the original provider/reservation error.
   await Promise.allSettled(ids.map(async id=>{try{const result=await deps.refund(id);if(result===false)deps.onRefundError?.(id);}catch{deps.onRefundError?.(id);}}));
  }
 }
}
