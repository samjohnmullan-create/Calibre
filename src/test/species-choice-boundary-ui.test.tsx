import {useState} from "react";
import {render,screen,within,fireEvent} from "@testing-library/react";
import {describe,it,expect} from "vitest";
import {SpeciesQuestionnaire} from "@/components/ek/SpeciesQuestionnaire";
import {SpeciesRaceManager} from "@/components/ek/SpeciesRaceManager";
import {saveRace,speciesChoiceEnvelope,readRaces,allowedSpeciesOptions,setRace} from "@/lib/ek/species-races";
import type {Property} from "@/lib/ek/api";
const names=["Brown","Blue","Green","Amber","Grey","Violet","Silver","Gold"];
const race={id:"coastal",name:"Coastal",kind:"race" as const,description:"",properties:[]};
describe("Population questionnaire UI",()=>{
 it("uses species-selected buttons as the entire race palette without custom entry",()=>{
  let saved:Property[]=saveRace([],race);
  function Editor(){const [p,setP]=useState(saved),[group,setGroup]=useState(false);return <><button onClick={()=>setGroup(true)}>Races</button>{group?<SpeciesRaceManager properties={p} onChange={v=>{saved=v;setP(v);}}/>:<SpeciesQuestionnaire properties={p} onChange={v=>{saved=v;setP(v);}}/>}</>;}
  render(<Editor/>);
  fireEvent.click(screen.getByRole("button",{name:/Face, eyes & hair/}));
  let eyes=within(screen.getByRole("group",{name:"Eyes",exact:true}));
  for(const name of names)fireEvent.click(eyes.getByRole("button",{name,exact:true}));
  expect(speciesChoiceEnvelope(saved,"Eyes")).toEqual(names);
  fireEvent.click(screen.getByRole("button",{name:"Races",exact:true}));
  fireEvent.change(screen.getByRole("combobox",{name:/Choose a group/}),{target:{value:race.id}});
  fireEvent.click(screen.getByRole("button",{name:/Face, eyes & hair/}));
  eyes=within(screen.getByRole("group",{name:"Eyes",exact:true}));
  expect(eyes.getAllByRole("button").map(b=>b.textContent?.trim())).toEqual(names);
  expect(eyes.queryByRole("button",{name:"Red",exact:true})).toBeNull();
  expect(eyes.queryByRole("button",{name:/custom/i})).toBeNull();
  fireEvent.click(eyes.getByRole("button",{name:"Green",exact:true}));fireEvent.click(eyes.getByRole("button",{name:"Silver",exact:true}));
  expect(allowedSpeciesOptions("Eyes",saved,setRace([],readRaces(saved)[0]!))).toEqual(["Green","Silver"]);
 });
});
