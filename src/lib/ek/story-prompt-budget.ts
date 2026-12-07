import {budgetLoreRecords,type LoreBudgetRecord} from "./world-context";
/** Fit complete structured records into the paid request budget. Prose may be shortened,
 * but a partial JSON object or partially included canonical record is never emitted. */
type RecordData=Record<string,unknown>;
const encoder=new TextEncoder();
export const jsonBytes=(v:unknown)=>encoder.encode(JSON.stringify(v)).length;
function prefix(value:string,bytes:number,tail=false){if(bytes<=0)return "";const chars=Array.from(value);let lo=0,hi=chars.length;while(lo<hi){const n=Math.ceil((lo+hi)/2);const text=tail?chars.slice(chars.length-n).join(""):chars.slice(0,n).join("");if(jsonBytes(text)-2<=bytes)lo=n;else hi=n-1;}return tail?chars.slice(chars.length-lo).join(""):chars.slice(0,lo).join("");}
function obj(v:unknown):RecordData{return v&&typeof v==="object"&&!Array.isArray(v)?v as RecordData:{};}
function isLoreRecord(value:unknown):value is LoreBudgetRecord {
 const r=obj(value);
 const factArray=(v:unknown)=>Array.isArray(v)&&v.every(f=>typeof obj(f).key==="string"&&typeof obj(f).value==="string");
 return typeof r.id==="string"&&typeof r.name==="string"&&typeof r.type==="string"&&factArray(r.properties)&&factArray(r.deepDive);
}
export function packStoryPrompt(input:{direction:string;selection:string;context:RecordData;alreadyDrafted:string},maxBytes:number){
 if(!Number.isInteger(maxBytes)||maxBytes<512)throw new Error("Invalid prompt budget");
 const source=input.context,chapter=obj(source.chapter),profile=obj(source.profile),context:RecordData={};
 const result={direction:"",selection:"",context,alreadyDrafted:"",omitted:[] as string[]};
 const omissions=new Set<string>();
 function fits(){return jsonBytes(result)<=maxBytes;}
 function field(target:RecordData,key:string,value:unknown,cap?:number,tail=false){
 if(value===undefined)return;
 if(typeof value==="string"){const original=value,room=Math.max(0,maxBytes-jsonBytes(result)-jsonBytes(key)-24),limit=Math.min(cap??room,room);target[key]=prefix(original,limit,tail);if(target[key]!==original)omissions.add(key);if(!fits()){delete target[key];omissions.add(key);}return;}
 target[key]=value;if(!fits()){delete target[key];omissions.add(key);}
 }
 function list(key:string,cap:number){const raw=source[key];if(!Array.isArray(raw))return;const out:unknown[]=[];context[key]=out;for(const record of raw){out.push(record);if(jsonBytes(out)>cap||!fits()){out.pop();omissions.add(key);}}}
 function lore(cap:number){
  const raw=source.lore;if(!Array.isArray(raw))return;
  if(!raw.every(isLoreRecord)){list("lore",cap);return;}
  context.lore=[];
  const room=Math.min(cap,Math.max(2,maxBytes-jsonBytes(result)-220));
  const packed=budgetLoreRecords(raw,room,input.direction+" "+input.selection);
  context.lore=packed.records;
  const previous=obj(source.loreCoverage),prior=typeof previous.omittedRecords==="number"?previous.omittedRecords:0;
  context.loreCoverage={omittedRecords:prior+packed.omittedRecords};
  if(prior||packed.omittedRecords||packed.records.some(r=>r.partial))omissions.add("lore");
  if(!fits()){delete context.loreCoverage;omissions.add("lore");}
  if(!fits()){delete context.lore;omissions.add("lore");}
 }
 const short=maxBytes<=8000;
 field(result,"direction",input.direction,short?1400:3000);
 field(result,"selection",input.selection,short?2300:4000);
 context.chapter={};for(const key of ["title","premise","year","dateRealm","dateLabel"])field(context.chapter as RecordData,key,chapter[key],key==="premise"?900:250);
 list("personalContext",short?1400:3000);
 list("storyThreads",short?700:1800);
 field(context,"chapterVoice",source.chapterVoice,short?500:1100);
 const book=obj(source.book);context.book={};for(const key of ["title","synopsis"])field(context.book as RecordData,key,book[key],key==="synopsis"?700:250);
 context.profile={};for(const [key,value] of Object.entries(profile))if(key!=="lore")field(context.profile as RecordData,key,value,short?250:600);
 field(context.chapter as RecordData,"prose",chapter.prose,short?1400:4500,true);
 field(result,"alreadyDrafted",input.alreadyDrafted,short?500:3000,true);
 lore(short?2600:6500);
 field(context,"chronologyRule",source.chronologyRule,short?350:650);
 list("beats",short?700:1600);
 list("laterEvidence",short?1100:2500);
 list("previous",short?900:2500);
 list("relationships",short?500:1200);
 list("ideas",short?400:1000);
 list("worldIndex",short?500:1500);
 result.omitted=[...omissions];
 while(!fits()&&result.omitted.length)result.omitted.pop();
 if(!fits())throw new Error("Prompt could not fit the context budget");
 return result;
}
