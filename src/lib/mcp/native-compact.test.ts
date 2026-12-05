// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { catalogue } from "./catalogue";
import { handleNativeProtocol, type NativeCatalogue } from "./native-server";
import { defineTool, type AuthContext } from "./tool-contract";
import { nativeMetadata, nativeUnauthorized, NATIVE_FULL_PATH, NATIVE_FULL_METADATA_PATH } from "./native-auth";

const origin="https://calibreco.com.au";
const url=origin+"/mcp-native";
const auth:AuthContext={getToken:()=>"test-token",getUserId:()=>"test-user"};
function rpc(method:string,params:Record<string,unknown>={},id=1){
  return new Request(url,{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json, text/event-stream","MCP-Protocol-Version":"2025-11-25"},body:JSON.stringify({jsonrpc:"2.0",id,method,params})});
}
const r=(admin:boolean):NativeCatalogue=>({...catalogue,createAppContext:async()=>({canWriteLore:admin})});
async function invoke(reg:NativeCatalogue,name:string,args:Record<string,unknown>={}){
  const response=await handleNativeProtocol(rpc("tools/call",{name,arguments:args}),auth,reg,"compact");
  expect(response.status).toBe(200);
  return (await response.json()).result;
}
afterEach(()=>vi.unstubAllEnvs());
describe("compact native MCP manifest",()=>{
  it("returns a small manifest while every enabled specialist remains searchable",async()=>{
    for(const flag of ["GENERATION","AUDIO","WRITING"])vi.stubEnv("CALIBRE_MCP_PAID_"+flag,"true");
    const reg=r(true);
    const response=await handleNativeProtocol(rpc("tools/list"),auth,reg,"compact");
    const manifest=(await response.json()).result;
    expect(manifest.tools.length).toBeLessThanOrEqual(12);
    expect(new TextEncoder().encode(JSON.stringify(manifest)).length).toBeLessThan(25000);
    expect(manifest.tools.some((t:{name:string})=>t.name==="run_calibre_action")).toBe(true);
    const names=new Set<string>();
    let offset=0;
    for(let i=0;i<8;i++){
      const page=(await invoke(reg,"search_calibre_tools",{offset,limit:30})).structuredContent;
      for(const t of page.tools)names.add(t.name);
      if(page.next_offset===null)break;
      offset=page.next_offset;
    }
    expect(names.size).toBe(168);
    expect(names.has("generate_artwork")).toBe(true);
    const detail=await invoke(reg,"describe_calibre_tool",{tool_name:"generate_artwork"});
    expect(detail.structuredContent.tool.inputSchema.type).toBe("object");
  });
  it("keeps ordinary callers from discovering or invoking disabled tools",async()=>{
    const reg=r(false);
    const manifest=(await (await handleNativeProtocol(rpc("tools/list"),auth,reg,"compact")).json()).result;
    expect(manifest.tools.some((t:{name:string})=>t.name==="run_calibre_action")).toBe(false);
    expect((await invoke(reg,"search_calibre_tools",{limit:30})).structuredContent.total).toBe(24);
    expect((await invoke(reg,"describe_calibre_tool",{tool_name:"create_world"})).isError).toBe(true);
    expect((await invoke(reg,"run_calibre_action",{tool_name:"create_world",arguments_json:"{}",approval:"user_approved_exact_action"})).isError).toBe(true);
    expect((await invoke(reg,"run_calibre_read",{tool_name:"create_world",arguments_json:"{}"})).isError).toBe(true);
  });
  it("preserves read/write boundaries, original validation, and exact approval requirements",async()=>{
    const readHandler=vi.fn(async({value}:{value:number})=>({content:[{type:"text",text:String(value)}]}));
    const writeHandler=vi.fn(async()=>({content:[{type:"text",text:"saved"}]}));
    const read=defineTool({name:"read_example",description:"Read",annotations:{readOnlyHint:true},inputSchema:{value:z.number().default(5)},handler:readHandler});
    const write=defineTool({name:"write_example",description:"Write",annotations:{readOnlyHint:false},inputSchema:{approval:z.literal("approve_original")},enabled:({appContext})=>appContext.canWriteLore,handler:writeHandler});
    const reg:NativeCatalogue={tools:[read,write],instructions:"test",createAppContext:async()=>({canWriteLore:true})};
    expect((await invoke(reg,"run_calibre_read",{tool_name:"write_example",arguments_json:'{"approval":"approve_original"}'})).isError).toBe(true);
    expect((await invoke(reg,"run_calibre_action",{tool_name:"write_example",arguments_json:'{"approval":"approve_original"}'})).isError).toBe(true);
    expect((await invoke(reg,"run_calibre_action",{tool_name:"write_example",arguments_json:"{}",approval:"user_approved_exact_action"})).isError).toBe(true);
    expect((await invoke(reg,"run_calibre_action",{tool_name:"read_example",arguments_json:"{}",approval:"user_approved_exact_action"})).isError).toBe(true);
    expect(writeHandler).not.toHaveBeenCalled();
    expect((await invoke(reg,"run_calibre_read",{tool_name:"read_example",arguments_json:"{}"})).content[0].text).toBe("5");
    expect((await invoke(reg,"run_calibre_action",{tool_name:"write_example",arguments_json:'{"approval":"approve_original"}',approval:"user_approved_exact_action"})).content[0].text).toBe("saved");
    expect(writeHandler).toHaveBeenCalledTimes(1);
    expect((await invoke(reg,"run_calibre_read",{tool_name:"read_example",arguments_json:"[]"})).isError).toBe(true);
  });
  it("retains full catalogue endpoint metadata and authentication challenge",async()=>{
    const full=origin+NATIVE_FULL_PATH;
    const response=nativeMetadata(new Request(origin+NATIVE_FULL_METADATA_PATH),"https://example.supabase.co/auth/v1","production");
    expect((await response.json()).resource).toBe(full);
    expect(nativeUnauthorized(new Request(full),"production").headers.get("WWW-Authenticate")).toContain(origin+NATIVE_FULL_METADATA_PATH);
  });
});
