import {render,fireEvent,cleanup} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import {RenderManager} from "@/components/ek/atlas/RenderManager";
import type {MapRow} from "@/lib/ek/api";
import type {RenderTarget} from "@/lib/ek/atlas-render-hierarchy";
afterEach(cleanup);
it("offers independent unrendered areas and opens existing maps without regenerating them",()=>{
 const parent={id:"p",project_id:"project",realm_id:"realm",name:"World",scale:"world",image_path:"original",width:4000,height:2000,style_ref:"builtin:satellite"} as MapRow;
 const child={...parent,id:"c",parent_map_id:"p",name:"Western Continent",scale:"continent",calibration_status:"calibrated",transform:[.4,0,.1,0,.8,.1]} as MapRow;
 const target:RenderTarget={id:"island",entryId:null,name:"Tiny Island",scale:"continent",rect:{x0:.51,y0:.5,x1:.515,y1:.51},maps:[]};
 const onRender=vi.fn(),onOpen=vi.fn(),onRefresh=vi.fn();
 const ui=render(<RenderManager map={parent} maps={[parent,child]} targets={[target]} canRender onRender={onRender} onOpen={onOpen} onRefresh={onRefresh}/>);
 fireEvent.click(ui.getByRole("button",{name:"Render area"}));expect(onRender).toHaveBeenCalledWith(target);
 fireEvent.click(ui.getByRole("button",{name:"Open"}));expect(onOpen).toHaveBeenCalledWith(child);
 fireEvent.click(ui.getByRole("button",{name:"Synchronise / render this map"}));expect(onRefresh).toHaveBeenCalledOnce();
 fireEvent.change(ui.getByRole("textbox",{name:"Search render areas"}),{target:{value:"tiny"}});
 expect(ui.queryByText("Western Continent")).toBeNull();
});
