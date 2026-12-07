// @vitest-environment node
import {describe,expect,it} from "vitest";
import {createClient} from "@supabase/supabase-js";
import {speciesMemberContainment,SPECIES_LINK_KEY} from "@/lib/ek/species-link-keys";

describe("species member lookup",()=>{
  it("sends JSON rather than PostgreSQL array syntax",async()=>{
    const id="9b27afde-9f1c-47d5-a999-653cefb14e19";
    let requestUrl:URL|undefined;
    const db=createClient("https://example.supabase.co","test-key",{
      auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
      global:{fetch:async(input)=>{
        requestUrl=new URL(typeof input==="string"?input:input instanceof URL?input.href:input.url);
        return new Response("[]",{status:200,headers:{"Content-Type":"application/json"}});
      }}
    });
    const result=await db.from("lore_entries").select("id,name,type,summary")
      .eq("project_id",id).eq("is_secret",false).in("type",["character","ruler"])
      .contains("properties",speciesMemberContainment(id));
    expect(result.error).toBeNull();
    expect(requestUrl?.searchParams.get("properties")).toBe("cs."+JSON.stringify([{key:SPECIES_LINK_KEY,value:id}]));
    expect(requestUrl?.searchParams.get("project_id")).toBe("eq."+id);
    expect(requestUrl?.searchParams.get("is_secret")).toBe("eq.false");
  });
});
