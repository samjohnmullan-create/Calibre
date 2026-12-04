import {describe,it,expect} from "vitest";
import {culturalDossier} from "@/lib/ek/cultural-dossier";
const base={id:"culture",name:"Culture",type:"civilisation",project_id:"world",is_secret:false,properties:[] as {key:string;value:string}[],mentions:[] as string[]};
const lang={...base,id:"language",type:"language",name:"Tongue"};
const edge={project_id:"world",source_id:base.id,target_id:lang.id,rel_type:"member_of",valid_from:10,valid_to:20};
describe("cultural dossier",()=>{
 it("groups linked entries and respects dated relationships",()=>{expect(culturalDossier(base,[base,lang],[edge],"world",15)[0]?.label).toBe("Language & faith");expect(culturalDossier(base,[base,lang],[edge],"world",21)).toEqual([]);});
 it("excludes secret, foreign and noncanonical connections",()=>{expect(culturalDossier(base,[base,{...lang,is_secret:true}],[edge],"world")).toEqual([]);expect(culturalDossier(base,[base,{...lang,project_id:"other"}],[edge],"world")).toEqual([]);expect(culturalDossier(base,[base,{...lang,properties:[{key:"_canon_status",value:"draft"}]}],[edge],"world")).toEqual([]);});
 it("uses same-world mentions without inventing relationships",()=>{const subject={...base,mentions:[lang.id]};expect(culturalDossier(subject,[subject,lang],[],"world")[0]?.items[0]?.mentioned).toBe(true);});
});
