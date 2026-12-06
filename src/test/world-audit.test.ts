import {describe,it,expect} from "vitest";
import {quickWorldAudit,type AuditData} from "@/lib/ek/world-audit";
import {auditSources,auditBatches,verifyAuditFindings,changedAuditBatches,type AuditBatchInfo} from "@/lib/ek/world-audit-reasoning";
import {storedAnchor} from "@/lib/ek/chronology";
import {SPECIES_LINK_KEY} from "@/lib/ek/species-link-keys";
const projectId="world";
const lore=(id:string,extra:Partial<AuditData["entries"][number]>={}):AuditData["entries"][number]=>({id,project_id:projectId,name:id,type:"character",summary:"A named character",body_text:null,properties:[],start_year:null,end_year:null,mentions:[],realm_id:null,cover_path:null,is_secret:false,updated_at:"2026-01-01",tags:[],...extra});
const relation=(id:string,a:string,b:string,type="parent_of",extra:Partial<AuditData["relationships"][number]>={}):AuditData["relationships"][number]=>({id,project_id:projectId,source_id:a,target_id:b,rel_type:type,valid_from:null,valid_to:null,notes:null,...extra});
const data=(overrides:Partial<AuditData>={}):AuditData=>({projectId,entries:[],relationships:[],maps:[],features:[],chapters:[],books:[],realms:[],eras:[],gallery:[],...overrides});
describe("world audit rules",()=>{
 it("reports broken links, reverse periods, missing species and duplicate names",()=>{
  const result=quickWorldAudit(data({entries:[lore("a",{name:"Mira",start_year:9,end_year:3,mentions:["missing"],properties:[{key:SPECIES_LINK_KEY,value:"bad"}]}),lore("b",{name:" mira "})],relationships:[relation("r","a","unavailable")]}));
  expect(result.map(f=>f.title)).toEqual(expect.arrayContaining(["Reversed active period","Unavailable lore mention","Invalid species reference","Possible duplicate lore identity","Unavailable relationship endpoint"]));
  expect(result.find(f=>f.title==="Possible duplicate lore identity")?.severity).toBe("review");
 });
 it("detects parent and place cycles but does not treat alternate continuity as established canon",()=>{
  const alternate=lore("x",{properties:[{key:"_canon_status",value:"alternate"}]});
  const entries=[lore("a"),lore("b"),lore("c"),alternate];
  const result=quickWorldAudit(data({entries,relationships:[relation("1","a","b"),relation("2","b","c"),relation("3","c","a"),relation("4","a","b","located_within"),relation("5","b","a","located_within"),relation("6","x","a"),relation("7","a","x")]}));
  expect(result.filter(f=>f.title==="Circular parentage")).toHaveLength(1);
  expect(result.filter(f=>f.title==="Circular location hierarchy")).toHaveLength(1);
  expect(result.find(f=>f.title==="Circular parentage")?.refs.map(r=>r.id)).not.toContain("x");
 });
 it("does not infer birth or death and marks non-overlapping events as review candidates",()=>{
  const entries=[lore("a",{start_year:50,end_year:90}),lore("event",{type:"event",start_year:25,end_year:30})];
  const result=quickWorldAudit(data({entries,relationships:[relation("r","a","event","participated_in")]}));
  expect(result.find(f=>f.title==="Participation outside active period")?.severity).toBe("review");
 });
 it("never reads foreign project records into findings or sources",()=>{
  const entries=[lore("a"),lore("hidden",{project_id:"other",name:"Foreign secret",start_year:50,end_year:0})];
  const d=data({entries,relationships:[relation("bad","a","hidden","parent_of",{project_id:"other"})]});
  expect(quickWorldAudit(d)).toEqual([]);
  expect(auditSources(d,"deep",true).map(s=>s.ref.id)).toEqual(["a"]);
 });
});
describe("evidence-based Spark review",()=>{
 it("covers long prose in contiguous excerpts, includes linked context and excludes explicit secrets by default",()=>{
  const text="start-"+ "A".repeat(16000)+"-MIDDLE-"+ "B".repeat(16000)+"-finish";
  const d=data({entries:[lore("a",{body_text:text,mentions:["b"],properties:[{key:"_character_memories",value:"PRIVATE-MEMORY"}]}),lore("b",{summary:"Companion reference"}),lore("secret",{is_secret:true,body_text:"SECRET_ONLY"})],relationships:[relation("secretlink","a","secret")]});
  const sources=auditSources(d,"deep",false),batches=auditBatches(sources),units=batches.flatMap(b=>b.units);
  expect(units.filter(u=>u.sourceId==="lore:a").map(u=>u.text).join("")).toBe(sources.find(s=>s.id==="lore:a")?.text);
  expect(JSON.stringify(batches)).not.toContain("PRIVATE-MEMORY");
  expect(JSON.stringify(batches)).not.toContain("SECRET_ONLY");
  expect(batches.some(b=>b.units.some(u=>u.sourceId==="lore:a")&&[...b.units,...b.context].some(u=>u.sourceId==="lore:b"))).toBe(true);
  expect(auditSources(d,"deep",true).some(s=>s.ref.id==="secret")).toBe(true);
 });
 it("rejects fabricated quotations, unknown IDs, context-only and single-source contradiction claims",()=>{
  const batches=auditBatches(auditSources(data({entries:[lore("a",{summary:"The city has never fallen"}),lore("b",{summary:"The city fell last year"})]}),"deep",false));
  const b=batches[0]!,a=b.units.find(u=>u.ref.id==="a")!,other=[...b.units,...b.context].find(u=>u.ref.id==="b")!;
  const f={area:"World logic" as const,severity:"conflict" as const,title:"City history",detail:"The two records may conflict.",suggestion:"Check dates.",confidence:"high" as const,evidence:[{unitId:a.id,quote:"The city has never fallen"},{unitId:other.id,quote:"The city fell last year"}]};
  expect(verifyAuditFindings({findings:[f]},b)[0]?.severity).toBe("review");
  expect(verifyAuditFindings({findings:[{...f,evidence:[{unitId:a.id,quote:"fabricated quote"},{unitId:other.id,quote:"The city fell last year"}]},{...f,evidence:[{unitId:"fake",quote:"The city has never fallen"}]},{...f,evidence:[f.evidence[0]]}]},b)).toEqual([]);
 });
 it("rechecks new or changed primary sources and falls back to full review after deletion",()=>{
  const batches:AuditBatchInfo[]=[{index:0,units:1,sourceIds:["a"],labels:["A"],contextUnits:1,catalogOmitted:0},{index:1,units:1,sourceIds:["b"],labels:["B"],contextUnits:1,catalogOmitted:0}];
  const old=[{id:"a",version:"1"},{id:"b",version:"1"}];
  expect(changedAuditBatches(batches,[{id:"a",version:"2"},{id:"b",version:"1"}],old)).toEqual([0]);
  expect(changedAuditBatches(batches,old,old)).toEqual([]);
  expect(changedAuditBatches(batches,[{id:"a",version:"1"}],old)).toEqual([0,1]);
  expect(changedAuditBatches(batches,old)).toEqual([0,1]);
 });
});

describe("realm-aware chronology audit",()=>{
 const realm=(id:string):AuditData["realms"][number]=>({id,project_id:projectId,name:id,description:null,parent_realm_id:null,kind:"world"});
 const worlds=[realm("earth"),realm("annwn")];
 const anchor=storedAnchor(projectId,"earth","annwn",{leftYear:-2999,rightYear:0,rightYearsPerLeftYear:1});
 it("uses aligned rather than raw dates for participation",()=>{
  const entries=[lore("person",{realm_id:"earth",start_year:1980,end_year:2030}),lore("event",{type:"event",realm_id:"annwn",start_year:4982,end_year:4982})];
  const d=data({realms:worlds,entries,anchors:[anchor],relationships:[relation("r","person","event","participated_in")]});
  expect(quickWorldAudit(d).some(f=>f.title==="Participation outside active period")).toBe(false);
  expect(quickWorldAudit({...d,anchors:[]}).some(f=>f.title==="Participation dates cannot be compared")).toBe(true);
  expect(quickWorldAudit({...d,entries:[entries[0]!,{...entries[1]!,start_year:4700,end_year:4700}]}).some(f=>f.title==="Participation outside active period")).toBe(true);
 });
 it("includes realm anchors in continuity context without exposing hidden lore",()=>{
  const d=data({realms:worlds,anchors:[anchor],entries:[lore("a",{realm_id:"earth",start_year:1983}),lore("secret",{is_secret:true,realm_id:"annwn",summary:"hidden entry secret"})]});
  const sources=auditSources(d,"continuity",false);
  expect(sources.find(s=>s.id==="realm:earth")?.text).toContain("Saved temporal anchors");
  expect(sources.find(s=>s.id==="lore:a")?.text).toContain("local calendar");
  expect(JSON.stringify(sources)).not.toContain("hidden entry secret");
 });
});
