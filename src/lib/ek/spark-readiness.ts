/** Readiness is deliberately not proof of successful inference. Catalogue
 * absence and catalogue failure are different; no paid calls or secrets. */
export type ReadinessCheck={label:string;status:"listed"|"missing"|"unknown"|"configured"|"disabled"|"ready"|"attention";detail:string};
export function modelReadiness(label:string,required:readonly string[],catalogue:readonly {id:string}[]|null):ReadinessCheck{
 const ids=[...new Set(required)];if(catalogue===null)return {label,status:"unknown",detail:"Catalogue unavailable; model availability has not been established."};
 const known=new Set(catalogue.map(m=>m.id)),missing=ids.filter(id=>!known.has(id));
 return missing.length?{label,status:"missing",detail:"Not listed: "+missing.join(", ")}:{label,status:"listed",detail:ids.length+" configured model"+(ids.length===1?"":"s")+" listed. Inference not tested."};
}
export function queueReadiness(label:string,enabled:boolean,dependency=true):ReadinessCheck{
 return !enabled?{label,status:"disabled",detail:"Durable execution is not enabled in this environment."}:!dependency?{label,status:"attention",detail:"Required provider configuration is missing."}:{label,status:"configured",detail:"Durable execution flag enabled; no worker or generation was started."};
}
export function priceReadiness(required:readonly string[],prices:readonly {action:string;coins:number}[]|null):ReadinessCheck{
 if(prices===null)return {label:"Spark coin prices",status:"unknown",detail:"Could not read coin prices."};
 const known=new Map(prices.map(p=>[p.action,p.coins])),missing=required.filter(a=>!known.has(a)||!Number.isFinite(known.get(a))||known.get(a)!<0);
 return missing.length?{label:"Spark coin prices",status:"attention",detail:"Missing or invalid: "+missing.join(", ")}:{label:"Spark coin prices",status:"ready",detail:required.length+" required actions have valid prices."};
}
export function workerReadiness(label:string,response:unknown):ReadinessCheck{
 const r=response as {workers?:Record<string,unknown>;jobs?:Record<string,unknown>}|null,w=r?.workers;
 if(!w||!["ready","idle","running","throttled"].some(k=>typeof w[k]==="number"))return {label,status:"unknown",detail:"Worker health could not be read."};
 const number=(obj:Record<string,unknown>|undefined,key:string)=>typeof obj?.[key]==="number"&&Number.isFinite(obj[key])?Math.max(0,obj[key] as number):0;
 const ready=number(w,"ready"),idle=number(w,"idle"),running=number(w,"running"),throttled=number(w,"throttled"),initializing=number(w,"initializing");
 const detail=[ready+" ready",idle+" idle",running+" running",initializing+" initialising",throttled+" throttled",number(r?.jobs,"inQueue")+" queued",number(r?.jobs,"failed")+" recorded failures"].join(" · ");
 return {label,status:ready+idle+running>0?"ready":"attention",detail:detail+". Health only, not an inference test."};
}
