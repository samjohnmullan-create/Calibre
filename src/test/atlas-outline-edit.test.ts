import {describe,it,expect} from "vitest";
import {outlineError,editableOutline,insertOutlinePoint,removeOutlinePoint} from "@/lib/ek/atlas-outline-edit";
import type {Pt} from "@/lib/ek/geometry";
const square:Pt[]=[[.1,.1],[.8,.1],[.8,.8],[.1,.8]];
describe("interactive outline editing",()=>{
 it("adds and removes vertices without modifying the original boundary",()=>{const next=insertOutlinePoint(square,1,true)!;expect(next.points.length).toBe(5);expect(next.points[2]).toEqual([.8,.45]);expect(outlineError(next.points,true)).toBeNull();expect(removeOutlinePoint(next.points,next.index,true)).toEqual(square);expect(square.length).toBe(4);});
 it("rejects crossing, collapsed and out-of-bounds outlines",()=>{expect(outlineError([square[0],square[2],square[1],square[3]],true)).toMatch(/crosses/);expect(outlineError([[.1,.1],[.1,.1],[.3,.3]],true)).toBeTruthy();expect(outlineError([[.1,.1],[1.1,.2],[.3,.3]],true)).toMatch(/inside/);expect(removeOutlinePoint(square.slice(0,3),0,true)).toBeNull();});
 it("normalizes redundant closing coordinates and keeps a route open",()=>{expect(editableOutline([...square,square[0]],true)).toEqual(square);expect(outlineError([[.1,.1],[.8,.8]],false)).toBeNull();expect(outlineError([[.1,.1]],false)).toBeTruthy();});
});
