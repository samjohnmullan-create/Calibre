import {describe,it,expect} from "vitest";
import {sparkConfigChecks,sparkPriceCheck,sparkCatalogueChecks} from "@/lib/ek/spark-readiness";
import {ALL_COIN_ACTIONS} from "@/lib/ek/spark-modes";
describe("Spark readiness checks",()=>{
 it("reports missing providers and nested feature prerequisites without leaking credentials",()=>{
  const r=sparkConfigChecks({OPENROUTER_API_KEY:"private-value",CALIBRE_DURABLE_ATLAS_FULL_WORLD:"1",CALIBRE_DURABLE_LORE_AUDIO:"1",CALIBRE_LYRIA_PRO:"1"});
  expect(r.find(c=>c.id==="router")?.state).toBe("pass");expect(r.find(c=>c.id==="sound")?.state).toBe("warning");expect(r.find(c=>c.id==="world")?.state).toBe("warning");expect(r.find(c=>c.id==="music-pro")?.state).toBe("warning");expect(JSON.stringify(r)).not.toContain("private-value");
 });
 it("distinguishes missing or failed price reads from complete prices",()=>{expect(sparkPriceCheck(null).state).toBe("unknown");expect(sparkPriceCheck([]).state).toBe("warning");expect(sparkPriceCheck(ALL_COIN_ACTIONS.map(action=>({action,coins:2}))).state).toBe("pass");});
 it("does not claim models are unavailable when the catalogue read failed",()=>{expect(sparkCatalogueChecks(undefined).every(c=>c.state==="unknown")).toBe(true);const c=sparkCatalogueChecks({connected:true,models:[],error:"",imageError:"image catalogue failed"});expect(c.find(x=>x.id==="image-models")?.state).toBe("unknown");expect(c.find(x=>x.id==="text-models")?.state).toBe("warning");});
});

it("uses the actual native MCP feature flag contract",()=>{expect(sparkConfigChecks({CALIBRE_MCP_PAID_GENERATION:"true"}).find(c=>c.id==="mcp")?.state).toBe("pass");expect(sparkConfigChecks({CALIBRE_MCP_PAID_GENERATION:"1"}).find(c=>c.id==="mcp")?.state).toBe("warning");});
