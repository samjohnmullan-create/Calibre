import {z} from "zod";
import type {Property} from "./api";
import {loreFact,setLoreFact} from "./visual-lore";
import {domainEligible,domainLinks,commerceTypes} from "./domain-connections";
import {contextEdgeActive} from "./world-context";
export const CURRENCY_KEY="_currency_denominations";
const name=z.string().trim().min(1).max(80);
const currencySchema=z.object({name,baseUnit:name,denominations:z.array(z.object({name,multiplier:z.number().positive().finite().max(1e9)}).strict()).min(1).max(20)}).strict().refine(v=>new Set(v.denominations.map(d=>d.name.toLowerCase())).size===v.denominations.length,"Denomination names must be distinct").refine(v=>v.denominations.some(d=>d.name.toLowerCase()===v.baseUnit.toLowerCase()&&d.multiplier===1),"The base unit must have multiplier 1");
export type CurrencyProfile=z.infer<typeof currencySchema>;
export function readCurrency(properties:unknown):CurrencyProfile|null{try{const v=currencySchema.safeParse(JSON.parse(loreFact(properties,CURRENCY_KEY)||"null"));return v.success?v.data:null;}catch{return null;}}
export function writeCurrency(properties:Property[],value:CurrencyProfile){return setLoreFact(properties,CURRENCY_KEY,JSON.stringify(currencySchema.parse(value)));}
export function convertDenominations(profile:CurrencyProfile,amount:number,from:string,to:string){const p=currencySchema.parse(profile),a=p.denominations.find(d=>d.name===from),b=p.denominations.find(d=>d.name===to);if(!a||!b||!Number.isFinite(amount)||amount<0)throw new Error("Enter a valid amount and denominations.");const result=amount*a.multiplier/b.multiplier;if(!Number.isFinite(result))throw new Error("Amount is too large.");return result;}
export const economicFields=["Exports","Imports","Natural resources","Economy","Currency & taxes","Wealth","Guilds & trade","Trade & exchange","Trade monopoly","Traffic & cargo","Tolls & checkpoints"] as const;
export function economicEditorKeys(templateKeys:readonly string[],properties:readonly Property[]){
 const present=new Set([...templateKeys,...properties.map(p=>p.key),"Exports","Imports"]);
 return economicFields.filter(key=>present.has(key));
}
export function economicFacts(properties:unknown){return economicFields.flatMap(label=>{const value=loreFact(properties,label);return value.trim()?[{label,value}]:[];});}
const goods=(properties:unknown,key:string)=>[...new Map(loreFact(properties,key).split(/[,;\n]/).map(x=>x.trim()).filter(Boolean).map(x=>[x.normalize("NFKC").toLowerCase(),x])).entries()];
type Entry={id:string;project_id:string;name:string;type:string;is_secret:boolean;properties:unknown;start_year?:number|null};
type Edge={project_id:string;source_id:string;target_id:string;rel_type:string;valid_from?:number|null;valid_to?:number|null};
export function tradeOpportunities<T extends Entry>(subject:T,entries:readonly T[],projectId:string,year?:number){
 if(!domainEligible([subject],projectId,year).length)return [];
 const needs=new Map(goods(subject.properties,"Imports"));
 if(!needs.size)return [];
 return domainEligible(entries,projectId,year).filter(e=>e.id!==subject.id&&e.type!=="road"&&(commerceTypes as readonly string[]).includes(e.type)).flatMap(e=>{const matches=goods(e.properties,"Exports").filter(([key])=>needs.has(key)).map(([key])=>needs.get(key)!);return matches.length?[{entry:e,goods:matches}]:[];}).sort((a,b)=>b.goods.length-a.goods.length||a.entry.name.localeCompare(b.entry.name));
}
export function recordedTradeRoutes<T extends Entry,E extends Edge>(subject:T,entries:readonly T[],edges:readonly E[],projectId:string,year?:number){
 if(!domainEligible([subject],projectId,year).length)return [];
 const eligible=domainEligible(entries,projectId,year);
 const routes=subject.type==="road"?[subject]:domainLinks("commerce",subject,eligible,edges,projectId,year).filter(r=>r.incoming&&r.edge.rel_type==="connects"&&r.other.type==="road").map(r=>r.other);
 return [...new Map(routes.map(r=>[r.id,r])).values()].map(route=>({route,endpoints:[...new Map(domainLinks("commerce",route,eligible,edges,projectId,year).filter(r=>!r.incoming&&r.edge.rel_type==="connects").map(r=>[r.other.id,r.other])).values()]}));
}
