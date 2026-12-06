import {render,screen,fireEvent} from "@testing-library/react";
import {describe,it,expect,vi} from "vitest";
import {SparkCloudModelPicker,SparkAspectRatioPicker,SparkArtStylePicker,SparkArtworkFormatPicker} from "@/components/ek/SparkGenerationControls";
import {TencentResolutionPicker} from "@/components/ek/TencentResolutionPicker";
import {TENCENT_IMAGE_MODEL,cloudArtworkModels} from "@/lib/ek/ai/cloud-artwork-models";
describe("shared Spark controls",()=>{
 it("keeps existing cloud model IDs and legacy default",()=>{
 const change=vi.fn();render(<SparkCloudModelPicker value="" onChange={change}/>);
 const select=screen.getByLabelText("Generation engine") as HTMLSelectElement;
 expect(Array.from(select.options).map(o=>o.value)).toEqual(["",...cloudArtworkModels.map(m=>m.id)]);
 fireEvent.change(select,{target:{value:TENCENT_IMAGE_MODEL}});expect(change).toHaveBeenCalledWith(TENCENT_IMAGE_MODEL);
 });
 it("preserves native resolution and ratio values",()=>{
 const resolution=vi.fn(),ratio=vi.fn();render(<><TencentResolutionPicker value="1K" onChange={resolution}/><SparkAspectRatioPicker value="" onChange={ratio}/></>);
 fireEvent.change(screen.getByLabelText("Tencent output resolution"),{target:{value:"4K"}});expect(resolution).toHaveBeenCalledWith("4K");
 fireEvent.change(screen.getByLabelText("Aspect ratio"),{target:{value:"16:9"}});expect(ratio).toHaveBeenCalledWith("16:9");
 });
});

it("shows the actual default style for an event and allows a style change",()=>{
 const change=vi.fn();render(<SparkArtStylePicker kind="scene" value="default" onChange={change}/>);
 expect(screen.getByText(/Applied style: Classical narrative history painting/)).toBeTruthy();
 fireEvent.change(screen.getByLabelText("Art style"),{target:{value:"photo"}});expect(change).toHaveBeenCalledWith("photo");
});
it("does not claim background-compatible generation must stay open",()=>{
 render(<SparkCloudModelPicker value={TENCENT_IMAGE_MODEL} onChange={()=>{}} delivery="Background generation · you can close this window."/>);
 expect(screen.getByText(/you can close this window/)).toBeTruthy();
 expect(screen.queryByText(/keep this window open/)).toBeNull();
});
it("offers the common orientation selector",()=>{
 const change=vi.fn();render(<SparkArtworkFormatPicker value="default" onChange={change}/>);
 fireEvent.change(screen.getByLabelText("Aspect ratio"),{target:{value:"portrait"}});expect(change).toHaveBeenCalledWith("portrait");
});
