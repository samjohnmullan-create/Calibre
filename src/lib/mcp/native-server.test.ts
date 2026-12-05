// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { generateKeyPair, SignJWT } from "jose";
import { z } from "zod";
import { ListToolsResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { catalogue } from "./catalogue";
import { authenticateNative, nativeMetadata, nativeUnauthorized, NATIVE_MCP_METADATA_PATH } from "./native-auth";
import { availableNativeTools, describeNativeTool, handleNativeProtocol, type NativeCatalogue } from "./native-server";
import { defineTool, ToolError, type AuthContext } from "./tool-contract";

const url = "https://calibreco.com.au/mcp-native";
const issuer = "https://test-project.supabase.co/auth/v1";
const user = "11111111-1111-4111-8111-111111111111";
const client = "22222222-2222-4222-8222-222222222222";
const auth:AuthContext = { getToken: () => "test-token", getUserId: () => user };
function rpc(method: string, params: Record<string,unknown> = {}, id?:number) {
  return new Request(url, {
    method:"POST",
    headers:{"Content-Type":"application/json",Accept:"application/json, text/event-stream","MCP-Protocol-Version":"2025-11-25"},
    body:JSON.stringify({jsonrpc:"2.0",...(id===undefined?{}:{id}),method,params}),
  });
}
function registry(admin:boolean): NativeCatalogue {
  return {...catalogue,createAppContext:async()=>({canWriteLore:admin})};
}
afterEach(()=>vi.unstubAllEnvs());

describe("Calibre Native OAuth",()=>{
  it("advertises its canonical resource and challenges with the matching metadata",async()=>{
    const request=new Request(url);
    const challenge=nativeUnauthorized(request,"production");
    expect(challenge.status).toBe(401);
    expect(challenge.headers.get("WWW-Authenticate")).toContain("https://calibreco.com.au"+NATIVE_MCP_METADATA_PATH);
    const metadata=nativeMetadata(new Request("https://calibreco.com.au"+NATIVE_MCP_METADATA_PATH),issuer,"production");
    expect(await metadata.json()).toMatchObject({resource:url,authorization_servers:[issuer]});
  });
  it("accepts only signed, unexpired OAuth tokens for the configured issuer and audience",async()=>{
    const {privateKey,publicKey}=await generateKeyPair("ES256");
    const keys=async()=>publicKey;
    async function token(claims:Record<string,unknown>={},audience="authenticated",tokenIssuer=issuer,expires="5m") {
      return new SignJWT({role:"authenticated",client_id:client,...claims}).setProtectedHeader({alg:"ES256"}).setSubject(user).setIssuer(tokenIssuer).setAudience(audience).setIssuedAt().setExpirationTime(expires).sign(privateKey);
    }
    const request=(value:string)=>new Request(url,{headers:{Authorization:"Bearer "+value}});
    const valid=await token();
    const caller=await authenticateNative(request(valid),issuer,keys);
    expect(caller?.getUserId()).toBe(user);
    expect(caller?.getToken()).toBe(valid);
    for(const value of [
      await token({client_id:null}),
      await token({role:"service_role"}),
      await token({is_anonymous:true}),
      await token({},"wrong"),
      await token({},"authenticated","https://wrong.invalid"),
      await token({},"authenticated",issuer,"-1h"),
      "not-a-token",
    ]) expect(await authenticateNative(request(value),issuer,keys)).toBeNull();
    expect(await authenticateNative(new Request(url),issuer,keys)).toBeNull();
    const other=await generateKeyPair("ES256");
    expect(await authenticateNative(request(valid),issuer,async()=>other.publicKey)).toBeNull();
  });
});

describe("Calibre Native SDK catalogue and wire protocol",()=>{
  it("retains every unique tool and all permission/paid feature gates",async()=>{
    expect(new Set(catalogue.tools.map(tool=>tool.name)).size).toBe(168);
    for(const flags of [false,true]) {
      for(const flag of ["GENERATION","AUDIO","WRITING"])vi.stubEnv("CALIBRE_MCP_PAID_"+flag,String(flags));
      for(const admin of [false,true]) {
        const {tools}=await availableNativeTools(auth,registry(admin));
        expect(tools).toHaveLength(admin?(flags?168:158):24);
        const result=ListToolsResultSchema.parse({tools:tools.map(describeNativeTool)});
        expect(result.tools.some(tool=>tool.name==="create_world")).toBe(admin);
        expect(result.tools.some(tool=>tool.name==="generate_artwork")).toBe(admin&&flags);
        expect(result.tools.some(tool=>tool.name==="list_worlds")).toBe(true);
      }
    }
  });
  it("initializes and discovers the full catalogue across separate stateless HTTP requests",async()=>{
    for(const flag of ["GENERATION","AUDIO","WRITING"])vi.stubEnv("CALIBRE_MCP_PAID_"+flag,"false");
    const r=registry(true);
    const first=await handleNativeProtocol(rpc("initialize",{protocolVersion:"2025-11-25",capabilities:{},clientInfo:{name:"test-client",version:"1"}},1),auth,r);
    expect(first.status).toBe(200);
    expect((await first.json()).result.serverInfo.name).toBe("calibre-native");
    expect(first.headers.get("Mcp-Session-Id")).toBeNull();
    const notified=await handleNativeProtocol(rpc("notifications/initialized"),auth,r);
    expect(notified.status).toBe(202);
    const second=await handleNativeProtocol(rpc("tools/list",{},2),auth,r);
    expect(second.status).toBe(200);
    const list=ListToolsResultSchema.parse((await second.json()).result);
    expect(list.tools).toHaveLength(158);
  });
  it("validates arguments, supplies defaults, and blocks unavailable writes before the handler",async()=>{
    const run=vi.fn(async({limit}:{limit:number})=>({content:[{type:"text",text:String(limit)}],structuredContent:{limit}}));
    const sample=defineTool({name:"sample",title:"Sample",description:"Test-only",inputSchema:{limit:z.number().int().min(1).max(100).default(3)},enabled:({appContext})=>appContext.canWriteLore,handler:run});
    const r=(admin:boolean):NativeCatalogue=>({tools:[sample],instructions:"test",createAppContext:async()=>({canWriteLore:admin})});
    const call=async(admin:boolean,args:Record<string,unknown>)=>{
      const response=await handleNativeProtocol(rpc("tools/call",{name:"sample",arguments:args},3),auth,r(admin));
      expect(response.status).toBe(200);
      return (await response.json()).result;
    };
    expect((await call(false,{})).isError).toBe(true);
    expect((await call(true,{limit:0})).isError).toBe(true);
    expect(run).not.toHaveBeenCalled();
    expect((await call(true,{})).structuredContent).toEqual({limit:3});
    expect(run).toHaveBeenCalledTimes(1);
  });
  it("exposes intentional tool errors but never unknown exception contents",async()=>{
    const tool=defineTool({name:"test_error",description:"Test only",inputSchema:{},handler:()=>{throw new Error("private-provider-secret")}});
    const response=await handleNativeProtocol(rpc("tools/call",{name:"test_error"},1),auth,{tools:[tool],instructions:"test",createAppContext:async()=>({canWriteLore:true})});
    const body=await response.text();
    expect(body).not.toContain("private-provider-secret");
    expect(JSON.parse(body).result.isError).toBe(true);
  });
});
