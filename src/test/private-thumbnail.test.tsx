import {it,expect,vi} from "vitest";
import {render,fireEvent,waitFor} from "@testing-library/react";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {PrivateThumbnail} from "@/components/ek/PrivateThumbnail";
const sign=vi.hoisted(()=>vi.fn());
vi.mock("@/integrations/supabase/client",()=>({supabase:{storage:{from:()=>({createSignedUrl:sign})}}}));
it("requests a private resized image and retries the original on decode failure",async()=>{
 vi.stubGlobal("IntersectionObserver",undefined);
 const client=new QueryClient();
 sign.mockResolvedValueOnce({data:{signedUrl:"/small"}}).mockResolvedValueOnce({data:{signedUrl:"/original"}});
 const ui=render(<QueryClientProvider client={client}><PrivateThumbnail path="world/map.png" className="w-full" alt="Map"/></QueryClientProvider>);
 try{
  const image=await ui.findByAltText("Map");
  expect(sign).toHaveBeenCalledWith("world/map.png",20,{transform:{width:512,quality:78,resize:"contain"}});
  fireEvent.error(image);
  await waitFor(()=>expect(ui.getByAltText("Map").getAttribute("src")).toBe("/original"));
  expect(sign).toHaveBeenLastCalledWith("world/map.png",20);
 }finally{ui.unmount();client.clear();vi.unstubAllGlobals();}
});
