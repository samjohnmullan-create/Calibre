import type {Property} from "@/lib/ek/api";
import {readIngredientProfile,readHarvestParts,type IngredientProfile} from "@/lib/ek/ingredient-profile";
import {materialSummary} from "@/lib/ek/ingredient-catalogue";

function ProfileFacts({profile}:{profile:IngredientProfile|null}){
 if(!profile)return <p className="text-xs text-muted-foreground">No ingredient profile recorded.</p>;
 const material=materialSummary(profile);
 return <div className="space-y-2">
  {material.length>0&&<p className="text-xs text-muted-foreground">{material.join(" · ")}</p>}
  {profile.attributes.map(a=><div key={a.label} className="space-y-1"><div className="flex justify-between gap-2 text-xs"><span className="break-words">{a.label}</span><span className="shrink-0 tabular-nums">{a.value}/100</span></div><div className="h-1.5 rounded bg-muted overflow-hidden"><div className="h-full bg-primary/70" style={{width:a.value+"%"}}/></div></div>)}
  {!profile.attributes.length&&<p className="text-xs text-muted-foreground">No direct scores defined.</p>}
  {profile.modifiers.map(m=><p key={m.label} className="text-xs">{m.label} · {m.kind} {m.percent}%</p>)}
  {!!profile.reactions?.length&&<p className="text-xs text-muted-foreground">{profile.reactions.length} conditional {profile.reactions.length===1?"reaction":"reactions"}</p>}
 </div>;
}
export function IngredientLoreSummary({properties,includeParts=true}:{properties:Property[];includeParts?:boolean}){
 const profile=readIngredientProfile(properties),parts=includeParts?readHarvestParts(properties):[];
 return <section className="rounded-lg border p-3 space-y-3" aria-label="Recorded fictional ingredient properties">
  <h3 className="font-medium text-sm">Recorded fictional properties</h3>
  <p className="text-xs text-muted-foreground">Read directly from the same ingredient profiles used by Alchemist. No new values are entered here.</p>
  <ProfileFacts profile={profile}/>
  {!!parts.length&&<div className="space-y-2"><h4 className="text-xs font-medium">Harvestable components · {parts.length}</h4>{parts.map(part=><details key={part.id} className="rounded border p-2"><summary className="cursor-pointer text-sm font-medium break-words">{part.name} · {part.profile.attributes.length} scored properties</summary><div className="mt-2 space-y-2">{part.season&&<p className="text-xs text-muted-foreground">{part.season}</p>}{part.description&&<p className="text-xs whitespace-pre-wrap break-words">{part.description}</p>}<ProfileFacts profile={part.profile}/></div></details>)}</div>}
 </section>;
}
