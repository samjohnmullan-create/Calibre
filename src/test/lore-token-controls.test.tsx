import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type React from "react";
import {TENCENT_IMAGE_MODEL} from "@/lib/ek/ai/cloud-artwork-models";
import { TokenCreator } from "@/components/ek/TokenCreator";

const { download, upload, generate } = vi.hoisted(() => ({
  download: vi.fn(async () => ({ data: new Blob(["saved"], { type: "image/png" }), error: null })),
  upload: vi.fn(async () => ({ error: null })),
  generate: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth:{getSession:async()=>({data:{session:{access_token:"test-token"}}})},storage: { from: () => ({ download, upload }) } },
}));
vi.mock("@/lib/ek/api", () => ({
  useMyRole: () => ({ data: "editor" }),
  useSignedUrl: (path?: string) => ({ data: path ? "https://example.com/preview.png" : undefined }),
}));
vi.mock("@/lib/ek/ai/map-gen-client", () => ({ useStyles: () => ({}) }));
vi.mock("@/lib/ek/ai/stream-image", () => ({ streamImage: generate }));
vi.mock("@/lib/ek/lore-gallery", () => ({
  useLoreGallery: () => ({ data: [
    { storage_path: "world/gallery/entry/owl.png", caption: "Owl drawing" },
    { storage_path: "another-world/gallery/entry/inaccessible.png", caption: "Other world" },
  ] }),
}));
vi.mock("@/components/ek/ArtworkReferences", () => ({ ArtworkReferences: () => null }));
vi.mock("@/components/ek/SparkButton", () => ({ SparkButton: ({children,onClick,disabled}: {children:React.ReactNode;onClick:()=>void;disabled?:boolean}) => <button onClick={onClick} disabled={disabled}>{children}</button> }));

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("previews saved artwork from this lore entry and assigns it only when approved", async () => {
  vi.stubGlobal("Image", class {
    src = "";
    naturalWidth = 64;
    naturalHeight = 48;
    async decode() {}
  });
  vi.stubGlobal("URL", class extends URL {
    static override createObjectURL() { return "data:image/webp;base64,UklGRg=="; }
    static override revokeObjectURL() {}
  });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => ({
    drawImage() {},
    getImageData: () => ({ data: new Uint8ClampedArray([0, 0, 0, 255]) }),
  }) as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback) => {
    callback(new Blob(["token"], { type: "image/webp" }));
  });
  vi.stubGlobal("fetch", vi.fn(async () => new Response(new Blob(["token"], { type: "image/webp" }))));
  const commit = vi.fn(async () => {});
  render(<TokenCreator projectId="world" entryId="entry" name="Owl" type="fauna"
    coverPath="world/covers/owl.png" properties={[{ key: "Habitat", value: "Forest" }]} onCommit={commit} />);

  fireEvent.click(screen.getByRole("button", { name: "Create token" }));
  const saved = screen.getByRole("tab", { name: "Saved art" });
  fireEvent.mouseDown(saved, { button: 0, ctrlKey: false });
  expect(screen.queryByRole("button", { name: /Other world/ })).not.toBeInTheDocument();
  fireEvent.click(await screen.findByRole("button", { name: "Use Owl drawing as token" }));
  const preview=await screen.findByRole("img", { name: "Token preview" });
  expect(preview).toBeVisible();
  expect(preview.closest("[data-token-circle]")?.className).toContain("rounded-full");
  expect(download).toHaveBeenCalledWith("world/gallery/entry/owl.png");
  expect(commit).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Assign to Owl" }));
  await vi.waitFor(() => expect(commit).toHaveBeenCalledWith([
    { key: "Habitat", value: "Forest" },
    { key: "Token image", value: expect.stringMatching(/^world\/tokens\/entry\/.*\.webp$/) },
  ]));
  expect(upload).toHaveBeenCalledTimes(1);
  expect(generate).not.toHaveBeenCalled();
});

it("selects Tencent, crops its opaque artwork to the standard circle and waits for approval",async()=>{
  vi.stubGlobal("Image",class{src="";naturalWidth=1024;naturalHeight=1024;async decode(){}});
  vi.stubGlobal("URL",class extends URL{static override createObjectURL(){return "data:image/webp;base64,UklGRg==";}static override revokeObjectURL(){}});
  const clip=vi.fn(),arc=vi.fn(),drawImage=vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype,"getContext").mockImplementation(()=>({save:vi.fn(),restore:vi.fn(),beginPath:vi.fn(),arc,clip,drawImage,getImageData:()=>({data:new Uint8ClampedArray([0,0,0,0,0,0,0,255])})}) as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype,"toBlob").mockImplementation(callback=>callback(new Blob(["token"],{type:"image/webp"})));
  generate.mockImplementationOnce(async(_endpoint,_input,onFrame)=>onFrame("data:image/jpeg;base64,abc",true));
  const commit=vi.fn(async()=>{});
  render(<TokenCreator projectId="world" entryId="entry" name="Owl" type="fauna" properties={[]} onCommit={commit}/>);
  fireEvent.click(screen.getByRole("button",{name:"Create token"}));
  const engine=screen.getByLabelText("Generation engine");
  fireEvent.change(engine,{target:{value:TENCENT_IMAGE_MODEL}});
  expect(engine).toHaveValue(TENCENT_IMAGE_MODEL);
  expect(screen.getByText(/background inside the circle is retained/i)).toBeVisible();
  fireEvent.click(screen.getByRole("button",{name:"Generate with Spark"}));
  await screen.findByRole("img",{name:"Token preview"});
  await vi.waitFor(()=>expect(clip).toHaveBeenCalledTimes(1));
  expect(arc).toHaveBeenCalledWith(128,128,127,0,2*Math.PI);
  expect(drawImage).toHaveBeenCalledWith(expect.anything(),0,0,256,256);
  expect(generate).toHaveBeenLastCalledWith("/api/generate-token",expect.objectContaining({engine:TENCENT_IMAGE_MODEL,use_references:true}),expect.any(Function),undefined,{Authorization:"Bearer test-token"});
  expect(commit).not.toHaveBeenCalled();
});
