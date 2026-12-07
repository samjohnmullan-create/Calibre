import {isCanonical} from "./canon-status";
import {DEEP_PACKS} from "./deep-dive-catalog";
const privateDeepKeys=new Set(DEEP_PACKS.flatMap(pack=>pack.fields.filter(f=>f.adult||f.sex).map(f=>("Deep dive · "+pack.id+" · "+f.id).toLowerCase())));
/** These fields are kept in the author record but not automatically exported to generic model context. */
export function privateContextKey(key:string):boolean {
 const k=key.trim().toLowerCase();
 return /\b(?:secrets?|private|passwords?|credentials?|api key|access token)\b|hidden truth|^deep dive · mature-anatomy · /i.test(k)||privateDeepKeys.has(k);
}
/** Shared conservative projection of authored text facts, excluding internal and private fields. */
export function authoredContextFacts(properties: unknown): {key:string;value:string}[] {
  if (!Array.isArray(properties)) return [];
  return properties.flatMap((p: unknown) => {
    if (!p || typeof p !== "object") return [];
    const {key, value} = p as {key?: unknown; value?: unknown};
    if (typeof key !== "string" || typeof value !== "string" || !key.trim() || !value.trim() ||
      key.trim().startsWith("_") || privateContextKey(key) || /^(?:token|figure image|clothing image|clothing base figure|banner image|banner design|token image|token style|(?:figure|banner|cover|reference|portrait|artwork|token|clothing) (?:image|path|url))$|(?:image|storage|asset|file) path$|(?:image|audio|video) url$/i.test(key.trim())) return [];
    // A slash can be a measurement, choice separator or ordinary prose, not a file reference.
    if (/^(?:https?:\/\/|data:|blob:)/i.test(value.trim()) || /\.(?:webp|png|jpe?g|gif|svg|mp3|wav|mp4)(?:[?#].*)?$/i.test(value.trim())) return [];
    return [{key,value}];
  });
}
function contextWords(entry: ContextEntry): Set<string> {
  const facts = authoredContextFacts(entry.properties).flatMap(p=>[p.key,p.value]);
  return new Set([entry.name, entry.summary ?? "", ...facts].join(" ").toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []);
}
// Pure resolver. Callers must authorize the project and load permitted records server-side.
export type ContextEntry = { id: string; project_id: string; is_secret: boolean; name: string; mentions?: readonly string[]; summary?: string | null; start_year?: number | null; properties?: unknown; body_text?: string | null };
export type ContextEdge = { project_id: string; source_id: string; target_id: string; valid_from?: number | null; valid_to?: number | null };
export function resolveWorldContext<T extends ContextEntry>(entries: readonly T[], edges: readonly ContextEdge[], options: {
  projectId: string; seedIds: readonly string[]; year?: number; allowSecret?: boolean; maxDepth?: number; limit?: number; query?: string;
}) {
  const { projectId, year } = options;
  if (year !== undefined && !Number.isFinite(year)) throw new Error("Invalid context year");
  const depth = Math.max(0, Math.min(3, Math.floor(options.maxDepth ?? 2)));
  const limit = Math.max(0, Math.min(100, Math.floor(options.limit ?? 30)));
  const allowed = new Map(entries.filter(e => e.project_id === projectId &&
    (e.is_secret === false || options.allowSecret === true) &&
    (year === undefined || e.start_year == null || e.start_year <= year)).map(e => [e.id, e]));
  const adjacency = new Map<string, Set<string>>();
  for (const edge of edges) {
    if (edge.project_id !== projectId || !allowed.has(edge.source_id) || !allowed.has(edge.target_id)) continue;
    if (year !== undefined && ((edge.valid_from != null && edge.valid_from > year) || (edge.valid_to != null && edge.valid_to < year))) continue;
    for (const [a,b] of [[edge.source_id,edge.target_id],[edge.target_id,edge.source_id]] as const) {
      const neighbors = adjacency.get(a) ?? new Set<string>();
      neighbors.add(b); adjacency.set(a, neighbors);
    }
  }
  // Mentions are graph edges too, but never traverse hidden or foreign entries.
  for (const entry of allowed.values()) for (const target of entry.mentions ?? []) {
    if (!allowed.has(target)) continue;
    for (const [a,b] of [[entry.id,target],[target,entry.id]] as const) {
      const neighbors = adjacency.get(a) ?? new Set<string>();
      neighbors.add(b); adjacency.set(a, neighbors);
    }
  }
  const terms = new Set((options.query ?? "").toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []);
  const relevance = (id: string) => {
    const entry = allowed.get(id)!;
    const words = contextWords(entry);
    return [...terms].filter(term => words.has(term)).length;
  };
  const seen = new Set<string>();
  const queue: {id:string; distance:number; via?:string}[] = [];
  for (const id of options.seedIds) if (allowed.has(id) && !seen.has(id)) {
    seen.add(id); queue.push({id,distance:0});
  }
  const result: {entry:T; distance:number; via?:string}[] = [];
  for (let i=0; i<queue.length && result.length<limit; i++) {
    const item=queue[i]!;
    result.push({entry:allowed.get(item.id)!,distance:item.distance,via:item.via});
    if (item.distance >= depth) continue;
    for (const id of [...(adjacency.get(item.id) ?? [])].sort((a,b) => relevance(b)-relevance(a) || a.localeCompare(b))) if (!seen.has(id)) {
      seen.add(id); queue.push({id,distance:item.distance+1,via:item.id});
    }
  }
  return result;
}

// Preserve complete JSON records and enforce a UTF-8 byte budget.
export function budgetContext<T>(records: readonly T[], maxBytes: number): T[] {
  if (!Number.isFinite(maxBytes) || maxBytes < 2) throw new Error("Invalid context budget");
  const encoder = new TextEncoder();
  const result: T[] = [];
  let used = 2;
  for (const record of records) {
    const encoded = JSON.stringify(record);
    if (encoded === undefined) continue;
    const cost = encoder.encode(encoded).length + (result.length ? 1 : 0);
    if (used + cost > maxBytes) continue;
    result.push(record); used += cost;
  }
  return result;
}

/** Automatic context is deliberately narrower than explicitly selected source lore. */
export function automaticContextAllowed(entry:ContextEntry&{properties?:unknown},projectId:string,year?:number|null):boolean{
 return entry.project_id===projectId&&entry.is_secret===false&&isCanonical(entry.properties)&&(year==null||entry.start_year==null||entry.start_year<=year);
}
export function contextEdgeActive(edge:ContextEdge,projectId:string,year?:number|null):boolean{
 return edge.project_id===projectId&&(year==null||((edge.valid_from==null||edge.valid_from<=year)&&(edge.valid_to==null||edge.valid_to>=year)));
}
export function rankContextNeighbors<T extends ContextEntry>(entries:readonly T[],query:string):T[]{
 const terms=new Set(query.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu)??[]);
 const scores=new Map(entries.map(e=>[e.id,contextWords(e)]));
 const score=(e:T)=>[...terms].filter(t=>scores.get(e.id)?.has(t)).length;
 return [...entries].sort((a,b)=>score(b)-score(a)||a.id.localeCompare(b.id));
}

/** Retain identity for as many authorized lore records as fit, then distribute
 * whole facts in priority order. Omission counts describe the supplied projection,
 * not fields excluded earlier by permission or historical rules. */
export type LoreBudgetRecord={id:string;name:string;type:string;properties:readonly {key:string;value:string}[];deepDive:readonly {key:string;value:string}[];body_text?:string|null;summary?:string|null;omittedFacts?:number;partial?:boolean;naturalForge?:unknown};
export function budgetLoreRecords<T extends LoreBudgetRecord>(records:readonly T[],maxBytes:number,query=""){
  if (!Number.isFinite(maxBytes)||maxBytes<2) throw new Error("Invalid context budget");
  const encoder=new TextEncoder();
  const fits=(value:unknown)=>encoder.encode(JSON.stringify(value)).length<=maxBytes;
  const terms=new Set(query.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu)??[]);
  const score=(p:{key:string;value:string})=>[...new Set((p.key+" "+p.value).toLowerCase().match(/[\p{L}\p{N}]{3,}/gu)??[])].filter(t=>terms.has(t)).length;
  const prior=(record:LoreBudgetRecord)=>Math.max(0,record.omittedFacts??0);
  const output:{id:string;name:string;type:string;properties:{key:string;value:string}[];deepDive:{key:string;value:string}[];summary?:string|null;body_text?:string|null;naturalForge?:unknown;omittedFacts:number;partial:boolean}[]=[];
  const selected:T[]=[],packedFull:boolean[]=[];
  for(const record of records){
    const {properties,deepDive,summary,body_text,naturalForge,omittedFacts,partial,...identity}=record;
    const stub={...identity,properties:[],deepDive:[],omittedFacts:prior(record)+properties.length+deepDive.length,partial:true};
    if(fits([...output,stub])){output.push(stub);selected.push(record);packedFull.push(false);}
  }
  for(let i=0;i<selected.length;i++){
    const record=selected[i]!,previous=output[i]!;
    const full={...record,properties:[...record.properties],deepDive:[...record.deepDive],omittedFacts:prior(record),partial:record.partial===true||prior(record)>0};
    output[i]=full;
    if(!fits(output))output[i]=previous;else packedFull[i]=true;
  }
  const queues=selected.map((record,i)=>!packedFull[i]?[...record.properties.map(f=>({f,area:"properties" as const})),...record.deepDive.map(f=>({f,area:"deepDive" as const}))].sort((a,b)=>score(b.f)-score(a.f)):[]);
  for(let round=0;round<Math.max(0,...queues.map(q=>q.length));round++){
    for(let i=0;i<queues.length;i++){
      const item=queues[i]![round],row=output[i]!;
      if(!item)continue;
      row[item.area].push(item.f);row.omittedFacts--;
      if(!fits(output)){row[item.area].pop();row.omittedFacts++;}
    }
  }
  for(let i=0;i<selected.length;i++){
    const row=output[i]!,record=selected[i]!;
    if(packedFull[i])continue;
    if(record.summary){row.summary=record.summary;if(!fits(output))delete row.summary;}
    if(record.body_text){row.body_text=record.body_text;if(!fits(output))delete row.body_text;}
    if(record.naturalForge!==undefined){row.naturalForge=record.naturalForge;if(!fits(output))delete row.naturalForge;}
  }
  return {records:output,omittedRecords:records.length-output.length};
}
