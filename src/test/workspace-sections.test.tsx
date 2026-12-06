import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { EntrySection, revealEntrySection } from "@/components/ek/WorkspaceSections";
import { SparkEntryToolkit, sparkEntryTools, type SparkEntryCapabilities } from "@/components/ek/SparkEntryToolkit";
const caps: SparkEntryCapabilities = {type:"character",artworkLabel:"Portrait",portrait:true,individual:true,wardrobe:true,culture:true,heraldry:true,hasFigure:true,secret:false};
describe("shared editor sections",()=>{
 it("starts collapsed, retains child state and supports deep links",()=>{
  render(<EntrySection id="test-section" title="Details"><input aria-label="Draft" defaultValue="original"/></EntrySection>);
  const section=document.getElementById("test-section") as HTMLDetailsElement;
  expect(section.open).toBe(false);
  expect(revealEntrySection("test-section")).toBe(section);
  expect(section.open).toBe(true);
  const input=screen.getByLabelText("Draft") as HTMLInputElement;
  fireEvent.change(input,{target:{value:"edited"}});
  section.open=false;revealEntrySection("test-section");
  expect(input.value).toBe("edited");
 });
 it("opens nested disclosures when a deep link targets a child",()=>{
  render(<EntrySection id="outer-test" title="Outer"><details id="inner-test"><summary>Inner</summary><div id="nested-target">Target</div></details></EntrySection>);
  const outer=document.getElementById("outer-test") as HTMLDetailsElement;
  const inner=document.getElementById("inner-test") as HTMLDetailsElement;
  expect(outer.open).toBe(false);
  expect(inner.open).toBe(false);
  expect(revealEntrySection("nested-target")).toBe(outer);
  expect(outer.open).toBe(true);
  expect(inner.open).toBe(true);
  expect(revealEntrySection("missing-target")).toBeNull();
 });
 it("reports only its own disclosure state",()=>{
  const changed=vi.fn();
  render(<EntrySection id="toggle-test" title="Gallery" onOpenChange={changed}><details id="toggle-child"><summary>Child</summary></details></EntrySection>);
  const section=document.getElementById("toggle-test") as HTMLDetailsElement;
  section.open=true;
  fireEvent(section,new Event("toggle"));
  expect(changed).toHaveBeenLastCalledWith(true);
  changed.mockClear();
  const child=document.getElementById("toggle-child") as HTMLDetailsElement;
  child.open=true;
  fireEvent(child,new Event("toggle",{bubbles:true}));
  expect(changed).not.toHaveBeenCalled();
 });
 it("keeps every contextual tool accessible without starting generation",()=>{
  const onOpen=vi.fn();
  render(<SparkEntryToolkit capabilities={caps} review={<button>Review lore</button>} onOpen={onOpen}/>);
  expect(onOpen).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Create token" }));
  expect(onOpen).toHaveBeenLastCalledWith(expect.objectContaining({ launch: "token" }));
  fireEvent.click(screen.getByRole("button",{name:/More tools/}));
  for(const tool of sparkEntryTools(caps)){
   fireEvent.click(screen.getByRole("button",{name:new RegExp(tool.label.replace(/[.*+?^$${}()|[\]\\]/g,"\\$&"))}));
   expect(onOpen).toHaveBeenLastCalledWith(tool);
  }
 });
});

describe("section failure isolation",()=>{
 it("keeps other sections usable and allows retry after a render failure",()=>{
  let fail=true;
  function Tool(){if(fail)throw new Error("Test render failure");return <p>Recovered tool</p>;}
  const log=vi.spyOn(console,"error").mockImplementation(()=>{});
  try{
   render(<><EntrySection title="Broken tool"><Tool/></EntrySection><EntrySection title="Other details"><input aria-label="Other draft" defaultValue="intact"/></EntrySection></>);
   expect(screen.getByText("Broken tool could not load. Other sections are still available.")).toBeTruthy();
   expect((screen.getByLabelText("Other draft") as HTMLInputElement).value).toBe("intact");
   fail=false;
   fireEvent.click(screen.getByText("Retry section"));
   expect(screen.getByText("Recovered tool")).toBeTruthy();
  }finally{log.mockRestore();}
 });
});

describe("deferred editor tools",()=>{
 it("mounts an expensive tool only after opening and keeps its draft after collapse",()=>{
 const {container}=render(<EntrySection id="lazy-tool" title="Lazy tool" loadOn="open"><input aria-label="Lazy draft" defaultValue="original"/></EntrySection>);
 expect(container.querySelector("input")).toBeNull();
 const panel=document.getElementById("lazy-tool") as HTMLDetailsElement;
 panel.open=true;fireEvent(panel,new Event("toggle"));
 const field=screen.getByLabelText("Lazy draft") as HTMLInputElement;
 fireEvent.change(field,{target:{value:"edited"}});panel.open=false;fireEvent(panel,new Event("toggle"));
 expect(container.querySelector("input")).toBe(field);expect(field.value).toBe("edited");
 });
 it("defers an unvisited tab and retains the same child after leaving it",()=>{
 const ui=(hidden:boolean)=><EntrySection id="lazy-tab" title="Hidden tool" loadOn="visible" hidden={hidden}><input aria-label="Tab draft" defaultValue="start"/></EntrySection>;
 const {container,rerender}=render(ui(true));expect(container.querySelector("input")).toBeNull();
 rerender(ui(false));const field=screen.getByLabelText("Tab draft") as HTMLInputElement;
 fireEvent.change(field,{target:{value:"kept"}});rerender(ui(true));expect(container.querySelector("input")).toBe(field);
 rerender(ui(false));expect((screen.getByLabelText("Tab draft") as HTMLInputElement).value).toBe("kept");
 });
});
