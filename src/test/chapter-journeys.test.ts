import {describe,it,expect} from "vitest";
import {readJourneyPlans,journeyPlanContext,type JourneyPlan} from "@/lib/ek/chapter-journeys";
const id=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const p:JourneyPlan={id:id(1),characterId:id(2),fromId:id(3),toId:id(4),method:"foot",departureDay:1,arrivalDay:2,notes:"",status:"planned"};
const entries=[2,3,4].map(n=>({id:id(n),project_id:"p",type:n===2?"character":"settlement",name:"Lore "+n,properties:[],is_secret:false}));
describe("chapter journey plans",()=>{
 it("keeps author day ranges separate from estimated travel days",()=>{expect(readJourneyPlans([p])).toEqual([p]);expect(readJourneyPlans([{...p,arrivalDay:0}])).toEqual([]);const r=journeyPlanContext([p],entries,"p",null,[{kind:"journey",fromId:id(3),toId:id(4),from:"A",to:"B",map:"Map",directKm:100,routeKm:150,routeNames:[],travelDays:[{method:"On foot",days:5,kmPerDay:30}],basis:"Recorded"}]);expect(r[0].possibleConflict).toBe(true);expect(journeyPlanContext([p],entries,"p",null,[])[0].estimatedDays).toBeNull();});
 it("does not supply plans with excluded or secret participants",()=>{expect(journeyPlanContext([p],entries.map(e=>e.id===p.characterId?{...e,is_secret:true}:e),"p",null,[])).toEqual([]);});
});
