import {Link} from "@tanstack/react-router";
import {ingredientPreparationUses} from "@/lib/ek/ingredient-catalogue";
import type {LoreEntry,Property} from "@/lib/ek/api";

export function IngredientPreparationUses({projectId,entryId,properties,entries}:{projectId:string;entryId:string;properties:Property[];entries:LoreEntry[]}){
 const uses=ingredientPreparationUses(entries,projectId,entryId,properties);
 return <section className="space-y-2 min-w-0" aria-label="Preparations using this ingredient">
  <h3 className="font-medium text-sm">Used in fictional preparations · {uses.length}</h3>
  {uses.map(({entry,components})=><div key={entry.id} className="rounded border p-2"><Link to="/p/$projectId/lore/$entryId" params={{projectId,entryId:entry.id}} className="block text-sm text-primary hover:underline break-words">{entry.name}</Link><p className="text-xs text-muted-foreground break-words">{components.map(c=>c.name).join(" · ")}</p></div>)}
  {!uses.length&&<p className="text-xs text-muted-foreground">No linked preparations. Select this ingredient or a recorded component in Alchemist.</p>}
 </section>;
}
