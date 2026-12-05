// @vitest-environment node
import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import {generateMusicPreview} from "@/lib/ek/ai/music-preview.server";
const mocks=vi.hoisted(()=>({access:vi.fn(),entry:vi.fn(),charged:vi.fn(),generate:vi.fn()}));
vi.mock("@/lib/ek/ai/coins.server",()=>({charged:mocks.charged}));
vi.mock("@/lib/ek/ai/music-provider.server",()=>({executePreparedMusic:mocks.generate}));
const projectId="22222222-2222-4222-8222-222222222222",entryId="33333333-3333-4333-8333-333333333333",data={projectId,entryId,prompt:"Original orchestral theme"};
function db(){const q={select:()=>q,eq:()=>q,maybeSingle:mocks.entry};return {rpc:mocks.access,from:()=>q} as never;}
beforeEach(()=>{vi.resetAllMocks();vi.stubEnv("OPENROUTER_API_KEY","test-only");mocks.access.mockResolvedValue({data:true,error:null});mocks.charged.mockImplementation(async(_user,_action,run)=>run("lite"));mocks.generate.mockResolvedValue({ok:true,audio:"test",mime:"audio/mpeg"});});
afterEach(()=>vi.unstubAllEnvs());
describe("foreground Audio Studio music preview",()=>{
 it.each(["character","ruler","instrument","lore","region"])("accepts the same %s subject as the music studio and queues exactly one charge",async(type)=>{
  mocks.entry.mockResolvedValue({data:{id:entryId,type},error:null});
  expect(await generateMusicPreview(data,db(),"owner")).toMatchObject({ok:true});
  expect(mocks.charged).toHaveBeenCalledExactlyOnceWith("owner","write",expect.any(Function));
  expect(mocks.generate).toHaveBeenCalledExactlyOnceWith({prompt:data.prompt},"test-only");
 });
 it("does not bill unsupported subjects, viewers or missing providers",async()=>{
  mocks.entry.mockResolvedValue({data:{id:entryId,type:"idea"},error:null});
  expect(await generateMusicPreview(data,db(),"owner")).toMatchObject({ok:false});
  mocks.access.mockResolvedValueOnce({data:false,error:null});
  expect(await generateMusicPreview(data,db(),"owner")).toMatchObject({ok:false});
  mocks.entry.mockResolvedValue({data:{id:entryId,type:"instrument"},error:null});vi.stubEnv("OPENROUTER_API_KEY","");
  expect(await generateMusicPreview(data,db(),"owner")).toMatchObject({ok:false,error:expect.stringContaining("not configured")});
  expect(mocks.charged).not.toHaveBeenCalled();expect(mocks.generate).not.toHaveBeenCalled();
 });
});
