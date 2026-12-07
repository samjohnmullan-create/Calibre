import {render,screen,fireEvent,within} from "@testing-library/react";
import {useState} from "react";
import {it,expect} from "vitest";
import {SpeciesQuestionnaire} from "@/components/ek/SpeciesQuestionnaire";
import {speciesQuestion,setSpeciesButtonChoices} from "@/lib/ek/species-races";
import {readSpeciesRules} from "@/lib/ek/species-questionnaire";
import type {Property} from "@/lib/ek/api";
it("uses identical questionnaire sections but exposes only selected parent buttons for a population",()=>{
 const palette=["Brown","Blue","Green","Amber","Grey","Violet","Silver","Gold"];
 const parent=setSpeciesButtonChoices([],speciesQuestion("Eyes")!,palette.join(", "));
 let saved:Property[]=[];
 function Harness(){const [p,set]=useState<Property[]>([]);return <SpeciesQuestionnaire properties={p} parent={parent} traitKeys={new Set(["Eyes"])} groupKind="race" onChange={next=>{saved=next;set(next);}}/>;}
 render(<Harness/>);fireEvent.click(screen.getByRole("button",{name:/Face, eyes & hair/}));
 const eyes=within(screen.getByRole("group",{name:"Eyes"}));
 expect(eyes.getAllByRole("button").map(b=>b.textContent)).toEqual(palette);
 fireEvent.click(eyes.getByRole("button",{name:"Green"}));fireEvent.click(eyes.getByRole("button",{name:"Silver"}));
 expect(readSpeciesRules(saved).Eyes).toEqual({mode:"choice",options:["Green","Silver"]});
 expect(eyes.queryByRole("button",{name:"Add custom option"})).toBeNull();
});
it("persists species selections directly as allowed options",()=>{
 let saved:Property[]=[];
 function Harness(){const [p,set]=useState<Property[]>([]);return <SpeciesQuestionnaire properties={p} onChange={next=>{saved=next;set(next);}}/>;}
 render(<Harness/>);fireEvent.click(screen.getByRole("button",{name:/Face, eyes & hair/}));
 const eyes=within(screen.getByRole("group",{name:"Eyes"}));
 fireEvent.click(eyes.getByRole("button",{name:"Green"}));fireEvent.click(eyes.getByRole("button",{name:"Blue"}));
 expect(readSpeciesRules(saved).Eyes).toEqual({mode:"choice",options:["Green","Blue"]});
});
