import {PersonalityHistory} from "./PersonalityHistory";
import type {Property} from "@/lib/ek/api";
import {Textarea} from "@/components/ui/textarea";
import {loreFact} from "@/lib/ek/visual-lore";
import {PERSONALITY_FIELDS,readPersonality,writePersonality} from "@/lib/ek/character-personality";
export function CharacterPersonality({properties,type,readOnly,onChange}:{properties:Property[];type:string;readOnly:boolean;onChange:(p:Property[])=>void}){
 const count=readPersonality(properties).length;
 return <div className="space-y-3 min-w-0">
 <p className="text-xs text-muted-foreground">Build a consistent personality using existing character details and Mind &amp; motivations fields. These describe the current character; dated knowledge and experiences belong in History &amp; lore.</p>
 <p className="text-xs text-muted-foreground">{count} of {PERSONALITY_FIELDS.length} traits recorded</p>
 <div className="grid gap-3 md:grid-cols-2">{PERSONALITY_FIELDS.map(f=>{
 const value=loreFact(properties,f.key);
 return <label key={f.key} className="block min-w-0 space-y-1 text-sm"><span className="font-medium">{f.label}</span>{readOnly?<p className="whitespace-pre-wrap break-words text-muted-foreground">{value||"Not specified"}</p>:<Textarea value={value} rows={3} maxLength={1200} placeholder={f.hint} onChange={e=>onChange(writePersonality(properties,f.key,e.target.value,type))}/>}</label>;
 })}</div><PersonalityHistory properties={properties} readOnly={readOnly} onChange={onChange}/></div>;
}
