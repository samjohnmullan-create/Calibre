import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {cleanup,fireEvent,render,waitFor} from "@testing-library/react";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import type {ReactNode} from "react";
import {WorldMaskStudio} from "@/components/ek/atlas/WorldMaskStudio";
import type {MapRow,Feature,Layer} from "@/lib/ek/api";
import type {Pt} from "@/lib/ek/geometry";
import type {WorldMask} from "@/lib/ek/atlas-world-masks";

const writes=vi.hoisted(()=>({batch:vi.fn(),single:vi.fn(),remove:vi.fn()}));
vi.mock("@/lib/ek/atlas-world-mask-store",()=>({saveWorldMasks:writes.batch,saveWorldMask:writes.single,removeWorldMask:writes.remove}));
vi.mock("@/components/ek/atlas/DrawWorld",()=>({ChartedLand:()=>null}));
vi.mock("@/components/ui/dialog",()=>({Dialog:({children}:{children:ReactNode})=><div>{children}</div>,DialogContent:({children}:{children:ReactNode})=><div>{children}</div>,DialogTitle:({children}:{children:ReactNode})=><h2>{children}</h2>,DialogDescription:({children}:{children:ReactNode})=><div>{children}</div>}));
vi.mock("@/components/ek/atlas/MapViewport",async()=>{
 const {forwardRef}=await import("react");
 return {MapViewport:forwardRef(function TestViewport(props:{onObjectStart:(p:Pt)=>boolean;onObjectMove:(p:Pt)=>void;onObjectEnd:(p:Pt)=>void;onTap:(p:Pt)=>void;overlay:ReactNode},_ref){
   return <div><button onClick={()=>{if(props.onObjectStart([.3,.3])){props.onObjectMove([.5,.4]);props.onObjectEnd([.6,.4]);}}}>Paint test stroke</button><button onClick={()=>props.onTap([.2,.5])}>Paint test dot</button>{props.overlay}</div>;
 })};
});
vi.mock("@/components/ek/atlas/WorldMaskOverlay",()=>({WorldMaskOverlay:({masks,all}:{masks:WorldMask[];all:boolean})=><div data-testid="preview" data-all={String(all)}>{masks.map(m=><span key={m.id} data-testid="preview-mask">{m.meta.type}</span>)}</div>}));
beforeEach(()=>{vi.clearAllMocks();writes.batch.mockResolvedValue(undefined);});
afterEach(()=>cleanup());
function setup(){
 const close=vi.fn(),renderMap=vi.fn(),nav=vi.fn(),qc=new QueryClient({defaultOptions:{queries:{retry:false}}});
 const map={id:"m",project_id:"p",name:"Test world",scale:"world",width:2000,height:1000,image_path:"p/maps/m/reference.png"} as MapRow;
 const geometry:Pt[]=[[.1,.1],[.9,.1],[.9,.9],[.1,.9]];
 const features=[{id:"old-forest",kind:"area",geometry,layer_id:"biomes",sort:0,style:{atlas_world_mask:{version:1,type:"forest",mode:"area",width:.04,strength:100,feather:40}},label:"Forest",lore_entry_id:null}] as unknown as Feature[];
 const layers=[{id:"biomes",category:"biomes",visible:true}] as Layer[];
 const screen=render(<QueryClientProvider client={qc}><WorldMaskStudio map={map} imageUrl="map.png" features={features} layers={layers} lore={[]} initialGroup="elevation" coast={{landmasses:[geometry],lakes:[]}} coastLoading={false} onClose={close} onRender={renderMap} onLand={nav} onSculpt={nav} onRiver={nav} onLake={nav}/></QueryClientProvider>);
 return {...screen,close,renderMap};
}
it("paints repeatedly, changes terrain type and category without saving or losing other masks",async()=>{
 const ui=setup();
 expect(ui.getByRole("button",{name:"All layers"}).getAttribute("aria-pressed")).toBe("true");
 fireEvent.click(ui.getByRole("button",{name:"Mountain range"}));
 fireEvent.click(ui.getByRole("button",{name:"Paint test stroke"}));
 fireEvent.click(ui.getByRole("button",{name:"Paint test stroke"}));
 fireEvent.click(ui.getByRole("button",{name:"Lowlands"}));
 fireEvent.click(ui.getByRole("button",{name:"Paint test dot"}));
 fireEvent.click(ui.getByRole("button",{name:"Biomes",exact:true}));
 fireEvent.click(ui.getByRole("button",{name:"Desert",exact:true}));
 fireEvent.click(ui.getByRole("button",{name:"Paint test stroke"}));
 expect(ui.getByTestId("preview").getAttribute("data-all")).toBe("true");
 expect(ui.getAllByTestId("preview-mask").map(e=>e.textContent)).toEqual(["forest","mountains","mountains","lowland","desert"]);
 expect(writes.batch).not.toHaveBeenCalled();
 fireEvent.click(ui.getByRole("button",{name:"Done"}));
 await waitFor(()=>expect(ui.close).toHaveBeenCalledTimes(1));
 expect(writes.batch).toHaveBeenCalledTimes(1);
 expect(writes.batch.mock.calls[0][2].map((m:WorldMask)=>m.meta.type)).toEqual(["mountains","mountains","lowland","desert"]);
});
it("supports undo and persists remaining strokes before rendering",async()=>{
 const ui=setup();
 fireEvent.click(ui.getByRole("button",{name:"Paint test stroke"}));
 fireEvent.click(ui.getByRole("button",{name:"Mountain range"}));
 fireEvent.click(ui.getByRole("button",{name:"Paint test stroke"}));
 fireEvent.click(ui.getByRole("button",{name:"Undo"}));
 fireEvent.click(ui.getByRole("button",{name:"Render"}));
 await waitFor(()=>expect(ui.renderMap).toHaveBeenCalledTimes(1));
 expect(writes.batch.mock.calls[0][2].map((m:WorldMask)=>m.meta.type)).toEqual(["lowland"]);
});
it("keeps all unsaved strokes if a batch cannot be saved",async()=>{
 const ui=setup();writes.batch.mockRejectedValueOnce(new Error("Connection lost"));
 fireEvent.click(ui.getByRole("button",{name:"Paint test stroke"}));
 fireEvent.click(ui.getByRole("button",{name:"Paint test stroke"}));
 fireEvent.click(ui.getByRole("button",{name:"Done"}));
 await waitFor(()=>expect(ui.getByRole("alert").textContent).toContain("Connection lost"));
 expect(ui.close).not.toHaveBeenCalled();
 expect(ui.getAllByTestId("preview-mask")).toHaveLength(3);
 fireEvent.click(ui.getByRole("button",{name:"Done"}));
 await waitFor(()=>expect(ui.close).toHaveBeenCalledTimes(1));
});
