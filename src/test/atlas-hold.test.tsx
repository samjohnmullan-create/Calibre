import {fireEvent,render,cleanup} from "@testing-library/react";
import {afterEach,it,expect,vi} from "vitest";
import {MapViewport} from "@/components/ek/atlas/MapViewport";

afterEach(()=>{cleanup();vi.useRealTimers();vi.unstubAllGlobals();});
function setup(){
  vi.useFakeTimers();
  vi.stubGlobal("ResizeObserver",class { observe(){} disconnect(){} });
  const start=vi.fn((_p:unknown,held:boolean)=>held),end=vi.fn(),cancel=vi.fn(),tap=vi.fn(),move=vi.fn();
  const {container}=render(<MapViewport W={100} H={100} onObjectStart={start} onObjectMove={move} onObjectEnd={end} onObjectCancel={cancel} onTap={tap}/>);
  const stage=container.firstElementChild as HTMLElement;
  stage.setPointerCapture=vi.fn();
  function send(name:string,x:number,id=1){
    fireEvent(stage,Object.assign(new MouseEvent("pointer"+name,{bubbles:true,clientX:x,clientY:10}),{pointerId:id,pointerType:"touch"}));
  }
  send("down",10);
  return {start,end,cancel,tap,move,send};
}
it("previews after a hold and commits only on release",()=>{
  const {send,move,end,tap}=setup();
  vi.advanceTimersByTime(410);
  send("move",30);expect(move).toHaveBeenCalledOnce();expect(end).not.toHaveBeenCalled();
  send("up",30);expect(end).toHaveBeenCalledOnce();expect(tap).not.toHaveBeenCalled();
});
it("leaves early movement to panning",()=>{
  const {send,start,end}=setup();
  send("move",30);vi.advanceTimersByTime(500);send("up",40);
  expect(start).toHaveBeenCalledTimes(1);expect(end).not.toHaveBeenCalled();
});
it("retains normal selection on tap",()=>{
  const {send,tap,start}=setup();
  send("up",10);vi.advanceTimersByTime(500);
  expect(tap).toHaveBeenCalledOnce();expect(start).toHaveBeenCalledOnce();
});
it("cancels a held marker on pinch",()=>{
  const {send,cancel,end}=setup();
  vi.advanceTimersByTime(410);send("move",30);send("down",40,2);
  send("up",40,2);send("up",30);
  expect(cancel).toHaveBeenCalledOnce();expect(end).not.toHaveBeenCalled();
});
it("recognises only nearby double taps and does not swallow adjacent selections",()=>{
  vi.useFakeTimers();vi.stubGlobal("ResizeObserver",class {observe(){} disconnect(){}});
  const tap=vi.fn(),double=vi.fn();
  const {container}=render(<MapViewport W={100} H={100} onTap={tap} onDoubleTap={double}/>);
  const stage=container.firstElementChild as HTMLElement;stage.setPointerCapture=vi.fn();
  const send=(name:string,x:number)=>fireEvent(stage,Object.assign(new MouseEvent("pointer"+name,{bubbles:true,clientX:x,clientY:10}),{pointerId:1,pointerType:"touch"}));
  const click=(x:number)=>{send("down",x);send("up",x);};
  click(10);vi.advanceTimersByTime(100);click(80);
  expect(tap).toHaveBeenCalledTimes(2);expect(double).not.toHaveBeenCalled();
  vi.advanceTimersByTime(100);click(81);expect(double).toHaveBeenCalledOnce();
});
