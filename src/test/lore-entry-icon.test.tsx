import {render,fireEvent} from "@testing-library/react";
import {describe,it,expect,vi} from "vitest";
import {LoreEntryIcon} from "@/components/ek/LoreEntryIcon";
const {sign}=vi.hoisted(()=>({sign:vi.fn((path:string)=>({data:"https://example.com/"+path}))}));
vi.mock("@/lib/ek/api",()=>({useSignedUrl:sign}));
describe("universal lore entry icons",()=>{
 it("keeps the ordinary icon without generating or signing anything",()=>{sign.mockClear();const {container}=render(<LoreEntryIcon type="character" properties={[]}/>);expect(container.querySelector("svg")).toBeTruthy();expect(sign).not.toHaveBeenCalled();});
 it("uses the saved token and falls back on a failed image",()=>{const {container,rerender}=render(<LoreEntryIcon type="artefact" properties={[{key:"Token image",value:"world/tokens/entry/token.webp"}]}/>);const image=container.querySelector("img")!;expect(image).toBeTruthy();expect(image.getAttribute("src")).toContain("world/tokens/entry/token.webp");fireEvent.error(image);expect(container.querySelector("svg")).toBeTruthy();rerender(<LoreEntryIcon type="artefact" properties={[{key:"Token image",value:"world/tokens/entry/new.webp"}]}/>);expect(container.querySelector("img")?.getAttribute("src")).toContain("new.webp");});
});

it("uses an identical fixed circular frame for custom and fallback icons even when callers supply legacy sizes",()=>{const {container,rerender}=render(<LoreEntryIcon type="character" className="size-5"/>);const before=container.querySelector("[data-token-circle]")!;expect(before.className).toContain("rounded-full");expect(before.className).toContain("size-8");expect(before.className).not.toContain("size-5");rerender(<LoreEntryIcon type="character" className="size-7" properties={[{key:"Token image",value:"world/tokens/entry/custom.webp"}]}/>);const after=container.querySelector("[data-token-circle]")!;expect(after.className).toBe(before.className);expect(after.querySelector("img")).toBeTruthy();});
