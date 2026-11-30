import {readMarkings} from "@/lib/ek/anatomical-markings";
import {readVisualDNALocks} from "@/lib/ek/visual-dna";
import { matchingSpeciesVisuals } from "@/lib/ek/species-visual-library";
import {useQuery} from "@tanstack/react-query";
import {supabase} from "@/integrations/supabase/client";
import {identityPaths} from "@/lib/ek/character-identity";
import {visualLoreContext,visualLoreFacts,selectedSpeciesId,speciesDefaultFacts,inheritedSpeciesFacts,isSpeciesTraitExcluded,loreFact,MAX_VISUAL_LORE_CHARS,type VisualLoreEntry} from "@/lib/ek/visual-lore";

export function GenerationIntelligence({projectId,entry}:{projectId:string;entry:VisualLoreEntry}){
  const speciesId=["character","ruler"].includes(entry.type??"")?selectedSpeciesId(entry.properties):"";
  const {data:species,isPending,isError}=useQuery({
    queryKey:["spark-visual-species",projectId,speciesId],
    enabled:!!speciesId,
    queryFn:async()=>{
      const {data,error}=await supabase.from("lore_entries").select("name,type,summary,properties,body_text").eq("project_id",projectId).eq("type","species").eq("id",speciesId).maybeSingle();
      if(error||!data)throw new Error("Species unavailable.");
      return data;
    },
    staleTime:0,
  });
  const waiting=!!speciesId&&isPending;
  const unavailable=!!speciesId&&isError;
  let profile="",problem="";
  if(!waiting&&!unavailable){try{profile=visualLoreContext(entry,species);}catch(e){problem=e instanceof Error?e.message:"Visual profile could not be compiled.";}}
  let extraction:{subject?:{sourceChars:number;retainedChars:number;passagesScanned:number;passagesRetained:number};species?:{sourceChars:number;retainedChars:number;passagesScanned:number;passagesRetained:number}|null}|undefined;
  if(profile){try{extraction=JSON.parse(profile.slice(profile.indexOf("\n")+1)).loreExtraction;}catch{/* profile preview remains available */}}
  const facts=visualLoreFacts(entry.properties),inherited=inheritedSpeciesFacts(entry.properties,species);
  const overrides=speciesDefaultFacts(species,entry.properties).filter(p=>isSpeciesTraitExcluded(entry.properties,p.key)||!!loreFact(entry.properties,p.key));
  const pins=identityPaths(entry.properties).length;
  return <details className="rounded-xl border bg-card p-4" id="generation-intelligence">
    <summary className="cursor-pointer font-medium">Generation intelligence</summary>
    <div className="mt-3 space-y-3 text-sm">
      <p className="text-xs text-muted-foreground">Preview the canonical lore shared by Figure Creator, Wardrobe, portraits and artwork/reference sheets. This is a local preview of the current draft, not a paid AI request or the final model-specific prompt.</p>
      <dl className="grid grid-cols-2 gap-2">
        <div><dt className="text-xs text-muted-foreground">Own descriptive facts</dt><dd className="font-medium">{facts.length}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Written lore</dt><dd className="font-medium">{(entry.body_text??"").length.toLocaleString()} characters</dd></div>
        <div><dt className="text-xs text-muted-foreground">Inherited species traits</dt><dd className="font-medium">{waiting?"Loading…":inherited.length}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Pinned identity references</dt><dd className="font-medium">{pins}</dd></div>
      </dl>
      {species&&<><p className="text-xs">Species: {species.name} · {(species.body_text??"").length.toLocaleString()} lore characters</p><p className="text-xs text-muted-foreground">{matchingSpeciesVisuals(species.properties,entry.properties).length} matching approved species references. Automatic cloud/reference-mode generation may attach up to two, after individual references, within model limits. Manual selection and reference-free modes are unchanged.</p></>}
      {readVisualDNALocks(entry.properties).length>0&&<p className="text-xs font-medium">{readVisualDNALocks(entry.properties).length} locked visual DNA traits have priority in the canonical profile.</p>}
      {readMarkings(entry.properties).length>0&&<p className="text-xs">Anatomical markings: {readMarkings(entry.properties).length} recorded, {readMarkings(entry.properties).filter(m=>m.locked).length} locked. Exact placement is included in the generation profile.</p>}
      {waiting&&<p className="text-xs text-muted-foreground">Reading the complete linked species entry…</p>}
      {unavailable&&<p role="alert" className="text-xs text-destructive">Linked species unavailable. Select a valid species before generating.</p>}
      {problem&&<p role="alert" className="text-xs text-destructive">{problem} Limit: {MAX_VISUAL_LORE_CHARS.toLocaleString()} profile characters.</p>}
      {!!overrides.length&&<details><summary className="cursor-pointer text-xs font-medium">Individual overrides and exclusions ({overrides.length})</summary><dl className="mt-2 space-y-2">{overrides.map((p,i)=><div key={i}><dt className="text-xs font-medium">{p.key}</dt><dd className="text-xs text-muted-foreground break-words">Species: {p.value}</dd><dd className="text-xs break-words">Character: {isSpeciesTraitExcluded(entry.properties,p.key)?"Excluded":loreFact(entry.properties,p.key)}</dd></div>)}</dl></details>}
      {extraction&&<div className="rounded border p-2 space-y-1 text-xs"><p className="font-medium">Long-lore visual extraction active</p><p>Complete structured traits, locks and markings are retained. Written lore is filtered locally by visual keywords; subtle descriptions may be missed. Review the selected passages before generating.</p>{([["Character / entry",extraction.subject],["Linked species",extraction.species]] as const).map(([name,stats])=>stats&&<p key={name}>{name}: {stats.sourceChars.toLocaleString()} source characters → {stats.retainedChars.toLocaleString()} selected characters · {stats.passagesRetained}/{stats.passagesScanned} passages</p>)}</div>}
      {profile&&<details><summary className="cursor-pointer text-xs font-medium">View canonical generation profile</summary><pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-md border bg-background p-2 text-xs">{profile}</pre></details>}
      <p className="text-xs text-muted-foreground">Reference attachments, extra connected lore, pose, outfit and model-specific instructions are resolved separately at generation time.</p>
    </div>
  </details>;
}
