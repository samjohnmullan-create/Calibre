import {describe,it,expect} from "vitest";
import {CANON_KEY,canonState,setCanonState,isCanonical,CANON_STATES} from "../lib/ek/canon-status";
describe("canon status",()=>{
 it("preserves established worlds without metadata",()=>{expect(canonState([])).toBe("canon");expect(canonState(null)).toBe("canon");});
 it("round trips all states without altering existing facts",()=>{
  const existing=[{key:"Age",value:"42"}];
  for(const state of CANON_STATES){const p=setCanonState(existing,state);expect(canonState(p)).toBe(state);expect(p).toContainEqual(existing[0]);expect(isCanonical(p)).toBe(state==="canon");}
 });
 it("does not promote malformed or duplicated metadata",()=>{expect(canonState([{key:CANON_KEY,value:"unknown"}])).toBe("draft");expect(canonState([{key:CANON_KEY,value:"canon"},{key:CANON_KEY,value:"alternate"}])).toBe("draft");});
 it("replaces existing case-insensitive metadata without duplicates",()=>{expect(setCanonState([{key:" _CANON_STATUS ",value:"draft"}],"canon")).toEqual([{key:CANON_KEY,value:"canon"}]);});
});
