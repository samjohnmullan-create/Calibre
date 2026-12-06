import {render,fireEvent} from "@testing-library/react";
import {describe,it,expect,vi} from "vitest";
import {LoreEntryIcon} from "@/components/ek/LoreEntryIcon";
const {sign}=vi.hoisted(()=>({sign:vi.fn((path:string)=>({data:"https://example.com/"+path}))}));
vi.mock("@/lib/ek/api",()=>({useSignedUrl:sign}));
describe("universal lore entry icons",()=>{
 it("keeps the ordinary icon without generating or signing anything",()=>{sign.mockClear();const {container}=render(<LoreEntryIcon type="character" properties={[]}/>);expect(container.querySelector("svg")).toBeTruthy();expect(sign).not.toHaveBeenCalled();});
 it("uses the saved token and falls back on a failed image",()=>{const {container,rerender}=render(<LoreEntryIcon type="artefact" properties={[{key:"Token image",value:"world/tokens/entry/token.webp"}]}/>);const image=container.querySelector("img")!;expect(image).toBeTruthy();expect(image.getAttribute("src")).toContain("world/tokens/entry/token.webp");fireEvent.error(image);expect(container.querySelector("svg")).toBeTruthy();rerender(<LoreEntryIcon type="artefact" properties={[{key:"Token image",value:"world/tokens/entry/new.webp"}]}/>);expect(container.querySelector("img")?.getAttribute("src")).toContain("new.webp");});
});
