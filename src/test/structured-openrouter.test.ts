// @vitest-environment node
import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import {z} from "zod";
import {characterDraftSchema} from "@/lib/ek/character-draft";
import {runStructured,structuredModel,structuredReasoning,STRUCTURED_TEXT_MODELS,STRUCTURED_VISION_MODEL} from "@/lib/ek/ai/seed.server";
const schema=z.object({summary:z.string()});
const reply=(content:string,finish="stop")=>Response.json({choices:[{message:{content},finish_reason:finish}]});
describe("Calibre shared OpenRouter Spark gateway",()=>{
 beforeEach(()=>{vi.stubEnv("OPENROUTER_API_KEY","test-key");vi.stubEnv("LOVABLE_API_KEY","");});
 afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
 it("uses the existing OpenRouter key, endpoint and structured schema without Lovable",async()=>{
  const request=vi.fn().mockResolvedValue(reply(JSON.stringify({summary:"Reviewed"})));vi.stubGlobal("fetch",request);
  expect(await runStructured(schema,"review","source",null,"google/gemini-3.8-flash","low")).toEqual({summary:"Reviewed"});
  const [url,options]=request.mock.calls[0];expect(url).toBe("https://openrouter.ai/api/v1/chat/completions");expect(options.headers.Authorization).toBe("Bearer test-key");
  const body=JSON.parse(options.body);expect(body.model).toBe(STRUCTURED_TEXT_MODELS.low);expect(body.response_format.type).toBe("json_schema");expect(body.messages[1].content[0].text).toBe("source");
 });
 it("routes thinking text and visual inputs appropriately",async()=>{
  expect(structuredModel("openai/gpt-6-astra","medium",false)).toBe(STRUCTURED_TEXT_MODELS.medium);
  const request=vi.fn().mockResolvedValue(reply('{"summary":"Map"}'));vi.stubGlobal("fetch",request);await runStructured(schema,"read map","source","data:image/png;base64,AAAA","openai/gpt-6-astra","medium");
  const body=JSON.parse(request.mock.calls[0][1].body);expect(body.model).toBe(STRUCTURED_VISION_MODEL);expect(body.messages[1].content[1].type).toBe("image_url");
 });
 it.each(["low", "medium"] as const)("uses Qwen for a two-image character draft at %s effort", async (effort) => {
  const result = { suggestions: [{ id: "field:Eye colour", value: "Grey" }], memories: [] };
  const request = vi.fn((_url: string, _options: RequestInit) => Promise.resolve(reply(JSON.stringify(result))));
  vi.stubGlobal("fetch", request);
  const images = ["data:image/jpeg;base64,AAAA", "data:image/jpeg;base64,AAAB"];
  const options = { label: "character draft", visionModel: "qwen/qwen3.5-35b-a3b" };
  const draftTextModel = effort === "low" ? "google/gemini-3.8-flash" : "openai/gpt-6-astra";
  await expect(runStructured(characterDraftSchema, "Read character details", "Author brief", images, draftTextModel, effort, options)).resolves.toEqual(result);
  const body = JSON.parse(String(request.mock.calls[0][1].body));
  expect(body.model).toBe("qwen/qwen3.5-35b-a3b");
  expect(body.response_format.json_schema.schema.properties.suggestions.type).toBe("array");
  expect(body.messages[1].content).toEqual([
   { type: "text", text: "Author brief" },
   ...images.map((url) => ({ type: "image_url", image_url: { url } })),
  ]);
  await runStructured(characterDraftSchema, "Read character details", "Author brief", [], draftTextModel, effort, options);
  const textOnly = JSON.parse(String(request.mock.calls[1][1].body));
  expect(textOnly.model).toBe(STRUCTURED_TEXT_MODELS[effort]);
  expect(textOnly.messages[1].content).toEqual([{ type: "text", text: "Author brief" }]);
 });
 it("uses economical automatic reasoning and keeps the explicit deep model",async()=>{
  expect(structuredModel("openai/gpt-6-astra","medium",false)).toBe("minimax/minimax-m3.1-flash");
  expect(structuredModel("moonshotai/kimi-k3.1-pro","low",false)).toBe("moonshotai/kimi-k3.1-pro");
  expect(structuredReasoning("minimax/minimax-m3.1-flash")).toEqual({effort:"low",exclude:true});
  const request=vi.fn().mockResolvedValue(reply('{"summary":"OK"}'));vi.stubGlobal("fetch",request);
  await runStructured(schema,"review","source",null,"openai/gpt-6-astra","medium",{maxTokens:24000,label:"lore review"});
  const body=JSON.parse(request.mock.calls[0][1].body);expect(body.provider.sort).toBe("throughput");expect(body.reasoning.effort).toBe("low");expect(body.max_tokens).toBe(24000);
 });
 it("gives only named Atlas tasks explicit bounded reasoning and extra output room",async()=>{
  const request=vi.fn().mockImplementation(async()=>reply('{"summary":"OK"}'));vi.stubGlobal("fetch",request);
  await runStructured(schema,"match","compact","data:image/png;base64,AAAA",undefined,"medium",{label:"atlas continent identity review",maxTokens:12000,reasoningEffort:"minimal"});
  let body=JSON.parse(request.mock.calls[0][1].body);expect(body.model).toBe(STRUCTURED_VISION_MODEL);expect(body.reasoning).toEqual({effort:"minimal",exclude:true});expect(body.max_tokens).toBe(12000);
  await runStructured(schema,"regions","compact","data:image/png;base64,AAAA",undefined,"medium",{label:"atlas named region batch",maxTokens:24000,reasoningEffort:"low"});
  body=JSON.parse(request.mock.calls[1][1].body);expect(body.reasoning.effort).toBe("low");expect(body.max_tokens).toBe(24000);
  await runStructured(schema,"other","source","data:image/png;base64,AAAA",undefined,"medium");expect(JSON.parse(request.mock.calls[2][1].body).reasoning).toBeUndefined();
 });
 it("explains missing configuration without calling a provider",async()=>{vi.stubEnv("OPENROUTER_API_KEY","");const request=vi.fn();vi.stubGlobal("fetch",request);await expect(runStructured(schema,"review","text",null)).rejects.toThrow("OpenRouter API key");expect(request).not.toHaveBeenCalled();});
 it("falls back only for a pre-inference schema rejection",async()=>{const request=vi.fn().mockResolvedValueOnce(Response.json({error:{message:"json_schema not supported"}},{status:400})).mockResolvedValueOnce(reply('{"summary":"OK"}'));vi.stubGlobal("fetch",request);await expect(runStructured(schema,"review","source",null)).resolves.toEqual({summary:"OK"});expect(request).toHaveBeenCalledTimes(2);expect(JSON.parse(request.mock.calls[1][1].body).response_format.type).toBe("json_object");});
 it("does not retry credit failures or invalid/partial output",async()=>{const request=vi.fn().mockResolvedValueOnce(Response.json({error:{}},{status:402})).mockResolvedValueOnce(reply('{"summary":123}')).mockResolvedValueOnce(reply('{"summary":"unfinished"}',"length"));vi.stubGlobal("fetch",request);await expect(runStructured(schema,"review","source",null)).rejects.toThrow("credits");expect(request).toHaveBeenCalledTimes(1);await expect(runStructured(schema,"review","source",null)).rejects.toThrow("invalid answer");expect(request).toHaveBeenCalledTimes(2);await expect(runStructured(schema,"review","source",null)).rejects.toThrow("ran out of space");expect(request).toHaveBeenCalledTimes(3);});
 it("labels a confirmed Atlas output limit without replaying the gateway request",async()=>{const request=vi.fn().mockResolvedValue(reply('{"summary":"unfinished"}',"length"));vi.stubGlobal("fetch",request);await expect(runStructured(schema,"world","source",null,undefined,"medium",{maxTokens:24000,label:"atlas world plan"})).rejects.toMatchObject({status:422,kind:"output-limit",message:"The geography model reached its output limit before completing the world plan."});expect(request).toHaveBeenCalledTimes(1);expect(JSON.parse(request.mock.calls[0][1].body).max_tokens).toBe(24000);});
});
