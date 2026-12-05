import { z } from "zod";
import { defineTool, ToolError, type RegisteredTool, type ToolContext } from "./tool-contract";
import type { CallToolResult, Tool } from "@modelcontextprotocol/sdk/types.js";

export type DiscoveryProfile = "compact" | "full";
// Keep familiar core actions directly available. Larger specialist schemas are loaded only when needed.
const CORE = new Set(["list_worlds","get_mcp_access_report","get_world_overview","get_lore_entry","search_lore","list_lore_entries","get_world_structure","list_maps"]);
type Execute = (tool: RegisteredTool, args: unknown, ctx: ToolContext) => Promise<CallToolResult>;
type Describe = (tool: RegisteredTool) => Tool;
function reply(data: Record<string,unknown>): CallToolResult {
  return { content: [{type:"text",text:JSON.stringify(data)}], structuredContent:data };
}
const READ = {readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false} as const;
const ACTION = {readOnlyHint:false,destructiveHint:true,idempotentHint:false,openWorldHint:true} as const;
const nameSchema = z.string().min(1).max(128);
const argsSchema = z.string().max(6_000_000).default("{}").describe("JSON object encoded as a string; follow the exact selected tool schema.");
function parseArgs(text: string): Record<string,unknown> {
  try {
    const parsed:unknown=JSON.parse(text);
    if(parsed && typeof parsed==="object" && !Array.isArray(parsed)) return parsed as Record<string,unknown>;
  } catch { /* Use a safe fixed error rather than exposing argument content. */ }
  throw new ToolError("Arguments must be a JSON object encoded as a string.");
}
export function compactCatalogue(tools:readonly RegisteredTool[],describe:Describe,execute:Execute):RegisteredTool[] {
  const byName=new Map(tools.map(t=>[t.name,t]));
  const readOnly=(t:RegisteredTool)=>t.annotations?.readOnlyHint===true;
  const resolve=(name:string)=>{
    const t=byName.get(name);
    if(!t)throw new ToolError("This tool is not available to the authenticated account.");
    return t;
  };
  const search=defineTool({
    name:"search_calibre_tools",title:"Find Calibre tools",
    description:"Find available actions across all Calibre workspaces, including lore, characters, maps, writing, Spark and audio. Search by name, title or description; use an empty query and page through results.",
    inputSchema:{query:z.string().max(200).default(""),offset:z.number().int().min(0).default(0),limit:z.number().int().min(1).max(30).default(20)},
    annotations:READ,
    handler:({query,offset,limit})=>{
      const terms=query.toLowerCase().trim().split(/\s+/).filter(Boolean);
      const matches=tools.filter(t=>terms.every(term=>(t.name+" "+(t.title??"")+" "+t.description).toLowerCase().includes(term)));
      return reply({total:matches.length,offset,next_offset:offset+limit<matches.length?offset+limit:null,tools:matches.slice(offset,offset+limit).map(t=>({name:t.name,title:t.title,description:t.description.slice(0,250),read_only:readOnly(t)}))});
    }
  });
  const describeTool=defineTool({
    name:"describe_calibre_tool",title:"Read an exact tool schema",
    description:"Get the full authoritative input schema, annotations and description of one available Calibre tool before invoking it. No data is modified.",
    inputSchema:{tool_name:nameSchema},annotations:READ,
    handler:({tool_name})=>reply({tool:describe(resolve(tool_name))}),
  });
  const read=defineTool({
    name:"run_calibre_read",title:"Run one Calibre read tool",
    description:"Execute one available tool explicitly marked read-only. First call describe_calibre_tool. Never use this for changes, external actions or paid generation.",
    inputSchema:{tool_name:nameSchema,arguments_json:argsSchema},annotations:READ,
    handler:async({tool_name,arguments_json},ctx)=>{
      const t=resolve(tool_name);
      if(!readOnly(t))throw new ToolError("This is not a read-only tool. Use the action tool with explicit approval.");
      return execute(t,parseArgs(arguments_json),ctx);
    }
  });
  const action=defineTool({
    name:"run_calibre_action",title:"Perform one approved Calibre action",
    description:"Execute exactly one available non-read-only Calibre tool. First inspect its full schema, read current state and obtain user approval for the exact action, including costs, destructive effects or external publication. Never bypass the selected tool's approval fields or ownership checks.",
    inputSchema:{tool_name:nameSchema,arguments_json:argsSchema,approval:z.literal("user_approved_exact_action")},
    annotations:ACTION,
    handler:async({tool_name,arguments_json},ctx)=>{
      const t=resolve(tool_name);
      if(readOnly(t))throw new ToolError("Use run_calibre_read for read-only tools.");
      return execute(t,parseArgs(arguments_json),ctx);
    }
  });
  return [...tools.filter(t=>CORE.has(t.name)&&readOnly(t)),search,describeTool,read,...(tools.some(t=>!readOnly(t))?[action]:[])];
}
