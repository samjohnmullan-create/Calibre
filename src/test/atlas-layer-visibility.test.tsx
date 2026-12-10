import {useState} from "react";
import {fireEvent,render,screen} from "@testing-library/react";
import {describe,it,expect} from "vitest";
import {LayerVisibilityList} from "@/components/ek/atlas/LayerVisibilityList";
const items=[{id:"a",label:"Crown Plain",group:"Geography"},{id:"b",label:"Northern Mountains",group:"Geography"},{id:"c",label:"Kingdom borders",group:"Political"},{id:"d",label:"Shared hidden",group:"Political",disabled:true,detail:"Hidden in shared settings"}];
function Fixture(){const [selected,setSelected]=useState(["a","b","c"]);return <><LayerVisibilityList items={items} selected={selected} onChange={setSelected}/><output aria-label="Selected layers">{selected.sort().join(",")}</output></>;}
describe("grouped personal layer manager",()=>{
 it("collapses groups, isolates one layer, hides and restores all without enabling shared hidden layers",()=>{
  render(<Fixture/>);
  expect(screen.queryByRole("button",{name:"Hide Crown Plain"})).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Expand Geography"}));
  fireEvent.click(screen.getByRole("button",{name:"Show only Crown Plain"}));
  expect(screen.getByLabelText("Selected layers").textContent).toBe("a");
  fireEvent.click(screen.getByRole("button",{name:"Hide all"}));expect(screen.getByLabelText("Selected layers").textContent).toBe("");
  fireEvent.click(screen.getByRole("button",{name:"Show all"}));expect(screen.getByLabelText("Selected layers").textContent).toBe("a,b,c");
  fireEvent.click(screen.getByRole("button",{name:"Hide Geography"}));expect(screen.getByLabelText("Selected layers").textContent).toBe("c");
 });
 it("search opens matching groups and leaves other layers unchanged when toggling a search result",()=>{
  render(<Fixture/>);
  fireEvent.change(screen.getByRole("textbox",{name:"Find map layer"}),{target:{value:"northern"}});
  expect(screen.queryByRole("button",{name:"Hide Crown Plain"})).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Hide Northern Mountains"}));
  expect(screen.getByLabelText("Selected layers").textContent).toBe("a,c");
 });
});
