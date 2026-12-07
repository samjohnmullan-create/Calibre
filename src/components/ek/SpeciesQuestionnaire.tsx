import {useMemo,useState} from "react";
import {isPopulationTrait} from "@/lib/ek/species-group-draft";
import type {Property} from "@/lib/ek/api";
import {loreFact,setLoreFact} from "@/lib/ek/visual-lore";
import {SPECIES_BODY_PLAN,SPECIES_QUESTIONNAIRE,readSpeciesRules,setSpeciesRule,speciesRuleSummary,type TraitRule,type SpeciesQuestion} from "@/lib/ek/species-questionnaire";
import {Button} from "@/components/ui/button";
import {SparkIcon} from "./SparkIcon";
import {speciesSectionReviewArea,type ReviewArea} from "@/lib/ek/review-extras";
import {Input} from "@/components/ui/input";
import {Textarea} from "@/components/ui/textarea";
import {cn} from "@/lib/utils";
import {anatomyTraitIrrelevant,setSpeciesTraitScope,speciesGroupAccess,speciesChoiceEnvelope,speciesTraitBoundary,speciesChoiceValues,readRaces,groupTraitIssue,setSpeciesButtonChoices,setGroupButtonChoices,effectiveGroupRule,groupTraitValueAllowed,groupTraitRuleAllowed,TRAIT_SCOPES,type TraitScope,type SpeciesGroupKind} from "@/lib/ek/species-races";

function RuleEditor({question,rule,value,onSave,onCancel,parentBoundary}:{question:SpeciesQuestion;rule?:TraitRule;value:string;parentBoundary?:TraitRule;onSave:(r:TraitRule|null)=>void;onCancel:()=>void}){
 const [mode,setMode]=useState<"fixed"|"open"|TraitRule["mode"]>(rule?.mode==="choice"&&!rule.options.length?"open":rule?.mode??"fixed");
 const [options,setOptions]=useState(rule?.mode==="choice"?rule.options.join("\n"):value.split(",").map(x=>x.trim()).filter(Boolean).join("\n"));
 const [newOption,setNewOption]=useState("");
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
  if(mode==="open")return onSave({mode:"choice",options:[]});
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
 const allowed=[...new Set(options.split(/\n|,/).map(x=>x.trim()).filter(Boolean))];
 function toggleOption(option:string){
  const next=allowed.includes(option)?allowed.filter(value=>value!==option):[...allowed,option];
  setOptions(next.join("\n"));
  if(!next.includes(defaultValue))setDefault("");
 }
 return <div className="rounded-md border bg-muted/20 p-3 space-y-2">
  <label className="block text-xs font-medium">Trait behaviour<select className="mt-1 w-full rounded border bg-background p-2 text-sm" value={mode} onChange={e=>setMode(e.target.value as typeof mode)}>{parentBoundary?.mode==="range"?<><option value="fixed">Inherit species range</option><option value="range">Narrow range</option></>:<><option value="fixed">Fixed · inherit recorded value</option><option value="open">Open variation · no fixed individual value</option><option value="choice">Variable · character chooses</option><option value="range">Range · minimum and maximum</option><option value="conditional">Conditional · sex or life stage</option></>}</select></label>
  {mode==="open"&&<p className="text-xs text-muted-foreground">Keep the species or group description as population context. Individuals choose their own value; no inherited default or restricted choice list is imposed.</p>}
  {mode==="choice"&&<>
   <p className="text-xs font-medium">Allowed choices</p>
   <OptionButtons options={[...new Set([...(question.options??[]),...allowed])]} selected={allowed} onSelect={toggleOption}/>
   <div className="flex gap-2">
    <Input aria-label="Custom allowed choice" value={newOption} onChange={e=>setNewOption(e.target.value)}/>
    <Button type="button" variant="outline" disabled={!newOption.trim()||allowed.includes(newOption.trim())} onClick={()=>{toggleOption(newOption.trim());setNewOption("");}}>Add choice</Button>
   </div>
   <label className="block text-xs">Default (optional)
    <select className="mt-1 w-full rounded border bg-background p-2 text-sm" value={defaultValue} onChange={e=>setDefault(e.target.value)}>
     <option value="">Character chooses</option>
     {allowed.map(option=><option key={option}>{option}</option>)}
    </select>
   </label>
  </>}
  {mode==="range"&&<div className="grid grid-cols-2 gap-2">{[{name:"Minimum",value:min,set:setMin},{name:"Maximum",value:max,set:setMax},{name:"Typical (optional)",value:typical,set:setTypical},{name:"Unit",value:unit,set:setUnit}].map(f=><label key={f.name} className="text-xs">{f.name}<Input type={f.name==="Unit"?"text":"number"} value={f.value} readOnly={f.name==="Unit"&&parentBoundary?.mode==="range"} onChange={e=>f.set(e.target.value)}/></label>)}</div>}
  {mode==="conditional"&&<div className="space-y-2"><p className="text-xs text-muted-foreground">Rules match the character’s recorded sex or life stage. If more than one matches, the last matching rule takes precedence.</p>{conditions.map((c,i)=><div key={i} className="space-y-1 rounded border p-2"><select aria-label="Condition field" className="w-full rounded border bg-background p-2 text-xs" value={c.field} onChange={e=>setConditions(old=>old.map((x,j)=>j===i?{...x,field:e.target.value as typeof c.field}:x))}><option>Sex</option><option>Life stage</option></select><Input aria-label="When value equals" placeholder="Female, Adult, or custom" value={c.equals} onChange={e=>setConditions(old=>old.map((x,j)=>j===i?{...x,equals:e.target.value}:x))}/><Input aria-label="Inherited trait value" placeholder="Inherited value" value={c.value} onChange={e=>setConditions(old=>old.map((x,j)=>j===i?{...x,value:e.target.value}:x))}/><Button variant="ghost" size="sm" type="button" onClick={()=>setConditions(old=>old.filter((_,j)=>j!==i))}>Remove condition</Button></div>)}<Button variant="outline" size="sm" type="button" onClick={()=>setConditions(old=>[...old,{field:"Sex",equals:"",value:""}])}>+ Condition</Button></div>}
  {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
  <div className="flex gap-2"><Button size="sm" type="button" onClick={apply}>Apply rule</Button><Button size="sm" variant="ghost" type="button" onClick={onCancel}>Cancel</Button></div>
 </div>;
}
function OptionButtons({options,selected,onSelect,readOnly=false}:{options:readonly string[];selected:readonly string[];onSelect:(option:string)=>void;readOnly?:boolean}){
 return <div className="flex flex-wrap gap-1.5">
  {options.map(option=><Button key={option} type="button" size="sm" variant="outline"
   className={cn("h-auto min-h-10 whitespace-normal px-3 py-1.5",selected.includes(option)&&"border-primary bg-primary/15")}
   aria-pressed={selected.includes(option)} disabled={readOnly} onClick={()=>onSelect(option)}>{option}</Button>)}
 </div>;
}

function QuestionValue({question,value,onChange,readOnly,restricted=false}:{question:SpeciesQuestion;value:string;onChange:(value:string)=>void;readOnly:boolean;restricted?:boolean}){
 const [custom,setCustom]=useState("");
 const [showCustom,setShowCustom]=useState(false);
 const [unitDraft,setUnitDraft]=useState("");
 const options=question.options??[];
 const selected=question.multi?value.split(",").map(item=>item.trim()).filter(Boolean):(value?[value]:[]);
 const hasOtherValue=selected.some(option=>!options.includes(option));
 const numeric=!!(question.count||question.units);
 const parsed=value.match(/^(\d+(?:\.\d+)?)\s*([a-z]+)?$/i);
 const numericValue=!!parsed&&(question.count?!parsed[2]&&/^\d+$/.test(parsed[1]):!parsed[2]||!!question.units?.includes(parsed[2]));
 const unit=(numericValue&&parsed?.[2])||unitDraft||question.units?.[0]||"";
 const toggle=(option:string)=>{
  if(!question.multi){onChange(value===option?"":option);return;}
  const next=selected.includes(option)?selected.filter(item=>item!==option):
   option==="None"||option==="Absent"?[option]:[...selected.filter(item=>item!=="None"&&item!=="Absent"),option];
  onChange(next.join(", "));
 };

 return <div className="space-y-2" role="group" aria-label={question.key}>
  {options.length>0&&<OptionButtons options={restricted?options:readOnly?selected:[...new Set([...options,...selected])]} selected={selected} onSelect={toggle} readOnly={readOnly}/>}
  {numeric&&!readOnly&&<div className="flex gap-2">
   <Input aria-label={question.key} type="number" min={0} step={question.count?1:"any"}
    value={numericValue?parsed?.[1]??"":""} onChange={event=>{
     const input=event.currentTarget;
     if(input.validity.badInput||input.validity.rangeUnderflow||input.validity.stepMismatch)return;
     if(input.value||numericValue)onChange(input.value?(input.value+" "+unit).trim():"");
    }}/>
   {question.units&&<select aria-label={question.key+" unit"} className="rounded border bg-background px-2" value={unit}
    onChange={event=>{const nextUnit=event.target.value;setUnitDraft(nextUnit);if(numericValue&&parsed)onChange(parsed[1]+" "+nextUnit);}}>
    {question.units.map(option=><option key={option}>{option}</option>)}
   </select>}
  </div>}
  {readOnly&&numeric&&value&&<p className="text-sm">{value}</p>}
  {!readOnly&&!restricted&&(options.length>0||numeric)&&<div className="space-y-2">
   {numeric&&value&&!numericValue&&<p className="break-words text-sm">{value}</p>}
   <Button type="button" size="sm" variant="ghost" aria-expanded={showCustom} onClick={()=>{setCustom(question.multi?"":value);setShowCustom(!showCustom);}}>
    {options.length?hasOtherValue&&!question.multi?"Edit custom option":"Add custom option":"Enter custom value"}
   </Button>
   {showCustom&&<div className="flex flex-wrap gap-2">
    <Input className="min-w-32 flex-1" aria-label={question.key+" custom value"} value={custom} onChange={e=>setCustom(e.target.value)}/>
    <Button type="button" size="sm" variant="outline" disabled={question.multi&&!custom.split(",").some(item=>item.trim())}
     onClick={()=>{
      const next=question.multi?[...new Set([...selected,...custom.split(",").map(item=>item.trim()).filter(Boolean)])].join(", "):custom.trim();
      onChange(next);setShowCustom(false);
     }}>Apply</Button>
   </div>}
  </div>}
  {!restricted&&!numeric&&!options.length&&<Textarea aria-label={question.key} rows={2} value={value} readOnly={readOnly} placeholder={question.hint} onChange={e=>onChange(e.target.value)}/>}
 </div>;
}

export function SpeciesQuestionnaire({properties,onChange,readOnly=false,parent,traitKeys,groupKind="lineage",onReviewSection}:{
 properties:Property[];
 onChange:(properties:Property[])=>void;
 readOnly?:boolean;
 parent?:Property[];
 traitKeys?:ReadonlySet<string>;
 groupKind?:SpeciesGroupKind;
 onReviewSection?:(area:ReviewArea)=>void;
}){
 const [expanded,setExpanded]=useState<string[]>([]);
 const [editing,setEditing]=useState("");
 const [showAll,setShowAll]=useState(false);
 const [editingScope,setEditingScope]=useState("");
 const [error,setError]=useState("");
 const access=useMemo(()=>speciesGroupAccess(parent??properties),[parent,properties]);
 const rules=readSpeciesRules(properties);
 const parentRules=readSpeciesRules(parent);
 const fact=(key:string)=>(loreFact(properties,key)||loreFact(parent,key)).toLowerCase();
 const isFilled=(key:string)=>!!(loreFact(properties,key)||rules[key]||loreFact(properties,key+" notes"));
 function visible(question:SpeciesQuestion){
  const key=question.key;
  if(traitKeys)return traitKeys.has(key);
  if(showAll||isFilled(key))return true;
  return !anatomyTraitIrrelevant(key,fact);
 }
 function renderQuestion(question:SpeciesQuestion){
  const {key}=question;
  const value=loreFact(properties,key),rule=parent?effectiveGroupRule(parent,properties,key):rules[key],notesKey=key+" notes";
  const inherited=loreFact(parent,key),parentRule=parentRules[key];
  const choices=parent?speciesChoiceEnvelope(parent,key):undefined;
  const boundary=parent?speciesTraitBoundary(parent,key):undefined;
  const selectedRule=rule?.mode==="choice"&&rule.options.length?rule.options:undefined;
  const selected=selectedRule??speciesChoiceValues(value);
  const invalid=!!parent&&(!!rule&&!groupTraitRuleAllowed(parent,key,rule)||!rule&&!!value&&!groupTraitValueAllowed(parent,key,value));
  const discrete=!!question.options?.length||choices!==undefined||rule?.mode==="choice"&&!!rule.options.length;
  const editableChoices=parent?choices??[]:[...new Set([...(question.options??[]),...(selectedRule??[])])];
  const choiceValue=selected.filter(v=>!parent||editableChoices.some(o=>o.toLowerCase()===v.toLowerCase())).map(v=>editableChoices.find(o=>o.toLowerCase()===v.toLowerCase())??v).join(", ");
  const selectionQuestion={...question,options:editableChoices,multi:!!(question.multi||isPopulationTrait(key)||parentRule?.mode==="choice"||rule?.mode==="choice")};
  const notes=loreFact(properties,notesKey);
  const scope=access.scope(key);
  const groupBlocked=!!parent&&(!access.canAddDifference(key,groupKind)||boundary?.mode==="conditional");
  const fieldReadOnly=readOnly||groupBlocked;
  const affectedGroups=!parent?readRaces(properties).filter(g=>(loreFact(g.properties,key)||readSpeciesRules(g.properties)[key])&&groupTraitIssue(properties,g,key)):[];
  const hasNotes=key!=="Reproductive anatomy"&&!key.endsWith(" notes")&&(question.options||question.count||question.units||notes);
  return <div key={key} className="space-y-2">
   <div className="flex flex-wrap items-center justify-between gap-1">
    <h4 className="text-sm font-semibold">{key}</h4>
    {!parent&&!readOnly&&<Button type="button" size="sm" variant="ghost" aria-label={key+" group access"}
      aria-expanded={editingScope===key} onClick={()=>setEditingScope(editingScope===key?"":key)}>
      {TRAIT_SCOPES.find(option=>option.value===scope)?.label}
    </Button>}
   </div>
   {!parent&&!readOnly&&editingScope===key&&<label className="block text-xs">
    Who can change this species trait?
    <select className="mt-1 min-h-10 w-full rounded border bg-background px-2 text-sm" value={scope} onChange={e=>{
     onChange(setSpeciesTraitScope(properties,key,e.target.value as TraitScope));setEditingScope("");
    }}>
     {TRAIT_SCOPES.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
   </label>}
   <p className="text-xs text-muted-foreground">{question.hint}</p>
   {parent&&(inherited||parentRule)&&<p className="rounded bg-muted p-2 text-xs break-words">Species context · {[inherited,parentRule&&speciesRuleSummary(parentRule)].filter(Boolean).join(" · ")}</p>}
   {groupBlocked&&<p className="text-xs font-medium text-muted-foreground">{boundary?.mode==="conditional"?"Inherited conditional rule — edit at species level.":"Not available for this group under the species definition."}</p>}
   {!!affectedGroups.length&&<p className="rounded border border-destructive/40 p-2 text-xs text-destructive break-words">{affectedGroups.length} saved population {affectedGroups.length===1?"difference needs":"differences need"} reconciliation: {affectedGroups.map(g=>g.name).join(", ")}. Their original values are retained but not inherited.</p>}
   {invalid&&<p className="rounded border border-destructive/40 p-2 text-xs text-destructive break-words">Saved difference is outside the species definition and is not inherited. Recorded: {rule?speciesRuleSummary(rule):value}. Choose permitted values or restore inheritance.</p>}
   {parent&&choices!==undefined&&!groupBlocked&&<p className="text-xs text-muted-foreground">{selected.length&&!invalid?"Group subset · "+selected.length+" selected":"Inherits species choices until a subset is selected"} · {choices.length} permitted</p>}
   {parent&&boundary?.mode==="range"?<p className="rounded bg-muted p-2 text-xs">Permitted range: {boundary.min}–{boundary.max} {boundary.unit}. Use the range editor below to narrow it.</p>:parent&&boundary?.mode==="conditional"?null:discrete?<QuestionValue question={selectionQuestion} value={choiceValue} restricted={!!parent} readOnly={fieldReadOnly||!parent&&(rule?.mode==="range"||rule?.mode==="conditional")} onChange={next=>{
    try{setError("");onChange(parent?setGroupButtonChoices(parent,properties,question,next):setSpeciesButtonChoices(properties,question,next));}catch(e){setError((e as Error).message);}
   }}/>:<QuestionValue question={question} value={value} readOnly={fieldReadOnly} onChange={next=>{if(parent&&!groupTraitValueAllowed(parent,key,next)){setError("Value is outside the species definition.");return;}setError("");let updated=setLoreFact(properties,key,next);if(!value&&next.trim()&&!rule&&question.rule!==false&&isPopulationTrait(key))updated=setSpeciesRule(updated,key,{mode:"choice",options:[]});onChange(updated);}}/>}
   {hasNotes&&(!fieldReadOnly||notes)&&<details className="text-xs">
    <summary className="w-fit cursor-pointer py-1 text-muted-foreground">{notes?"Notes":"Add notes"}</summary>
    <Textarea rows={2} aria-label={notesKey} value={notes} readOnly={fieldReadOnly} onChange={e=>onChange(setLoreFact(properties,notesKey,e.target.value))}/>
   </details>}
   {rule&&!invalid&&<p className="rounded bg-muted p-2 text-xs break-words">{speciesRuleSummary(rule)}. {parent?"Applies only to this group.":"These choices define what groups and individuals may inherit."}</p>}
   {!fieldReadOnly&&(!parent||boundary?.mode==="range"||choices!==undefined&&choices.length>0)&&(question.rule!==false||rule)&&<Button type="button" variant="ghost" size="sm" className="text-xs" aria-expanded={editing===key}
    onClick={()=>setEditing(editing===key?"":key)}>{parent?boundary?.mode==="range"?"Narrow measurement range":"Choose default (optional)":"How this trait varies"}</Button>}
   {!fieldReadOnly&&editing===key&&(parent&&choices!==undefined?<label className="block text-xs">Default within this group (optional)<select className="mt-1 w-full rounded border bg-background p-2 text-sm" value={rule?.mode==="choice"?rule.defaultValue??"":""} onChange={e=>{
    const allowed=selected.filter(v=>choices.includes(v));if(!allowed.length)return;
    onChange(setSpeciesRule(properties,key,{mode:"choice",options:allowed,...(allowed.includes(e.target.value)?{defaultValue:e.target.value}:{})}));setEditing("");
   }}><option value="">Character chooses</option>{selected.filter(v=>choices.includes(v)).map(v=><option key={v}>{v}</option>)}</select></label>:<RuleEditor key={key} question={question} rule={parent&&boundary?.mode==="range"?(rule?.mode==="range"&&groupTraitRuleAllowed(parent,key,rule)?rule:boundary):rule} value={value} parentBoundary={parent?boundary:undefined} onCancel={()=>setEditing("")}
    onSave={next=>{if(parent&&next&&!groupTraitRuleAllowed(parent,key,next)){setError("Group range must stay inside the species range with the same unit.");return;}setError("");let updated=parent&&!next?setLoreFact(properties,key,""):properties;if(!parent&&next?.mode==="choice"&&next.options.length)updated=setLoreFact(updated,key,next.options.join(", "));if(!parent&&next?.mode==="choice"&&!next.options.length&&question.options?.length&&value){setError("Clear the selected species buttons before enabling open variation.");return;}onChange(setSpeciesRule(updated,key,next));setEditing("");}}/>)} 
   {!readOnly&&parent&&isFilled(key)&&<Button type="button" variant="ghost" size="sm" onClick={()=>{
    const cleared=setLoreFact(setLoreFact(properties,key,""),notesKey,"");
    onChange(setSpeciesRule(cleared,key,null));
   }}>Inherit species choices / clear difference</Button>}
  </div>;
 }

 const knownKeys=new Set(SPECIES_QUESTIONNAIRE.flatMap(section=>section.questions.map(question=>question.key)));
 const otherTraits=traitKeys?[...traitKeys].filter(key=>!knownKeys.has(key)):[];

 return <section className={cn("space-y-3",!parent&&"rounded-xl border bg-card p-4")} aria-label={parent?"Group differences":"Species creator"}>
  {!parent&&<>
   <h2 className="font-display text-2xl">Species creator</h2>
   {!readOnly&&<p className="text-sm text-muted-foreground">Tap the label beside a trait to choose which groups can change it. Species-only traits are shared by every race and subspecies. Select every permitted appearance option here. Groups can select only a subset of these options. Add custom possibilities at species level. A default is optional; ranges and conditional rules remain available.</p>}
   <label className="flex min-h-10 w-fit items-center gap-2 text-sm"><input type="checkbox" checked={showAll} onChange={e=>setShowAll(e.target.checked)}/>Show all fields</label>
   <details className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-medium">Body plan</summary><div className="mt-3">{renderQuestion(SPECIES_BODY_PLAN)}{!readOnly&&onReviewSection&&<Button type="button" variant="outline" size="sm" className="mt-3 min-h-10" onClick={()=>onReviewSection("species-body-plan")}><SparkIcon className="mr-1 size-4"/>Review body plan</Button>}</div></details>
  </>}
  {error&&<p role="alert" className="text-sm text-destructive break-words">{error}</p>}
  {SPECIES_QUESTIONNAIRE.map(section=>{
   const questions=section.questions.filter(q=>(parent||q!==SPECIES_BODY_PLAN)&&visible(q));
   if(!questions.length)return null;
   const filled=questions.filter(q=>isFilled(q.key)).length;
   const open=expanded.includes(section.id);
   return <div key={section.id} className="rounded-lg border">
    <button type="button" className="flex min-h-11 w-full items-center justify-between gap-2 p-3 text-left text-sm font-medium" aria-expanded={open}
      onClick={()=>setExpanded(old=>open?old.filter(id=>id!==section.id):[...old,section.id])}>
      <span>{section.title}</span><span className="text-xs text-muted-foreground">{filled}/{questions.length} · {open?"−":"+"}</span>
     </button>
    {open&&<div className="space-y-5 divide-y border-t p-3 [&>div+div]:pt-4">{!parent&&!readOnly&&onReviewSection&&<Button type="button" size="sm" variant="outline" className="min-h-10 whitespace-normal" onClick={()=>onReviewSection(speciesSectionReviewArea(section.id))}><SparkIcon className="mr-1 size-4"/>Review {section.title} with Spark</Button>}{questions.map(renderQuestion)}</div>}
   </div>;
  })}
  {!!otherTraits.length&&<details className="rounded-lg border p-3">
   <summary className="cursor-pointer text-sm font-medium">Other saved differences</summary>
   <div className="mt-3 space-y-4">{otherTraits.map(key=>renderQuestion({key,hint:"Custom lineage trait"}))}</div>
  </details>}
 </section>;
}
