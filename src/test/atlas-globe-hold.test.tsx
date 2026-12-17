import {act,fireEvent,render,cleanup} from "@testing-library/react";
import {afterEach,it,expect,vi} from "vitest";
import {GlobePreview} from "@/components/ek/atlas/GlobePreview";

vi.mock("@/lib/ek/api",()=>({useSignedUrl:()=>({})}));
vi.mock("@/lib/ek/ai/map-gen-client",()=>({loadImage:async()=>({})}));
vi.mock("@/lib/ek/globe",async importOriginal=>({
  ...await importOriginal<typeof import("@/lib/ek/globe")>(),
  createGlobeRenderer:()=>({fit:[1,1],draw:vi.fn(),dispose:vi.fn(),setSurface:vi.fn(),setClimate:vi.fn(),setWeatherSeason:vi.fn()})
}));
afterEach(()=>{cleanup();vi.useRealTimers();vi.unstubAllGlobals();vi.restoreAllMocks();});
it("projects held globe pins back to map coordinates and rejects drops outside the globe",async()=>{
  vi.stubGlobal("ResizeObserver",class {observe(){} disconnect(){}});
  vi.spyOn(Element.prototype,"clientWidth","get").mockReturnValue(500);
  vi.spyOn(Element.prototype,"clientHeight","get").mockReturnValue(500);
  const moveTo=vi.fn();
  const ui=render(<GlobePreview imageUrl="map" imageError={false} reducedMotion places={[{id:"1",name:"Mill",point:[.5,.5],open:vi.fn(),moveTo}]}/>);
  const pin=await ui.findByLabelText("Select Mill");
  pin.setPointerCapture=vi.fn();
  vi.useFakeTimers();
  function send(name:string,x:number){
    fireEvent(pin,Object.assign(new MouseEvent("pointer"+name,{bubbles:true,clientX:x,clientY:250}),{pointerId:1,isPrimary:true,pointerType:"touch"}));
  }
  for(const x of [600,300]){
    send("down",250);act(()=>{vi.advanceTimersByTime(410);});send("move",x);
    expect(moveTo).not.toHaveBeenCalled();send("up",x);
  }
  expect(moveTo).toHaveBeenCalledOnce();
  expect(moveTo.mock.calls[0][0][0]).toBeGreaterThan(.5);
  expect(moveTo.mock.calls[0][0][1]).toBeCloseTo(.5);
});

it("sends area taps and nearby double taps to the map-first navigator instead of opening a generic panel",async()=>{
  vi.stubGlobal("ResizeObserver",class {observe(){} disconnect(){}});
  vi.spyOn(Element.prototype,"clientWidth","get").mockReturnValue(500);
  vi.spyOn(Element.prototype,"clientHeight","get").mockReturnValue(500);
  const onAreaTap=vi.fn((_point:unknown,_double:boolean)=>true),onPanelChange=vi.fn();
  const ui=render(<GlobePreview imageUrl="map" imageError={false} reducedMotion places={[]} onAreaTap={onAreaTap} onPanelChange={onPanelChange}/>);
  await act(async()=>{await Promise.resolve();await Promise.resolve();});
  const canvas=ui.getByLabelText(/Interactive globe/) as HTMLCanvasElement;
  canvas.setPointerCapture=vi.fn();
  vi.spyOn(canvas,"getBoundingClientRect").mockReturnValue({left:0,top:0,width:500,height:500,right:500,bottom:500,x:0,y:0,toJSON:()=>({})});
  vi.useFakeTimers();
  const send=(name:string,x:number)=>fireEvent(canvas,Object.assign(new MouseEvent("pointer"+name,{bubbles:true,clientX:x,clientY:250}),{pointerId:1,pointerType:"touch"}));
  const click=(x:number)=>{send("down",x);send("up",x);};
  click(250);vi.advanceTimersByTime(100);click(251);
  expect(onAreaTap).toHaveBeenCalledTimes(2);
  expect(onAreaTap.mock.calls.map(c=>c[1])).toEqual([false,true]);
  expect(onPanelChange).not.toHaveBeenCalled();
});
