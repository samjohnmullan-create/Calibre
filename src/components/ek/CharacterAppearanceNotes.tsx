import type {Property} from "@/lib/ek/api";
import {identityValue,setIdentityValue,supplementalAppearanceFields} from "@/lib/ek/character-identity";
import {Textarea} from "@/components/ui/textarea";

export function CharacterAppearanceNotes({properties,readOnly,onChange}:{properties:Property[];readOnly:boolean;onChange:(p:Property[])=>void}){
 return <div className="space-y-3">
  <p className="text-xs text-muted-foreground">Optional descriptive nuance not covered by the existing physical attributes. Do not repeat recorded measurements, colours or other traits. These notes also appear in the artwork reference sheet.</p>
  <div className="grid gap-3 sm:grid-cols-2">{supplementalAppearanceFields.map(field=>{
   const value=identityValue(properties,field.key);
   if(readOnly&&!value)return null;
   return <label key={field.key} className="block space-y-1 text-sm"><span className="font-medium">Additional {field.label.toLowerCase()} detail</span>{readOnly?<p className="whitespace-pre-wrap break-words text-muted-foreground">{value}</p>:<Textarea rows={3} maxLength={Math.max(500,value.length)} value={value} onChange={e=>onChange(setIdentityValue(properties,field.key,e.target.value))}/>}</label>;
  })}</div>
  {readOnly&&!supplementalAppearanceFields.some(f=>identityValue(properties,f.key))&&<p className="text-xs text-muted-foreground">No additional appearance notes recorded.</p>}
  <p className="text-xs"><a href="#anatomical-markings" className="text-primary underline">Manage individual markings and injuries</a> · <a href="#identity" className="text-primary underline">View artwork references</a></p>
 </div>;
}
