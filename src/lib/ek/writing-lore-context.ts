import {authoredContextFacts} from "./world-context";
import {withSpeciesDefaults,type VisualLoreEntry} from "./visual-lore";
import {isDeepProperty} from "./deep-dive";
import {readSpeciesRules,speciesRuleSummary} from "./species-questionnaire";

/** Shared writing projection. Callers must resolve the species from their
 * own permitted, canonical, date-appropriate world context. */
export function writingLoreFacts(entry:VisualLoreEntry,species?:VisualLoreEntry|null){
 const effective=species&&["character","ruler"].includes(entry.type??"")?withSpeciesDefaults(entry,species):entry;
 const facts=authoredContextFacts(effective.properties).filter(p=>!isDeepProperty(p.key));
 if(entry.type==="species")facts.push(...authoredContextFacts(Object.entries(readSpeciesRules(effective.properties)).map(([key,rule])=>({key:"Population variation · "+key,value:speciesRuleSummary(rule)}))));
 return facts;
}
