import {describe,it,expect} from "vitest";
import {encodeSceneWav,monoSamples} from "../lib/ek/scene-audio-export";
describe("scene WAV assembly",()=>{
 it("writes a valid mono PCM header and preserves clip order with silence",()=>{
  const result=encodeSceneWav([new Float32Array([1,-1]),new Float32Array([0.5])],8000,1);
  const view=new DataView(result);
  expect(new TextDecoder().decode(result.slice(0,4))).toBe("RIFF");
  expect(view.getUint32(4,true)).toBe(result.byteLength-8);
  expect(view.getUint16(22,true)).toBe(1);expect(view.getUint32(24,true)).toBe(8000);
  expect(view.getUint32(40,true)).toBe(22);expect(view.getInt16(44,true)).toBe(32767);expect(view.getInt16(46,true)).toBe(-32768);
  for(let i=2;i<10;i++)expect(view.getInt16(44+i*2,true)).toBe(0);
  expect(view.getInt16(64,true)).toBe(16384);
 });
 it("averages channels and rejects invalid input",()=>{
  expect([...monoSamples([new Float32Array([1,0]),new Float32Array([-1,1])])]).toEqual([0,0.5]);
  expect(()=>monoSamples([])).toThrow();expect(()=>encodeSceneWav([],24000,0)).toThrow();
  expect(()=>encodeSceneWav([new Float32Array([0])],24000,1001)).toThrow();
 });
 it("rejects excessive clip count",()=>expect(()=>encodeSceneWav(Array.from({length:121},()=>new Float32Array([0])),24000,0)).toThrow());
});
