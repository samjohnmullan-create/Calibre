import {render,screen,fireEvent} from "@testing-library/react";
import {describe,it,expect,vi} from "vitest";
import {CharacterTabs,CHARACTER_SECTION_TABS} from "@/components/ek/CharacterTabs";
describe("character navigation regression",()=>{
 it("renders the current tab on opening a character",()=>{
  render(<CharacterTabs value="profile" onChange={()=>{}} wardrobeAvailable={true}/>);
  expect((screen.getByRole("combobox",{name:"Character workspace"}) as HTMLSelectElement).value).toBe("profile");
  expect(screen.getByRole("heading",{name:"Overview"})).toBeTruthy();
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

it("routes character sections to the relevant workspace while preserving existing section IDs",()=>{expect(CHARACTER_SECTION_TABS["character-memories"]).toBe("mind");expect(CHARACTER_SECTION_TABS["character-knowledge"]).toBe("mind");expect(CHARACTER_SECTION_TABS["character-conversation"]).toBe("mind");expect(CHARACTER_SECTION_TABS["character-evolution"]).toBe("history");expect(CHARACTER_SECTION_TABS["species-lineage"]).toBe("biology");expect(CHARACTER_SECTION_TABS["music-forge"]).toBe("gallery");expect(CHARACTER_SECTION_TABS["family-lineage"]).toBe("family");});

 it("routes physical attribute editing to Biology & DNA",()=>{expect(CHARACTER_SECTION_TABS["physical-attributes"]).toBe("biology");expect(CHARACTER_SECTION_TABS["attributes"]).toBe("profile");});

it("routes extra appearance notes and anatomical details to Biology & DNA",()=>{expect(CHARACTER_SECTION_TABS["appearance-notes"]).toBe("biology");expect(CHARACTER_SECTION_TABS["anatomical-markings"]).toBe("biology");expect(CHARACTER_SECTION_TABS["identity"]).toBe("art");});
