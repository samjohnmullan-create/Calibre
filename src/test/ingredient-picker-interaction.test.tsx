import {useState} from "react";
import {render,screen,fireEvent,within} from "@testing-library/react";
import {describe,it,expect} from "vitest";
import {IngredientPicker} from "@/components/ek/IngredientPicker";
import {toggleIngredientSelection,type PickerOption} from "@/lib/ek/ingredient-picker";
import type {IngredientSelection} from "@/lib/ek/natural-forge";
const whole={entryId:"plant",partId:null,name:"Moonleaf",type:"flora",scored:true,material:["rare"],effects:["Mana"]};
const leaf={...whole,partId:"leaf",name:"Moonleaf leaf",effects:["Light"]};
const stone={entryId:"stone",partId:null,name:"Stone",type:"artefact",scored:false,material:["common"],effects:[]};
const options:PickerOption[]=[whole,leaf,stone];
function Harness({initial=[],readOnly=false,items=options}:{initial?:IngredientSelection[];readOnly?:boolean;items?:PickerOption[]}){
 const [selected,setSelected]=useState(initial);
 return <IngredientPicker options={items} selected={selected} readOnly={readOnly} onToggle={s=>setSelected(old=>toggleIngredientSelection(old,s))}/>;
}
describe("Alchemist ingredient picker interactions",()=>{
 it("finds a component by its fictional effect and replaces the whole source",()=>{
 render(<Harness initial={[whole]}/>);
 fireEvent.change(screen.getByRole("textbox",{name:"Find fictional ingredients"}),{target:{value:"Light"}});
 expect(screen.getByText("1 matching ingredients")).toBeTruthy();
 fireEvent.click(screen.getByRole("button",{name:"Add"}));
 expect(screen.getByText("1/8")).toBeTruthy();
 const remove=screen.getByRole("button",{name:"Remove"});
 expect(remove.parentElement?.textContent).toContain("Moonleaf leaf");
 expect(screen.queryByText("Moonleaf",{exact:true})).toBeNull();
 fireEvent.click(remove);expect(screen.getByText("0/8")).toBeTruthy();
 });
 it("retains selected items when catalogue filters change",()=>{
 render(<Harness initial={[whole,stone]}/>);
 fireEvent.change(screen.getByRole("combobox",{name:"Ingredient type filter"}),{target:{value:"part"}});
 fireEvent.click(screen.getByRole("checkbox",{name:"Scored only"}));
 expect(screen.getByText("2/8")).toBeTruthy();
 expect(screen.getAllByRole("button",{name:"Remove"})).toHaveLength(2);
 expect(screen.getByText("1 matching ingredients")).toBeTruthy();
 });
 it("does not allow edits in read-only mode",()=>{
 render(<Harness initial={[whole]} readOnly/>);
 expect(screen.getByRole("button",{name:"Remove"})).toBeDisabled();
 expect(screen.getAllByRole("button",{name:"Add"}).every(b=>(b as HTMLButtonElement).disabled)).toBe(true);
 });
 it("paginates large catalogues and resets the result window after searching",()=>{
 const items=Array.from({length:24},(_,i)=>({...stone,entryId:"stone-"+i,name:"Fictional material "+i}));
 render(<Harness items={items}/>);
 expect(screen.getAllByRole("button",{name:"Add"})).toHaveLength(20);
 fireEvent.click(screen.getByRole("button",{name:"Show more"}));
 expect(screen.getAllByRole("button",{name:"Add"})).toHaveLength(24);
 fireEvent.change(screen.getByRole("textbox",{name:"Find fictional ingredients"}),{target:{value:"material 2"}});
 expect(screen.getAllByRole("button",{name:"Add"})).toHaveLength(5);
 });
});
