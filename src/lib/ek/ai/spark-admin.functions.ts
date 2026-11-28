import { z } from "zod";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const sparkCatalogue = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: admin, error } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (error || !admin) throw new Error("Administrator access required.");
    const key = process.env.OPENROUTER_API_KEY?.trim();
    if (!key) return { connected: false, models: [], error: "OpenRouter key is not configured on the server." };
    try {
      const headers = { Authorization: "Bearer " + key };
      const [account, catalogue, images] = await Promise.all([
        fetch("https://openrouter.ai/api/v1/key", { headers, signal: AbortSignal.timeout(15000) }),
        fetch("https://openrouter.ai/api/v1/models?output_modalities=all", { headers, signal: AbortSignal.timeout(15000) }),
        fetch("https://openrouter.ai/api/v1/images/models", { headers, signal: AbortSignal.timeout(15000) }).catch(() => null),
      ]);
      if (!account.ok || !catalogue.ok) return { connected: false, models: [], error: "OpenRouter connection check failed (" + account.status + "/" + catalogue.status + ")." };
      const body = await catalogue.json() as { data?: Array<{ id: string; name: string; pricing?: { prompt?: string; completion?: string }; architecture?: { input_modalities?: string[]; output_modalities?: string[] } }> };
      const imageBody = images?.ok ? await images.json().catch(() => null) as typeof body : null;
      const merged = new Map((body.data ?? []).map(m => [m.id, m]));
      for (const m of imageBody?.data ?? []) {
        const previous = merged.get(m.id);
        merged.set(m.id, { ...previous, ...m, pricing: m.pricing ?? previous?.pricing, architecture: { input_modalities: [...new Set([...(previous?.architecture?.input_modalities ?? []), ...(m.architecture?.input_modalities ?? [])])], output_modalities: [...new Set([...(previous?.architecture?.output_modalities ?? []), ...(m.architecture?.output_modalities ?? []), "image"])] } });
      }
      return { connected: true, error: imageBody ? "" : "Dedicated image catalogue unavailable; showing general models.", models: [...merged.values()].filter(m => typeof m.id === "string").map(m => ({ id: m.id, name: m.name || m.id, input: m.architecture?.input_modalities ?? [], output: m.architecture?.output_modalities ?? [], dedicatedImage: !!imageBody?.data?.some(i => i.id === m.id), prompt: m.pricing?.prompt ?? "", completion: m.pricing?.completion ?? "" })) };
    } catch { return { connected: false, models: [], error: "OpenRouter could not be reached." }; }
  });

export const sparkImageTrial = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({model:z.string().max(200).regex(/^[a-zA-Z0-9_.:/-]+$/),prompt:z.string().trim().min(1).max(3000),ratio:z.enum(["1:1","2:3","3:2"]),confirmed:z.literal(true)}).parse(v))
  .handler(async ({context,data}) => {
    const {data:admin,error} = await context.supabase.rpc("has_role",{_user_id:context.userId,_role:"admin"});
    if(error || !admin) throw new Error("Administrator access required.");
    const key=process.env.OPENROUTER_API_KEY?.trim();
    const start=Date.now();
    const fail=(error:string,cost:number|null=null)=>({image:"",error,cost,ms:Date.now()-start});
    if(!key) return fail("OpenRouter is not configured.");
    const headers={Authorization:"Bearer "+key,"Content-Type":"application/json","HTTP-Referer":"https://calibreco.com.au","X-Title":"Calibre Image Lab"};
    try {
      const catalog=await fetch("https://openrouter.ai/api/v1/images/models",{headers,signal:AbortSignal.timeout(15000)});
      if(!catalog.ok) return fail("Could not verify image model.");
      const list=await catalog.json() as {data?:{id:string}[]};
      if(!list.data?.some(m=>m.id===data.model)) return fail("Model is not available on the dedicated Image API.");
      const res=await fetch("https://openrouter.ai/api/v1/images",{method:"POST",headers,body:JSON.stringify({model:data.model,prompt:data.prompt,aspect_ratio:data.ratio,response_format:"url"}),signal:AbortSignal.timeout(120000)});
      if(!res.ok){await res.body?.cancel();return fail("Provider returned HTTP "+res.status+". Check model requirements and credits.");}
      const reader=res.body?.getReader();
      if(!reader) return fail("Empty provider response.");
      let raw="",bytes=0;const decoder=new TextDecoder();
      try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>18*1024*1024)return fail("Image response too large.");raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();}finally{await reader.cancel().catch(()=>{});}
      const result=JSON.parse(raw) as {data?:{url?:string;b64_json?:string;media_type?:string}[];usage?:{cost?:number}};
      const cost=typeof result.usage?.cost==="number"?result.usage.cost:null;
      const item=result.data?.[0];
      let image="";
      if(item?.url && /^https:\/\//.test(item.url)) image=item.url;
      else if(item?.b64_json && /^[A-Za-z0-9+/]+={0,2}$/.test(item.b64_json) && item.media_type && ["image/png","image/jpeg","image/webp","image/gif"].includes(item.media_type)) image="data:"+item.media_type+";base64,"+item.b64_json;
      if(!image)return fail("No supported preview returned. Generation may have been billed.",cost);
      return {image,error:"",cost,ms:Date.now()-start};
    }catch{return fail("Request failed or timed out. Check OpenRouter activity before retrying.");}
  });
