import { z } from "zod";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type CatalogueModel = {
  id: string;
  name?: string;
  pricing?: { prompt?: string; completion?: string };
  architecture?: { input_modalities?: string[]; output_modalities?: string[] };
};

async function readCatalogue(response: Response | null): Promise<CatalogueModel[] | null> {
  if (!response?.ok) {
    await response?.body?.cancel().catch(() => {});
    return null;
  }
  const body = await response.json().catch(() => null) as { data?: CatalogueModel[] } | null;
  return Array.isArray(body?.data) ? body.data.filter(model => typeof model?.id === "string") : null;
}

export const sparkCatalogue = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: admin, error } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (error || !admin) throw new Error("Administrator access required.");

    const runpodConfigured = Boolean(process.env.RUNPOD_API_KEY?.trim());
    const fail = (message: string) => ({
      connected: false, runpodConfigured, models: [], error: message, imageError: message,
    });
    const key = process.env.OPENROUTER_API_KEY?.trim();
    if (!key) return fail("OpenRouter needs OPENROUTER_API_KEY in the Calibre server environment.");

    const headers = { Authorization: "Bearer " + key };
    const request = (path: string) =>
      fetch("https://openrouter.ai/api/v1/" + path, { headers, signal: AbortSignal.timeout(15000) }).catch(() => null);
    const [account, general, images] = await Promise.all([
      request("key"),
      request("models?output_modalities=all").then(readCatalogue),
      request("images/models").then(readCatalogue),
    ]);
    await account?.body?.cancel().catch(() => {});
    if (!account?.ok) {
      return fail(account ? "OpenRouter connection check returned HTTP " + account.status + "." : "OpenRouter could not be reached.");
    }

    const merged = new Map((general ?? []).map(model => [model.id, model]));
    const textToImage = new Set<string>();
    for (const model of images ?? []) {
      const previous = merged.get(model.id);
      const input = model.architecture?.input_modalities ?? previous?.architecture?.input_modalities;
      if (!input?.length || input.includes("text")) textToImage.add(model.id);
      merged.set(model.id, {
        ...previous,
        ...model,
        pricing: model.pricing ?? previous?.pricing,
        architecture: {
          input_modalities: input,
          output_modalities: [...new Set([...(previous?.architecture?.output_modalities ?? []), ...(model.architecture?.output_modalities ?? []), "image"])],
        },
      });
    }
    return {
      connected: true,
      runpodConfigured,
      error: general ? "" : "OpenRouter's general model catalogue could not be loaded.",
      imageError: images ? "" : "OpenRouter's image catalogue could not be loaded.",
      models: [...merged.values()].map(model => ({
        id: model.id,
        name: model.name || model.id,
        input: model.architecture?.input_modalities ?? [],
        output: model.architecture?.output_modalities ?? [],
        dedicatedImage: textToImage.has(model.id),
        prompt: model.pricing?.prompt ?? "",
        completion: model.pricing?.completion ?? "",
      })),
    };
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

const runpodModels = {
  "runpod:sdxl": { endpointId: "m7qp1e8j19141l", endpointName: "calibre-spark-studio", ttl: 1200000 },
  "runpod:flux-schnell": { endpointId: "h9kdaok8xww8x2", endpointName: "calibre-spark-flux-schnell", ttl: 1800000 },
  "runpod:realvisxl": { endpointId: "qivsl84stixz8x", endpointName: "calibre-spark-character-art", ttl: 2700000, checkpoint: "RealVisXL_V5.0_fp16.safetensors" },
  "runpod:illustrious-xl": { endpointId: "qivsl84stixz8x", endpointName: "calibre-spark-character-art", ttl: 2700000, checkpoint: "Illustrious-XL-v1.0.safetensors" },
  "runpod:cyberrealistic-xl": { endpointId: "qivsl84stixz8x", endpointName: "calibre-spark-character-art", ttl: 2700000, checkpoint: "CyberRealisticXLPlay_V5.7.safetensors", tuning: { steps: 28, cfg: 7, sampler_name: "dpmpp_3m_sde", scheduler: "karras" } },
  "runpod:nightvision-xl": { endpointId: "qivsl84stixz8x", endpointName: "calibre-spark-character-art", ttl: 2700000, checkpoint: "nightvisionxl_V900.safetensors", tuning: { steps: 28, cfg: 5, sampler_name: "dpmpp_sde", scheduler: "karras" } },
  "runpod:albedobase-xl": { endpointId: "qivsl84stixz8x", endpointName: "calibre-spark-character-art", ttl: 2700000, checkpoint: "albedobaseXL_v12.safetensors", tuning: { steps: 28, cfg: 5, sampler_name: "dpmpp_sde", scheduler: "karras" } },
  "runpod:proteus-xl": { endpointId: "qivsl84stixz8x", endpointName: "calibre-spark-character-art", ttl: 2700000, checkpoint: "ProteusV0.4.safetensors", tuning: { steps: 28, cfg: 5, sampler_name: "dpmpp_sde", scheduler: "karras" } },
  "runpod:animagine-xl": { endpointId: "qivsl84stixz8x", endpointName: "calibre-spark-character-art", ttl: 2700000, checkpoint: "animagine-xl-3.1.safetensors", tuning: { steps: 28, cfg: 6, sampler_name: "euler_ancestral", scheduler: "normal" } },
} as const;
const runpodModel = z.enum(["runpod:sdxl", "runpod:flux-schnell", "runpod:realvisxl", "runpod:illustrious-xl", "runpod:cyberrealistic-xl", "runpod:nightvision-xl", "runpod:albedobase-xl", "runpod:proteus-xl", "runpod:animagine-xl"]).default("runpod:sdxl");
const runpodJobId = z.string().regex(/^[a-zA-Z0-9-]{1,100}$/);
const imageDimensions = { "1:1": [1024, 1024], "2:3": [832, 1248], "3:2": [1248, 832] } as const;

function sdxlWorkflow(prompt: string, width: number, height: number, seed: number) {
  return {
    "1": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: "sd_xl_base_1.0.safetensors" } },
    "2": { class_type: "CLIPTextEncode", inputs: { text: prompt, clip: ["1", 1] } },
    "3": { class_type: "CLIPTextEncode", inputs: { text: "watermark, blur", clip: ["1", 1] } },
    "4": { class_type: "EmptyLatentImage", inputs: { width, height, batch_size: 1 } },
    "5": {
      class_type: "KSampler",
      inputs: {
        seed: seed, steps: 20, cfg: 7,
        sampler_name: "dpmpp_2m", scheduler: "karras", denoise: 1,
        model: ["1", 0], positive: ["2", 0], negative: ["3", 0], latent_image: ["4", 0],
      },
    },
    "6": { class_type: "VAEDecode", inputs: { samples: ["5", 0], vae: ["1", 2] } },
    "7": { class_type: "SaveImage", inputs: { filename_prefix: "calibre-spark", images: ["6", 0] } },
  };
}

function fluxSchnellWorkflow(prompt: string, width: number, height: number, seed: number) {
  return {
    "5": { class_type: "EmptyLatentImage", inputs: { width, height, batch_size: 1 } },
    "6": { class_type: "CLIPTextEncode", inputs: { text: prompt, clip: ["11", 0] } },
    "8": { class_type: "VAEDecode", inputs: { samples: ["13", 0], vae: ["10", 0] } },
    "9": { class_type: "SaveImage", inputs: { filename_prefix: "calibre-flux", images: ["8", 0] } },
    "10": { class_type: "VAELoader", inputs: { vae_name: "ae.safetensors" } },
    "11": {
      class_type: "DualCLIPLoader",
      inputs: { clip_name1: "t5xxl_fp8_e4m3fn.safetensors", clip_name2: "clip_l.safetensors", type: "flux" },
    },
    "12": {
      class_type: "UNETLoader",
      inputs: { unet_name: "flux1-schnell.safetensors", weight_dtype: "fp8_e4m3fn" },
    },
    "13": {
      class_type: "SamplerCustomAdvanced",
      inputs: { noise: ["25", 0], guider: ["22", 0], sampler: ["16", 0], sigmas: ["17", 0], latent_image: ["5", 0] },
    },
    "16": { class_type: "KSamplerSelect", inputs: { sampler_name: "euler" } },
    "17": { class_type: "BasicScheduler", inputs: { scheduler: "sgm_uniform", steps: 4, denoise: 1, model: ["12", 0] } },
    "22": { class_type: "BasicGuider", inputs: { model: ["12", 0], conditioning: ["6", 0] } },
    "25": { class_type: "RandomNoise", inputs: { noise_seed: seed } },
  };
}

const portraitPresets = {
  studio: "controlled soft studio lighting, refined portrait composition, neutral backdrop",
  cinematic: "cinematic directional lighting, atmospheric depth, restrained film colour grading",
  natural: "soft natural daylight, believable environmental context, organic shadows",
  documentary: "available light, authentic surface imperfections, candid photographic realism",
  editorial: "refined editorial composition, controlled highlights, sophisticated styling",
  "low-key": "low-key directional illumination, deep shadows, selective highlights",
} as const;

function compilePortraitPrompt(subject: string, preset: keyof typeof portraitPresets) {
  return [subject, "photographic portrait, preserve specified identity and species-specific anatomy, realistic biological surface textures, physically plausible material response, coherent lighting, accurate perspective, natural tonal transitions, lifelike detail", portraitPresets[preset]].join(", ");
}

function characterArtWorkflow(
  checkpoint: string,
  prompt: string,
  width: number,
  height: number,
  seed: number,
  pose: "none" | "neutral" | "action",
  transparent: boolean,
  tuning?: { steps: number; cfg: number; sampler_name: string; scheduler: string },
  portraitPreset?: keyof typeof portraitPresets,
) {
  const description = [portraitPreset ? compilePortraitPrompt(prompt, portraitPreset) : prompt, pose !== "none" ? "single full-body figure, entire silhouette visible, head to toe" : "", transparent ? "isolated subject, plain background, clean silhouette" : ""].filter(Boolean).join(", ");
  const workflow: Record<string, { class_type: string; inputs: Record<string, unknown> }> = {
    "1": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: checkpoint } },
    "2": { class_type: "CLIPTextEncode", inputs: { text: description, clip: ["1", 1] } },
    "3": { class_type: "CLIPTextEncode", inputs: { text: portraitPreset ? "plastic textures, waxy surfaces, excessive airbrushing, inconsistent lighting, unintended duplicated features, watermark, unwanted text, compression artifacts, cartoon rendering" : "unintended anatomical distortion, unintended duplicated features, watermark", clip: ["1", 1] } },
    "4": { class_type: "EmptyLatentImage", inputs: { width, height, batch_size: 1 } },
    "5": { class_type: "KSampler", inputs: { seed, ...(portraitPreset ? { steps: 30, cfg: 5.5, sampler_name: "dpmpp_2m", scheduler: "karras" } : tuning ?? { steps: 30, cfg: 5, sampler_name: "dpmpp_sde", scheduler: "karras" }), denoise: 1, model: ["1", 0], positive: ["2", 0], negative: ["3", 0], latent_image: ["4", 0] } },
    "6": { class_type: "VAEDecode", inputs: { samples: ["5", 0], vae: ["1", 2] } },
  };
  if (pose !== "none") {
    workflow["8"] = { class_type: "LoadImage", inputs: { image: "calibre-pose-" + pose + "-" + width + "x" + height + ".png" } };
    workflow["9"] = { class_type: "ControlNetLoader", inputs: { control_net_name: "calibre-openpose-sdxl.safetensors" } };
    workflow["10"] = {
      class_type: "ControlNetApplyAdvanced",
      inputs: { positive: ["2", 0], negative: ["3", 0], control_net: ["9", 0], image: ["8", 0], strength: 0.9, start_percent: 0, end_percent: 0.85 },
    };
    workflow["5"].inputs.positive = ["10", 0];
    workflow["5"].inputs.negative = ["10", 1];
  }
  if (transparent) {
    workflow["11"] = { class_type: "LoadBackgroundRemovalModel", inputs: { bg_removal_name: "birefnet.safetensors" } };
    workflow["12"] = { class_type: "RemoveBackground", inputs: { image: ["6", 0], bg_removal_model: ["11", 0] } };
    workflow["13"] = { class_type: "InvertMask", inputs: { mask: ["12", 0] } };
    workflow["14"] = { class_type: "JoinImageWithAlpha", inputs: { image: ["6", 0], alpha: ["13", 0] } };
    workflow["7"] = { class_type: "SaveAnimatedWEBP", inputs: { images: ["14", 0], filename_prefix: "calibre-character", fps: 1, lossless: true, quality: 100, method: "default" } };
  } else {
    workflow["7"] = { class_type: "SaveImage", inputs: { images: ["6", 0], filename_prefix: "calibre-character" } };
  }
  return workflow;
}

export const sparkRunpodTrial = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => z.discriminatedUnion("action", [
    z.object({
      action: z.literal("start"),
      model: runpodModel,
      prompt: z.string().trim().min(1).max(3000),
      ratio: z.enum(["1:1", "2:3", "3:2"]),
      confirmed: z.literal(true),
      pose: z.enum(["none", "neutral", "action"]).default("none"),
      portraitPreset: z.enum(["studio", "cinematic", "natural", "documentary", "editorial", "low-key"]).optional(),
      transparent: z.boolean().default(false),
    }),
    z.object({ action: z.literal("status"), model: runpodModel, jobId: runpodJobId, transparent: z.boolean().default(false) }),
  ]).parse(value))
  .handler(async ({ context, data }) => {
    const { data: admin, error } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (error || !admin) throw new Error("Administrator access required.");

    const fail = (message: string) => ({ status: "error" as const, error: message });
    const key = process.env.RUNPOD_API_KEY?.trim();
    if (!key) return fail("Add RUNPOD_API_KEY to the calibre-app environment in cPanel and restart the app.");
    const headers = { Authorization: "Bearer " + key, "Content-Type": "application/json" };
    const signal = AbortSignal.timeout(15000);
    const config = runpodModels[data.model];
    const endpoint = "https://api.runpod.ai/v2/" + config.endpointId;
    const jobId = data.action === "status" ? data.jobId : "";
    try {
      let response: Response;
      if (data.action === "start") {
        const [width, height] = imageDimensions[data.ratio];
        const seed = Math.floor(Math.random() * 2 ** 32);
        const buildWorkflow = data.model === "runpod:flux-schnell" ? fluxSchnellWorkflow : sdxlWorkflow;
        const workflow = "checkpoint" in config
          ? characterArtWorkflow(config.checkpoint, data.prompt, width, height, seed, data.pose, data.transparent, "tuning" in config ? config.tuning : undefined, data.model === "runpod:realvisxl" && data.pose === "none" ? data.portraitPreset : undefined)
          : buildWorkflow(data.prompt, width, height, seed);
        response = await fetch(endpoint + "/run", {
          method: "POST", headers, signal,
          body: JSON.stringify({ input: { workflow }, policy: { ttl: config.ttl, ...("tuning" in config ? { executionTimeout: 720000 } : {}) } }),
        });
      } else {
        response = await fetch(endpoint + "/status/" + jobId, { headers, signal });
      }

      if (!response.ok) {
        await response.body?.cancel().catch(() => {});
        if (response.status === 401 || response.status === 403) {
          return fail("Check that the Calibre key has Read/Write access to " + config.endpointName + " in Runpod Credentials.");
        }
        if (jobId && (response.status === 429 || response.status >= 500)) {
          return { status: "pending" as const, jobId };
        }
        return fail("Runpod returned HTTP " + response.status + (jobId ? " for job " + jobId + "." : "."));
      }

      const result = await response.json() as {
        id?: string;
        status?: string;
        output?: { error?: string; images?: Array<{ type?: string; data?: string }> };
      };
      const id = runpodJobId.safeParse(result.id);
      if (!id.success || (jobId && id.data !== jobId)) return fail("Runpod returned an invalid job ID.");
      if (result.status === "IN_QUEUE" || result.status === "IN_PROGRESS") {
        return { status: "pending" as const, jobId: id.data };
      }
      if (result.status !== "COMPLETED") return fail("Runpod generation failed. Job " + id.data + ".");
      if (result.output?.error?.startsWith("Calibre checkpoint download")) {
        return fail("The model download failed on Runpod. Try again later. Job " + id.data + ".");
      }
      const image = result.output?.images?.[0];
      if (image?.type !== "base64" || typeof image.data !== "string" ||
          image.data.length > 16000000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(image.data)) {
        return fail("Runpod returned no valid image preview. Job " + id.data + ".");
      }
      const alphaExpected = "checkpoint" in config && data.transparent;
      const header = Buffer.from(image.data.slice(0, 40), "base64");
      const webp = header.toString("ascii", 0, 4) === "RIFF" && header.toString("ascii", 8, 12) === "WEBP";
      const chunk = header.toString("ascii", 12, 16);
      const alphaWebp = webp && (
        (chunk === "VP8X" && (header[20] & 0x10) !== 0) ||
        (chunk === "VP8L" && header.length >= 25 && header[20] === 0x2f && (header.readUInt32LE(21) & 0x10000000) !== 0)
      );
      if (alphaExpected ? !alphaWebp : !image.data.startsWith("iVBORw0KGgo")) {
        return fail((alphaExpected ? "Runpod returned no transparent WebP." : "Runpod returned no valid PNG preview.") + " Job " + id.data + ".");
      }
      const mime = alphaExpected ? "image/webp" : "image/png";
      return { status: "complete" as const, image: "data:" + mime + ";base64," + image.data };
    } catch {
      if (jobId) return { status: "pending" as const, jobId };
      return fail("Runpod did not confirm submission. Check endpoint activity before retrying.");
    }
  });

export const sparkModelLibrary = createServerFn({method:"GET"}).middleware([requireSupabaseAuth]).handler(async ({context})=>{
  const {data:admin,error}=await context.supabase.rpc("has_role",{_user_id:context.userId,_role:"admin"});
  if(error||!admin) throw new Error("Administrator access required.");
  const {activePortraitLibrary,listCandidates}=await import("./portrait-library.server");
  return {loras:await activePortraitLibrary(),candidates:await listCandidates()};
});
export const sparkModelLibraryAction=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.discriminatedUnion("action",[
  z.object({action:z.literal("settings"),id:z.string().max(80),enabled:z.boolean(),strength:z.number().min(0.1).max(1)}),
  z.object({action:z.literal("submit"),label:z.string().trim().min(1).max(120),source_url:z.string().url().max(1000),family:z.enum(["sdxl","flux","qwen"]),notes:z.string().max(1000)}),
  z.object({action:z.literal("remove"),id:z.string().uuid()})
]).parse(v)).handler(async ({context,data})=>{
  const {data:admin,error}=await context.supabase.rpc("has_role",{_user_id:context.userId,_role:"admin"});
  if(error||!admin) throw new Error("Administrator access required.");
  const lib=await import("./portrait-library.server");
  if(data.action==="settings") await lib.savePortraitSetting(data.id,data.enabled,data.strength);
  else if(data.action==="submit"){const {action,...candidate}=data; await lib.submitCandidate(candidate);}
  else await lib.removeCandidate(data.id);
  return {ok:true};
});

/** Free, administrator-only runtime diagnostic. Check actual routing
 * constants and deployment flags without exposing values or starting jobs. */
export const sparkRuntimeReadiness=createServerFn({method:"GET"}).middleware([requireSupabaseAuth]).handler(async({context})=>{
 const role=await context.supabase.rpc("has_role",{_user_id:context.userId,_role:"admin"});if(role.error||!role.data)throw Error("Administrator access required.");
 const {modelReadiness,queueReadiness,priceReadiness,workerReadiness}=await import("../spark-readiness");
 const {STRUCTURED_TEXT_MODELS,STRUCTURED_VISION_MODEL}=await import("./seed.server");
 const {LORE_REVIEW_MODELS}=await import("../lore-review");
 const {cloudArtworkModels}=await import("./cloud-artwork-models");
 const {ATLAS_FINAL_GPT,ATLAS_FINAL_TENCENT,ATLAS_FINAL_SEEDREAM_45,ATLAS_FINAL_SEEDREAM_55}=await import("../atlas-final-artwork");
 const {DEFAULT_VOICE,STATIC_VOICE_CATALOG,EXTRA_VOICE_MODELS}=await import("../character-voice");
 const {MUSIC_MODEL,MUSIC_PRO_MODEL}=await import("../music-forge");
 const {ALL_COIN_ACTIONS}=await import("../spark-modes");
 const {openRouterArtworkModel}=await import("./openrouter-artwork.server");
 const key=process.env.OPENROUTER_API_KEY?.trim(),runpodKey=process.env.RUNPOD_API_KEY?.trim();
 const request=(path:string)=>key?fetch("https://openrouter.ai/api/v1/"+path,{headers:{Authorization:"Bearer "+key},signal:AbortSignal.timeout(12000)}).catch(()=>null):Promise.resolve(null);
 const [account,general,images,speech,prices]=await Promise.all([request("key"),request("models?output_modalities=all").then(readCatalogue),request("images/models").then(readCatalogue),request("models?output_modalities=speech").then(readCatalogue),context.supabase.from("coin_prices").select("action,coins")]);
 await account?.body?.cancel().catch(()=>{});
 const connected=account?.ok===true,router=!!key;
 const checks:import("../spark-readiness").ReadinessCheck[]=[
 {label:"OpenRouter connection",status:connected?"ready":router?"attention":"missing",detail:connected?"Authenticated account check succeeded. No paid generation was requested.":router?"Account check failed or timed out.":"Server provider key is not configured."},
 priceReadiness(ALL_COIN_ACTIONS,prices.error?null:prices.data),
 modelReadiness("Writing, lore and specialist text",Object.values(STRUCTURED_TEXT_MODELS),connected?general:null),
 modelReadiness("Atlas and visual analysis",[STRUCTURED_VISION_MODEL],connected?general:null),
 modelReadiness("Character reference analysis",["qwen/qwen3.5-35b-a3b"],connected?general:null),
 modelReadiness("Lore review model options",LORE_REVIEW_MODELS.map(m=>m.id),connected?general:null),
 modelReadiness("Artwork, portraits and wardrobe",[openRouterArtworkModel(),...cloudArtworkModels.map(m=>m.id)],connected?images:null),
 modelReadiness("Atlas final-artwork engines",[ATLAS_FINAL_GPT,ATLAS_FINAL_TENCENT,ATLAS_FINAL_SEEDREAM_45,ATLAS_FINAL_SEEDREAM_55],connected?images:null),
 modelReadiness("Voice and narration",[DEFAULT_VOICE.model,...STATIC_VOICE_CATALOG.map(m=>m.id),...EXTRA_VOICE_MODELS],connected?speech:null),
 modelReadiness("Music generation",[MUSIC_MODEL,...(process.env.CALIBRE_LYRIA_PRO==="1"?[MUSIC_PRO_MODEL]:[])],connected?general:null),
 {label:"Sound effects provider",status:process.env.ELEVENLABS_API_KEY?.trim()?"configured":"missing",detail:"Configuration only; sound generation has not been tested."},
 queueReadiness("Background lore reviews",process.env.CALIBRE_DURABLE_LORE_REVIEWS==="1",router),
 queueReadiness("Background character drafts",process.env.CALIBRE_DURABLE_CHARACTER_DRAFTS==="1",router),
 queueReadiness("Background Tencent images",process.env.CALIBRE_DURABLE_TENCENT==="1",router),
 queueReadiness("Background Atlas artwork",process.env.CALIBRE_DURABLE_ATLAS==="1",router),
 queueReadiness("Full background worlds",process.env.CALIBRE_DURABLE_ATLAS==="1"&&process.env.CALIBRE_DURABLE_ATLAS_FULL_WORLD==="1",router),
 queueReadiness("Background audio",process.env.CALIBRE_DURABLE_AUDIO==="1",router),
 queueReadiness("Background scene narration",process.env.CALIBRE_DURABLE_AUDIO==="1"&&process.env.CALIBRE_DURABLE_SCENES==="1",router),
 queueReadiness("Background lore audio and music",process.env.CALIBRE_DURABLE_AUDIO==="1"&&process.env.CALIBRE_DURABLE_LORE_AUDIO==="1",router),
 ];
 if(!runpodKey||process.env.SPARK_RUNPOD_PORTRAITS==="false")checks.push({label:"Runpod portraits",status:"disabled",detail:"Runpod key is absent or portrait support is disabled."});
 else{
  const {portraitEndpoint}=await import("./runpod-portrait.server");
  const health=async(endpoint:string)=>{if(!/^[a-zA-Z0-9_-]+$/.test(endpoint))return null;try{const r=await fetch("https://api.runpod.ai/v2/"+endpoint+"/health",{headers:{Authorization:"Bearer "+runpodKey},signal:AbortSignal.timeout(10000)});if(!r.ok)return null;return await r.json();}catch{return null;}};
  const [sdxl,flux]=await Promise.all([health(portraitEndpoint()),health(portraitEndpoint("flux-dev"))]);
  checks.push(workerReadiness("Runpod SDXL portraits",sdxl),workerReadiness("Runpod FLUX portraits",flux));
 }
 return {checkedAt:new Date().toISOString(),checks};
});
