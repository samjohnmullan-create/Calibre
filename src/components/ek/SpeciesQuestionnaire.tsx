import {useState} from "react";
import type {Property} from "@/lib/ek/api";
import {loreFact,setLoreFact} from "@/lib/ek/visual-lore";
import {SPECIES_QUESTIONNAIRE,readSpeciesRules,setSpeciesRule,speciesRuleSummary,type TraitRule,type SpeciesQuestion} from "@/lib/ek/species-questionnaire";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Textarea} from "@/components/ui/textarea";
import {cn} from "@/lib/utils";

function RuleEditor({question,rule,value,onSave,onCancel}:{question:SpeciesQuestion;rule?:TraitRule;value:string;onSave:(r:TraitRule|null)=>void;onCancel:()=>void}){
 const [mode,setMode]=useState<"fixed"|TraitRule["mode"]>(rule?.mode??"fixed");
 const [options,setOptions]=useState(rule?.mode==="choice"?rule.options.join("\n"):value.split(",").map(x=>x.trim()).filter(Boolean).join("\n"));
 const [defaultValue,setDefault]=useState(rule?.mode==="choice"?rule.defaultValue??"":"");
 const [min,setMin]=useState(rule?.mode==="range"?String(rule.min):"");
 const [max,setMax]=useState(rule?.mode==="range"?String(rule.max):"");
 const [typical,setTypical]=useState(rule?.mode==="range"&&rule.typical!==undefined?String(rule.typical):"");
 const [unit,setUnit]=useState(rule?.mode==="range"?rule.unit:"");
 const [conditions,setConditions]=useState<{field:"Sex"|"Life stage";equals:string;value:string}[]>(rule?.mode==="conditional"?rule.conditions:[{field:"Sex",equals:"",value:""}]);
 const [error,setError]=useState("");
 function apply(){
  setError("");
  if(mode==="fixed")return onSave(null);
  if(mode==="choice"){
   const choices=[...new Set(options.split(/\n|,/).map(x=>x.trim()).filter(Boolean))];
   if(!choices.length||defaultValue.trim()&&!choices.includes(defaultValue.trim()))return setError("Enter choices and an optional default matching one choice exactly.");
   return onSave({mode,options:choices,...(defaultValue.trim()?{defaultValue:defaultValue.trim()}:{})});
  }
  if(mode==="range"){
   const lo=Number(min),hi=Number(max),t=Number(typical);
   if(!min.trim()||!max.trim()||!Number.isFinite(lo)||!Number.isFinite(hi)||lo>hi||(typical.trim()&&(!Number.isFinite(t)||t<lo||t>hi)))return setError("Enter a valid minimum and maximum; typical must be within the range.");
   return onSave({mode,min:lo,max:hi,unit:unit.trim(),...(typical.trim()?{typical:t}:{})});
  }
  if(!conditions.length||conditions.some(c=>!c.equals.trim()||!c.value.trim()))return setError("Complete every condition or remove the unused row.");
  if(new Set(conditions.map(c=>c.field+":"+c.equals.trim().toLowerCase())).size!==conditions.length)return setError("Use one rule for each matching sex or life stage.");
  onSave({mode,conditions:conditions.map(c=>({...c,equals:c.equals.trim(),value:c.value.trim()}))});
 }
 return <div className="rounded-md border bg-muted/20 p-3 space-y-2">
  <label className="block text-xs font-medium">Trait behaviour<select className="mt-1 w-full rounded border bg-background p-2 text-sm" value={mode} onChange={e=>setMode(e.target.value as typeof mode)}><option value="fixed">Fixed · inherit recorded value</option><option value="choice">Variable · character chooses</option><option value="range">Range · minimum and maximum</option><option value="conditional">Conditional · sex or life stage</option></select></label>
  {mode==="choice"&&<><label className="block text-xs">Allowed choices (one per line)<Textarea value={options} onChange={e=>setOptions(e.target.value)} rows={3}/></label><label className="block text-xs">Default (optional)<Input value={defaultValue} onChange={e=>setDefault(e.target.value)} placeholder="Leave blank for character choice"/></label></>}
  {mode==="range"&&<div className="grid grid-cols-2 gap-2">{[{name:"Minimum",value:min,set:setMin},{name:"Maximum",value:max,set:setMax},{name:"Typical (optional)",value:typical,set:setTypical},{name:"Unit",value:unit,set:setUnit}].map(f=><label key={f.name} className="text-xs">{f.name}<Input type={f.name==="Unit"?"text":"number"} value={f.value} onChange={e=>f.set(e.target.value)}/></label>)}</div>}
  {mode==="conditional"&&<div className="space-y-2"><p className="text-xs text-muted-foreground">Rules match the character’s recorded sex or life stage. If more than one matches, the last matching rule takes precedence.</p>{conditions.map((c,i)=><div key={i} className="space-y-1 rounded border p-2"><select aria-label="Condition field" className="w-full rounded border bg-background p-2 text-xs" value={c.field} onChange={e=>setConditions(old=>old.map((x,j)=>j===i?{...x,field:e.target.value as typeof c.field}:x))}><option>Sex</option><option>Life stage</option></select><Input aria-label="When value equals" placeholder="Female, Adult, or custom" value={c.equals} onChange={e=>setConditions(old=>old.map((x,j)=>j===i?{...x,equals:e.target.value}:x))}/><Input aria-label="Inherited trait value" placeholder="Inherited value" value={c.value} onChange={e=>setConditions(old=>old.map((x,j)=>j===i?{...x,value:e.target.value}:x))}/><Button variant="ghost" size="sm" type="button" onClick={()=>setConditions(old=>old.filter((_,j)=>j!==i))}>Remove condition</Button></div>)}<Button variant="outline" size="sm" type="button" onClick={()=>setConditions(old=>[...old,{field:"Sex",equals:"",value:""}])}>+ Condition</Button></div>}
  {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
  <div className="flex gap-2"><Button size="sm" type="button" onClick={apply}>Apply rule</Button><Button size="sm" variant="ghost" type="button" onClick={onCancel}>Cancel</Button></div>
 </div>;
}
export function SpeciesQuestionnaire({properties,onChange,readOnly=false}:{properties:Property[];onChange:(p:Property[])=>void;readOnly?:boolean}){
 const [expanded,setExpanded]=useState<string[]>(["classification"]);
 const [editing,setEditing]=useState("");
 const [custom,setCustom]=useState<Record<string,string>>({});
 const [showAll,setShowAll]=useState(false);
 const rules=readSpeciesRules(properties);
 const covering=loreFact(properties,"Covering").toLowerCase(),growth=loreFact(properties,"Hair growth").toLowerCase(),sex=loreFact(properties,"Sex system").toLowerCase();
 function visible(q:SpeciesQuestion){
  if(showAll||loreFact(properties,q.key)||rules[q.key])return true;
  if(growth==="none"&&["Hair","Hair texture","Hair length","Facial hair"].includes(q.key))return false;
  if(covering==="none"&&["Skin tone","Skin texture","Skin undertone","Covering thickness"].includes(q.key))return false;
  if(sex==="sexless"&&["Available sexes","Sex changes","Sexual dimorphism"].includes(q.key))return false;
  return true;
 }
 function set(key:string,value:string){onChange(setLoreFact(properties,key,value));}
 return <section className="rounded-xl border bg-card p-4 space-y-3" aria-label="Species creator">
 <h2 className="font-display text-2xl">Species creator</h2>
 <p className="text-xs text-muted-foreground">Define biology and appearance in any order. All fields are optional. Existing species values are retained; choose a trait rule where individuals vary. Body form is selected separately in the dossier.</p>
 <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={showAll} onChange={e=>setShowAll(e.target.checked)}/> Show all questions, including normally hidden ones</label>
 {SPECIES_QUESTIONNAIRE.map(section=>{const questions=section.questions.filter(visible),filled=questions.filter(q=>loreFact(properties,q.key)||rules[q.key]).length;return <div key={section.id} className="rounded-lg border">
  <button type="button" className="flex w-full items-center justify-between gap-2 p-3 text-left text-sm font-medium" aria-expanded={expanded.includes(section.id)} onClick={()=>setExpanded(old=>old.includes(section.id)?old.filter(x=>x!==section.id):[...old,section.id])}><span>{section.title}</span><span className="text-xs text-muted-foreground">{filled}/{questions.length} · {expanded.includes(section.id)?"−":"+"}</span></button>
  {expanded.includes(section.id)&&<div className="border-t p-3 space-y-4">{questions.map(question=>{
   const value=loreFact(properties,question.key),rule=rules[question.key],choices=value.split(",").map(x=>x.trim()).filter(Boolean);
   return <div key={question.key} className="space-y-1">
    <div className="flex items-center justify-between gap-2"><label className="text-sm font-medium" htmlFor={"species-"+question.key}>{question.key}</label>{!readOnly&&<Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={()=>setEditing(editing===question.key?"":question.key)}>{rule?.mode??"Fixed"} · rule</Button>}</div>
    <p className="text-xs text-muted-foreground">{question.hint}</p>
    {rule&&<p className="text-xs break-words rounded bg-muted p-2">{speciesRuleSummary(rule)}. The recorded species description below is reference context, not an individual default.</p>}
    {question.options&&<div className="flex flex-wrap gap-1">{[...new Set([...question.options,...choices])].map(option=><Button key={option} type="button" size="sm" variant="outline" className={cn("h-auto min-h-8 px-2 py-1 text-xs whitespace-normal",choices.includes(option)&&"border-primary bg-primary/15")} aria-pressed={choices.includes(option)} disabled={readOnly} onClick={()=>set(question.key,question.multi?(choices.includes(option)?choices.filter(x=>x!==option):[...choices,option]).join(", "):value===option?"":option)}>{option}</Button>)}</div>}
    {question.options?!readOnly&&<div className="flex gap-1"><Input id={"species-"+question.key} className="h-8 text-xs" value={custom[question.key]??""} placeholder="Custom value…" onChange={e=>setCustom(old=>({...old,[question.key]:e.target.value}))}/><Button type="button" size="sm" variant="outline" disabled={!custom[question.key]?.trim()} onClick={()=>{const v=custom[question.key].trim();set(question.key,question.multi?[...new Set([...choices,v])].join(", "):v);setCustom(old=>({...old,[question.key]:""}));}}>Add</Button></div>:<Textarea id={"species-"+question.key} rows={2} value={value} readOnly={readOnly} placeholder={question.hint} onChange={e=>set(question.key,e.target.value)}/>}
    {!readOnly&&editing===question.key&&<RuleEditor key={question.key} question={question} rule={rule} value={value} onCancel={()=>setEditing("")} onSave={r=>{onChange(setSpeciesRule(properties,question.key,r));setEditing("");}}/>}
   </div>;
  })}</div>}
 </div>;})}
 </section>;
}
