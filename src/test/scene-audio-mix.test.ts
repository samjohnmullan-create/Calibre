import {describe,it,expect} from "vitest";
import {mixScene,mixSoundscape} from "../lib/ek/scene-audio-mix";
describe("local audio mixing",()=>{
 it("places a track at its requested start without extending the scene",()=>{
  const out=mixScene(new Float32Array(8004),[{samples:new Float32Array([0.2,0.4]),volume:0.5,startSeconds:1,loop:false}],8000);
  expect(out.samples.length).toBe(8004);expect(out.samples[7999]).toBe(0);expect(out.samples[8000]).toBeCloseTo(0.1);expect(out.samples[8001]).toBeCloseTo(0.2);expect(out.samples[8002]).toBe(0);
 });
 it("loops tracks, applies voice volume and protects peaks",()=>{
  const a=mixScene(new Float32Array([0.2,0.2,0.2]),[{samples:new Float32Array([0.2]),volume:0.5,startSeconds:0,loop:true}],8000,0.5);expect([...a.samples]).toEqual(expect.arrayContaining([expect.closeTo(0.2)]));
  const b=mixScene(new Float32Array([1]),[{samples:new Float32Array([1]),volume:1,startSeconds:0,loop:false}],8000);expect(b.samples[0]).toBeCloseTo(0.98);expect(b.peakReduction).toBeLessThan(1);
 });
 it("rejects invalid settings",()=>{expect(()=>mixScene(new Float32Array([1]),[],8000,2)).toThrow();expect(()=>mixScene(new Float32Array([1]),[{samples:new Float32Array([1]),volume:2,startSeconds:0,loop:false}],8000)).toThrow();});
});

it("renders a narration-free soundscape of explicit duration",()=>{const r=mixSoundscape([{samples:new Float32Array([0.2,0.4]),volume:0.5,startSeconds:0,loop:true}],8000,2);expect(r.samples.length).toBe(16000);expect(r.samples[0]).toBeCloseTo(0.1);expect(r.samples[15999]).toBeCloseTo(0.2);expect(()=>mixSoundscape([],8000,2)).toThrow();expect(()=>mixSoundscape([{samples:new Float32Array([1]),volume:1,startSeconds:0,loop:true}],8000,601)).toThrow();});
