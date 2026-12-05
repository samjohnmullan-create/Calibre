import { describe, expect, it } from "vitest";
import { inspectMcpRequest, inspectMcpResponse } from "./discovery-diagnostics";
const url = "https://calibreco.com.au/mcp-direct";
describe("MCP discovery diagnostics", () => {
  it("records only allowlisted method and protocol metadata, without tokens or arguments", async () => {
    const request = new Request(url, {method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer private-token"},body:JSON.stringify({method:"tools/list",params:{secret:"private-world"},id:"private-id"})});
    const info = await inspectMcpRequest(request);
    expect(info).toMatchObject({rpcMethod:"tools/list",bearerPresent:true});
    expect(JSON.stringify(info)).not.toMatch(/private-/);
    expect(await request.json()).toMatchObject({method:"tools/list"});
  });
  it("counts descriptors and preserves the original response body", async () => {
    const response = Response.json({result:{tools:[{name:"list_worlds",inputSchema:{type:"object"},description:"private-description"},{name:"bad"}]}});
    const info = await inspectMcpResponse({httpMethod:"POST",rpcMethod:"tools/list",protocolVersion:undefined,bearerPresent:true},response);
    expect(info).toMatchObject({httpStatus:200,responseType:"json",toolCount:2,invalidToolDescriptors:1});
    expect(JSON.stringify(info)).not.toContain("private-description");
    expect((await response.json()).result.tools).toHaveLength(2);
  });
  it("does not inspect tool call results", async () => {
    const response = Response.json({result:{privateLore:"never log this"}});
    expect(await inspectMcpResponse({httpMethod:"POST",rpcMethod:"tools/call",protocolVersion:undefined,bearerPresent:true},response)).toEqual({httpStatus:200,responseType:"json",sessionHeaderPresent:false});
  });
  it("does not echo unrecognised RPC methods or arbitrary protocol headers", async () => {
    const info=await inspectMcpRequest(new Request(url,{method:"POST",headers:{"Content-Type":"application/json","MCP-Protocol-Version":"private-value"},body:JSON.stringify({method:"private-method"})}));
    expect(info.rpcMethod).toBe("unknown");
    expect(info.protocolVersion).toBeUndefined();
  });
  it("records numeric discovery error codes, never messages", async () => {
    const response=Response.json({error:{code:-32603,message:"private-error"}});
    const info=await inspectMcpResponse({httpMethod:"POST",rpcMethod:"initialize",protocolVersion:undefined,bearerPresent:true},response);
    expect(info).toMatchObject({rpcErrorCode:-32603});
    expect(JSON.stringify(info)).not.toContain("private-error");
  });
});
