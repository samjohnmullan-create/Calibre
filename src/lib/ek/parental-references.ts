import { identityValue } from "./character-identity";
import { getCloudArtworkModel } from "./ai/cloud-artwork-models";
import { biologicalParents, type LineagePerson, type LineageEdge } from "./character-lineage";
import { isWorldArtworkPath, type ArtworkSource } from "./artwork-reference";

export function supportsParentalReferences(model:string|undefined):boolean {
 return !!model && (getCloudArtworkModel(model)?.maxReferences??0)>=3;
}
export function approvedParentFace(projectId:string,person:LineagePerson):string {
 const path=identityValue(person.properties,"_identity_face");
 return !person.is_secret&&person.project_id===projectId&&isWorldArtworkPath(projectId,path)?path:"";
}
export function parentalCandidates(projectId:string,childId:string,edges:LineageEdge[],entries:LineagePerson[]){
 return biologicalParents(childId,edges,entries,projectId).filter(p=>!p.is_secret);
}
export function resolveParentalPair(projectId:string,childId:string,ids:readonly string[],edges:LineageEdge[],entries:LineagePerson[]){
 if(ids.length!==2||ids[0]===ids[1])throw new Error("Select two different biological parents.");
 const candidates=parentalCandidates(projectId,childId,edges,entries);
 return ids.map(id=>{
  const person=candidates.find(p=>p.id===id);
  if(!person)throw new Error("Both selected parents must be linked biological parents from this world and available for artwork.");
  const path=approvedParentFace(projectId,person);
  if(!path)throw new Error("Pin an approved primary face in each parent's identity sheet first.");
  return {person,path};
 });
}
export function parentalReferenceDirection(sources:ArtworkSource[]):string {
 if(!sources.some(s=>s.kind==="parent"))return "";
 return ["FAMILY RESEMBLANCE · ONE ORIGINAL OFFSPRING",
  ...sources.map((s,i)=>"Reference "+(i+1)+": "+(s.kind==="parent"?s.label+" (different individual; hereditary facial cues only)": "Offspring's own approved face (canonical individual identity)")),
  "Render exactly ONE subject: the specified offspring, never either parent, a face swap, a collage, or a family group. Parent references are different individuals, not alternate views of the same person. Borrow compatible hereditary facial geometry and colouring only. Do not copy their age, scars, tattoos, clothing, pose, framing, background or identity. The offspring's own approved face when supplied, authored species, age, individual facts and locked DNA take precedence. When the offspring already has a canonical face, preserve it rather than redesigning it. Follow the requested age, framing, style, pose and clothing. Keep the offspring clothed. Do not invent genetic probabilities.",
 ].join("\n");
}
export function parentalBalanceDirection(balance:number):string{
 if(balance===50)return "For unspecified hereditary features, seek a balanced resemblance to parent A and parent B.";
 const label=balance<50?"parent A":"parent B";
 const strength=Math.abs(balance-50)>=30?"stronger":"slightly stronger";
 return "For unspecified hereditary features only, seek a "+strength+" resemblance to "+label+". This is artistic direction, not genetic probability or numerical image weighting.";
}
