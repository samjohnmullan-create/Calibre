import {PersonalityHistory} from "./PersonalityHistory";
import type {Property} from "@/lib/ek/api";
import {Textarea} from "@/components/ui/textarea";
import {Button} from "@/components/ui/button";
import type {DeepEntry} from "@/lib/ek/deep-dive";
import {loreFact} from "@/lib/ek/visual-lore";
import {PERSONALITY_FIELDS,readPersonality,writePersonality,personalityBaseline} from "@/lib/ek/character-personality";
export function CharacterPersonality({properties,type,readOnly,onChange,entries=[]}:{properties:Property[];type:string;readOnly:boolean;onChange:(p:Property[])=>void;entries?:DeepEntry[]}){
 const count=readPersonality(properties).length;
 return <div className="space-y-3 min-w-0">
 <p className="text-xs text-muted-foreground">Record the individual’s personality here once. Species tendencies are optional references, not automatically personal beliefs. Dated changes can be recorded below.</p>
 <p className="text-xs text-muted-foreground">{count} of {PERSONALITY_FIELDS.length} traits recorded</p>
 <div className="grid gap-3 md:grid-cols-2">{PERSONALITY_FIELDS.map(f=>{
 const value=loreFact(properties,f.key);
 const baseline=personalityBaseline(properties,f.key,entries);
 return <div key={f.key} className="min-w-0 space-y-1 text-sm"><label className="block space-y-1"><span className="font-medium">{f.label}</span>{readOnly?<p className="whitespace-pre-wrap break-words text-muted-foreground">{value||"Not specified"}</p>:<Textarea value={value} rows={3} maxLength={Math.max(1200,value.length)} placeholder={f.hint} onChange={e=>onChange(writePersonality(properties,f.key,e.target.value,type))}/>}</label>{baseline&&<div className="space-y-1 rounded border p-2 text-xs text-muted-foreground"><p>Species tendency · {baseline.source}</p><p className="whitespace-pre-wrap break-words">{baseline.value}</p>{!readOnly&&baseline.value.length<=1200&&<Button type="button" size="sm" variant="ghost" onClick={()=>onChange(writePersonality(properties,f.key,baseline.value,type))}>Use for this character</Button>}</div>}</div>;
 })}</div><PersonalityHistory properties={properties} readOnly={readOnly} onChange={onChange}/></div>;
}
