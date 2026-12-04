import {describe,it,expect} from "vitest";
import {attitudesAtYear,attitudeContext,writeAttitudes,attitudeSchema} from "@/lib/ek/character-attitudes";
const a="00000000-0000-4000-8000-000000000001",b="00000000-0000-4000-8000-000000000002",c="00000000-0000-4000-8000-000000000003";
const first=attitudeSchema.parse({id:a,targetId:b,year:10,trust:80,affection:50,respect:50,fear:0,resentment:0,loyalty:50,reason:"Early trust"});
const second={...first,id:c,year:20,trust:0,reason:"Betrayal"};
const target={id:b,name:"Other",type:"character",project_id:"world",is_secret:false,properties:[]};
describe("directional character attitudes",()=>{
 it("uses latest dated snapshot at or before requested year",()=>{expect(attitudesAtYear([second,first],15)).toEqual([first]);expect(attitudesAtYear([first,second],20)).toEqual([second]);expect(attitudesAtYear([first],5)).toEqual([]);});
 it("uses undated only for current context",()=>{const current={...second,year:undefined};expect(attitudesAtYear([first,current])).toEqual([current]);expect(attitudesAtYear([first,current],30)).toEqual([first]);});
 it("does not fall back to an old attitude when current snapshot is excluded",()=>{const props=writeAttitudes([],[first,{...second,excludeFromSpark:true}]);expect(attitudeContext(props,[target],{projectId:"world",subjectId:a,year:20})).toEqual([]);});
 it("filters excluded, foreign and secret targets",()=>{const props=writeAttitudes([],[first]);expect(attitudeContext(props,[target],{projectId:"world",subjectId:a,year:15})[0]?.trust).toBe(80);expect(attitudeContext(props,[target],{projectId:"world",subjectId:a,excludedIds:[b]})).toEqual([]);expect(attitudeContext(props,[{...target,is_secret:true}],{projectId:"world",subjectId:a})).toEqual([]);expect(attitudeContext(props,[target],{projectId:"other",subjectId:a})).toEqual([]);});
 it("rejects duplicate snapshots for the same year",()=>{expect(()=>writeAttitudes([],[first,{...first,id:c}])).toThrow();});
});
