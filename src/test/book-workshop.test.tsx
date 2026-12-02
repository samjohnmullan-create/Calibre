import {render,screen,fireEvent} from "@testing-library/react";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {expect,it,vi} from "vitest";
import {BookWorkshop} from "@/components/ek/write/BookWorkshop";
import {blankProfile,readProfile} from "@/lib/ek/manuscript-style";
const mock=vi.hoisted(()=>({generate:vi.fn(),write:vi.fn().mockResolvedValue({error:null})}));
vi.mock("@/lib/ek/ai/manuscript.functions",()=>({planManuscript:mock.generate}));
vi.mock("@/lib/ek/studio-data",()=>({ideasQuery:()=>({queryKey:["ideas"],queryFn:async()=>[{text:"A watch stops",chapter_id:null,used:false}]})}));
vi.mock("@/lib/ek/api",()=>({useLoreIndex:()=>({data:[]})}));
vi.mock("@/components/ek/SparkButton",()=>({SparkButton:({actions,...props}:any)=><button {...props}/>}));
vi.mock("@/integrations/supabase/client",()=>({supabase:{from:()=>{const query={select:()=>query,eq:()=>query,maybeSingle:async()=>({data:null}),upsert:mock.write};return query;}}}));
it("loads old manuscripts with an empty profile and preserves a saved profile",()=>{
 expect(readProfile()).toEqual(blankProfile);
 expect(readProfile(JSON.stringify({...blankProfile,genre:"Gothic mystery"})).genre).toBe("Gothic mystery");
});
it("sends genre and ideas to Spark and only inserts reviewed, selected chapters",async()=>{
 mock.generate.mockResolvedValue({ok:true,text:"",chapters:[{title:"The watch",summary:"Callum hears a voice."},{title:"The door",summary:"He turns."}]});
 render(<QueryClientProvider client={new QueryClient()}><BookWorkshop bookId="book" projectId="world" chapters={[]}/></QueryClientProvider>);
 fireEvent.change(await screen.findByLabelText("Primary genre"),{target:{value:"Mystery"}});
 fireEvent.click(screen.getByText("Suggest book outline"));
 await screen.findByText("Keep chapter 2");
 expect(mock.generate.mock.calls[0][0].data.profile.genre).toBe("Mystery");
 expect(mock.generate.mock.calls[0][0].data.material).toContain("A watch stops");
 expect(mock.write).not.toHaveBeenCalled();
 fireEvent.click(screen.getByLabelText("Keep chapter 2"));
 fireEvent.click(screen.getByText("Add selected chapters"));
 expect(mock.write.mock.calls[0][0]).toHaveLength(1);
 expect(mock.write.mock.calls[0][0][0].title).toBe("The watch");
});
