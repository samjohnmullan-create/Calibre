import {describe,it,expect} from "vitest";
import {reconcileChild,promotedFeature} from "@/lib/ek/atlas-reconciliation";
import type {Feature} from "@/lib/ek/api";
const parent={id:"pmap",project_id:"p",realm_id:"world",parent_map_id:null,scale:"region",transform:null,calibration_status:"uncalibrated",width:1000,height:1000};
const child={...parent,id:"cmap",parent_map_id:parent.id,scale:"town",calibration_status:"calibrated",transform:[.5,0,.2,0,.5,.2]};
const entry=(id:string,type="settlement")=>({id,project_id:"p",realm_id:"world",name:id,type,is_secret:false,properties:[]});
const layer={id:"l",project_id:"p",category:"settlements",visible:true,locked:false};
const f=(id:string,entryId:string,map_id=child.id,geometry:[[number,number]]=[[.4,.4]])=>({id,project_id:"p",map_id,lore_entry_id:entryId,kind:"marker",geometry,layer_id:"l",style:{},is_secret:false,valid_from:null,valid_to:null,updated_at:"now",sort:1}) as Feature;
const input={parent,child,parentFeatures:[] as Feature[],childFeatures:[f("a","a")],entries:[entry("a")],layers:[layer]};
describe("reviewable parent feature contributions",()=>{
 it("projects a new placement and keeps source identity and dates",()=>{const result=reconcileChild(input);expect(result.error).toBeNull();expect(result.items[0].status).toBe("new");const copy=promotedFeature(result.items[0],"pmap","new","now",2);expect(copy.geometry[0][0]).toBeCloseTo(.4);expect(copy.geometry[0][1]).toBeCloseTo(.4);expect(copy.style.promoted_from).toBe("a");expect(copy.lore_entry_id).toBe("a");expect(copy.map_id).toBe("pmap");});
 it("does not duplicate or replace existing parent positions",()=>{expect(reconcileChild({...input,parentFeatures:[f("old","a","pmap",[[.4,.4]])]}).items[0].status).toBe("existing");const conflict=reconcileChild({...input,parentFeatures:[f("old","a","pmap",[[.8,.8]])]}).items[0];expect(conflict.status).toBe("conflict");expect(()=>promotedFeature(conflict,"pmap","new","now",0)).toThrow();});
 it("rejects approximate maps and keeps local or locked features out of promotion",()=>{expect(reconcileChild({...input,child:{...child,calibration_status:"approximate"}}).error).toBeTruthy();expect(reconcileChild({...input,layers:[{...layer,locked:true}]}).items[0].status).toBe("blocked");expect(reconcileChild({...input,parent:{...parent,scale:"world"}}).items[0].status).toBe("local");expect(reconcileChild({...input,entries:[{...entry("a"),is_secret:true}]}).items).toEqual([]);});
 it("withholds mutually conflicting child markers",()=>{const r=reconcileChild({...input,childFeatures:[f("a","a"),f("b","a","cmap",[[.8,.8]])]});expect(r.items.map(i=>i.status)).toEqual(["conflict","conflict"]);});
});
