import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { gridStepKm, measureMap, metricGridPlan, nextMeasurePoints } from "@/lib/ek/atlas-measure";
import { spanOf } from "@/lib/ek/distance";
import { parseMapView } from "@/lib/ek/map-view";
import { MapMeasureTools, MeasureReadout } from "@/components/ek/atlas/MapMeasure";
afterEach(cleanup);
it("measures physical dimensions from inherited maps independently of output resolution",()=>{
 const maps=[{id:"world",parent_map_id:null,span_km:40000},{id:"state",parent_map_id:"world",coverage:[[.1,.1],[.11,.1],[.11,.2],[.1,.2]]},{id:"region",parent_map_id:"state",coverage:[[0,0],[.25,0],[.25,1],[0,1]]}];
 const span=spanOf("region",maps)!;
 expect(span).toBeCloseTo(100);
 const a=measureMap([.1,.2],[.4,.6],span,2000,1000)!;
 expect(a.widthKm).toBeCloseTo(30);expect(a.heightKm).toBeCloseTo(20);expect(a.areaKm2).toBeCloseTo(600);expect(a.distanceKm).toBeCloseTo(Math.hypot(30,20));
 expect(measureMap([.1,.2],[.4,.6],span,4000,2000)).toEqual(a);
 expect(measureMap([0,0],[1,1],null,100,100)).toBeNull();
 expect(measureMap([0,0],[1.1,1],100,100,100)).toBeNull();
});
it("uses square ground dimensions with partial edge cells, not rectangular image fractions",()=>{
 const g=metricGridPlan(126,2048,3072,1,20,null);
 if(g?.status!=="ready")throw Error("grid missing");
 expect(g.stepPx).toBeCloseTo(2048*20/126);
 expect(g.x.lines[1]).toBeCloseTo(g.y.lines[1]);
 expect(g.x.cells.at(-1)!.map(x=>x*g.kmPerImagePx)[1]).toBeCloseTo(126);
 expect(g.y.cells.at(-1)!.map(y=>y*g.kmPerImagePx)[1]).toBeCloseTo(189);
});
it("keeps fixed sizes when zooming and avoids generating excessive grid lines",()=>{
 expect(gridStepKm(126,2048,1,1)).toBe(1);expect(gridStepKm(126,2048,3,1)).toBe(1);
 expect(gridStepKm(126,2048,3,null)!).toBeLessThan(gridStepKm(126,2048,1,null)!);
 expect(metricGridPlan(40000,4000,2000,1,.001,null)).toEqual({status:"dense"});
 expect(gridStepKm(null,2000,1,null)).toBeNull();
});
it("starts a new ruler only on the third point and ignores off-map taps",()=>{
 const a=nextMeasurePoints([],[.1,.1]);const b=nextMeasurePoints(a,[.8,.8]);
 expect(nextMeasurePoints(b,[1.2,.1])).toBe(b);
 expect(nextMeasurePoints(b,[.3,.4])).toEqual([[.3,.4]]);
});
it("shows box dimensions and allows ending an unsaved measurement",()=>{
 const clear=vi.fn(),close=vi.fn();
 render(<MeasureReadout mode="box" points={[[0,0],[.5,.5]]} hover={null} spanKm={2} W={1000} H={500} projected={false} onClear={clear} onClose={close}/>);
 expect(screen.getByRole("status")).toHaveTextContent("1 km × 500 m · 500,000 m²");
 fireEvent.click(screen.getByRole("button",{name:"Clear"}));expect(clear).toHaveBeenCalledOnce();
 fireEvent.click(screen.getByRole("button",{name:"Close measurement"}));expect(close).toHaveBeenCalledOnce();
});
it("makes the dimension grid opt-in and gives metres/kilometres controls without altering reference prefs",()=>{
 expect(parseMapView({grid:true})).toMatchObject({grid:true,metricGrid:false});
 expect(parseMapView({metricGrid:true})).toMatchObject({grid:false,metricGrid:true});
 const onFixed=vi.fn(),onGrid=vi.fn(),onMode=vi.fn();
 render(<MapMeasureTools spanKm={2} W={1000} H={500} grid={false} active={null} disabled={false} fixedKm={null} stepKm={.1} projected={false} approximate={false} onMode={onMode} onGrid={onGrid} onFixed={onFixed} onSetup={vi.fn()}/>);
 fireEvent.click(screen.getByRole("button",{name:"Ruler and measured grid"}));
 fireEvent.change(screen.getByLabelText("Grid square size"),{target:{value:"50"}});
 fireEvent.change(screen.getByLabelText("Grid size unit"),{target:{value:"m"}});
 fireEvent.click(screen.getByRole("button",{name:"Set"}));
 expect(onFixed).toHaveBeenCalledWith(.05);expect(onGrid).toHaveBeenCalledWith(true);
 fireEvent.click(screen.getByRole("button",{name:"Measure box"}));expect(onMode).toHaveBeenCalledWith("box");
});
