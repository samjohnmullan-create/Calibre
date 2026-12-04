import {selectionKey,type IngredientSelection} from "./natural-forge";
export type PickerOption=IngredientSelection&{name:string;type:string;scored:boolean;material:string[]};
export function filterIngredientOptions(options:readonly PickerOption[],selected:readonly IngredientSelection[],query:string,kind:string,scoredOnly:boolean){
 const q=query.trim().toLowerCase(),keys=new Set(selected.map(selectionKey));
 return options.filter(o=>!keys.has(selectionKey(o))&&(!kind||(kind==="part"?o.partId!==null:kind==="whole"?o.partId===null:o.type===kind))&&(!scoredOnly||o.scored)&&(!q||[o.name,o.type,...o.material].join(" ").toLowerCase().includes(q)));
}
export function toggleIngredientSelection(old:readonly IngredientSelection[],next:IngredientSelection,limit=8):IngredientSelection[]{
 const k=selectionKey(next);if(old.some(s=>selectionKey(s)===k))return old.filter(s=>selectionKey(s)!==k);
 const retained=old.filter(s=>s.entryId!==next.entryId||s.partId!==null&&next.partId!==null);
 return retained.length<limit?[...retained,next]:[...old];
}
