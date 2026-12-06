import {describe,it,expect} from "vitest";
import {livingChronologySchema,journeySchedule,livingPerspective,readLivingChronology,writeLivingChronology,livingChronologyContext,type LivingChronology} from "@/lib/ek/living-chronology";
import {storedAnchor} from "@/lib/ek/chronology";
const earth="00000000-0000-4000-8000-000000000001",annwn="00000000-0000-4000-8000-000000000002",j="00000000-0000-4000-8000-000000000003";
const realms=[earth,annwn],anchors=[storedAnchor("p",earth,annwn,{leftYear:2000,rightYear:0,rightYearsPerLeftYear:2})];
const data:LivingChronology={checkpoint:{realmId:earth,year:2000,age:20,experienceRate:1,ageRate:1},journeys:[{id:j,title:"Crossing",fromRealmId:earth,departureYear:2010,toRealmId:annwn,arrivalYear:22,experiencedYears:3,biologicalYears:0,destinationRates:{experienceRate:1,ageRate:0.5},notes:"A portal"}]};
describe("living chronology",()=>{
 it("separates personal and biological time from calendar dates",()=>{
  expect(journeySchedule(data,realms,anchors).errors).toEqual([]);
  expect(livingPerspective(data,earth,2005,realms,anchors)).toMatchObject({status:"resident",realmId:earth,biologicalAge:25,experiencedSinceCheckpoint:5});
  expect(livingPerspective(data,annwn,21,realms,anchors)).toMatchObject({status:"in-transit",journeyId:j});
  expect(livingPerspective(data,earth,2011,realms,anchors)).toMatchObject({status:"resident",realmId:annwn,biologicalAge:30,experiencedSinceCheckpoint:13,localYear:22});
  expect(livingPerspective(data,earth,2013,realms,anchors)).toMatchObject({status:"resident",realmId:annwn,biologicalAge:32,experiencedSinceCheckpoint:17,localYear:26});
 });
 it("does not infer age before the checkpoint or from an unaligned journey",()=>{
  expect(livingPerspective(data,earth,1999,realms,anchors).status).toBe("unknown");
  expect(livingPerspective(data,earth,2013,realms,[]).status).toBe("unknown");
  expect(livingChronologyContext(writeLivingChronology([],data),earth,2013,realms,[])).toBeUndefined();
 });
 it("rejects reversed journeys and broken location chains",()=>{
  expect(journeySchedule({...data,journeys:[{...data.journeys[0]!,arrivalYear:18}]},realms,anchors).errors[0]).toContain("arrival precedes");
  expect(journeySchedule({...data,journeys:[{...data.journeys[0]!,fromRealmId:annwn}]},realms,anchors).errors[0]).toContain("departure world");
 });
 it("preserves saved facts and rejects invalid personal rates",()=>{
  const props=writeLivingChronology([{key:"Name",value:"Person"}],data);
  expect(readLivingChronology(props)).toEqual(data);
  expect(props.find(p=>p.key==="Name")?.value).toBe("Person");
  expect(livingChronologySchema.safeParse({...data,checkpoint:{...data.checkpoint,ageRate:-1}}).success).toBe(false);
  expect(readLivingChronology(writeLivingChronology(props,null))).toBeNull();
 });
});
