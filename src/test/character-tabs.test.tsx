import {render,screen,fireEvent} from "@testing-library/react";
import {describe,it,expect,vi} from "vitest";
import {CharacterTabs} from "@/components/ek/CharacterTabs";
describe("character navigation regression",()=>{
 it("renders the current tab on opening a character",()=>{
  render(<CharacterTabs value="profile" onChange={()=>{}} wardrobeAvailable={true}/>);
  expect((screen.getByRole("combobox",{name:"Character workspace"}) as HTMLSelectElement).value).toBe("profile");
  expect(screen.getByRole("heading",{name:"Profile"})).toBeTruthy();
 });
 it("falls back when wardrobe is unavailable and accepts a new tab",()=>{
  const change=vi.fn();
  render(<CharacterTabs value="wardrobe" onChange={change} wardrobeAvailable={false}/>);
  const picker=screen.getByRole("combobox",{name:"Character workspace"}) as HTMLSelectElement;
  expect(picker.value).toBe("profile");
  fireEvent.change(picker,{target:{value:"history"}});
  expect(change).toHaveBeenCalledWith("history");
 });
});
