import {imageSize} from "image-size";
import {renderModelSettings,isGptAtlasRenderer} from "../atlas-render-model";
import {budgetArtworkPrompt,ImagePromptBudgetError,type PreparedImagePrompt} from "./image-prompt-budget";
import {artworkOutputRatio} from "@/lib/ek/artwork-controls";
import { sceneReferenceDirection } from "@/lib/ek/scene-studio";
import { visualGuideDirection } from "@/lib/ek/visual-guide";
import { clothingReferenceDirection } from "@/lib/ek/garment-references";
import { compileModelPrompt } from "./model-prompt";
import { parentalReferenceDirection } from "@/lib/ek/parental-references";
import { getCloudArtworkModel, GROK_IMAGE_MODEL, MUSE_IMAGE_MODEL, TENCENT_IMAGE_MODEL, supportsTencentResolution, type TencentResolution, type TencentAspectRatio, type TencentReferenceMode } from "./cloud-artwork-models";
import {atlasMapTestModel,atlasBenchmarkSettings} from "./atlas-map-benchmark";
import {ATLAS_FINAL_GPT,ATLAS_FINAL_GPT_SIZE,ATLAS_FINAL_MAX_BYTES,ATLAS_FINAL_SEEDREAM_55,ATLAS_FINAL_SEEDREAM_45} from "../atlas-final-artwork";
import { referenceDirection, tencentReferenceDirection } from "@/lib/ek/artwork-reference";
import type { LoadedReference } from "./artwork-reference.server";

const DEFAULT_MODEL = "openai/gpt-image-2.6-flare";
const MODELS = new Set([DEFAULT_MODEL, "openai/gpt-image-2.6-sunburst", "openai/gpt-image-2.5-sunburst", "openai/gpt-image-2.5-flare"]);
const RIVERFLOW = "sourceful/riverflow-v2.6-pro";
const MAX_BYTES = 12 * 1024 * 1024;

export class ArtworkProviderError extends Error {
  constructor(message: string, readonly status = 502) { super(message); }
}

export function checkArtworkReferences(refs: LoadedReference[]) {
  if (refs.length > 4 || refs.reduce((n, ref) => n + ref.image.size, 0) > MAX_BYTES)
    throw new ArtworkProviderError("Use up to four reference images totalling 12 MB for this trial.", 400);
}

type ArtworkOptions = { map?: boolean; atlasEdit?: boolean; mapBenchmark?: boolean; binary?: boolean; requirePngAlpha?: boolean; scene?:boolean; legacyModel?: string; quality?: "medium" | "high" | "max"; nativeAtlasFinal?: boolean; nativeAtlasPng?: boolean; seedreamAtlasFinal?: "2K"|"4K"; cloudResolution?: TencentResolution; tencent?: { aspectRatio?: TencentAspectRatio; seed?: number; referenceMode?: TencentReferenceMode; bodyPose?: string; photographic?: boolean } };

export function prepareOpenRouterArtworkPrompt(prompt: string, model: string, refs: LoadedReference[], options?: ArtworkOptions): PreparedImagePrompt {
  if (options?.map) return budgetArtworkPrompt(prompt,prompt,model);
  const tencent = options?.tencent;
  const parental = refs.some(r=>r.kind==="parent");
  const garments=refs.some(r=>r.kind==="garment");
  const visualGuide=refs.some(r=>r.kind==="pose"||r.kind==="expression"||r.kind==="style");
  const direction = options?.scene ? sceneReferenceDirection(refs) : visualGuide ? visualGuideDirection(refs) : garments ? clothingReferenceDirection(refs) : parental ? parentalReferenceDirection(refs) : tencent?.referenceMode
    ? tencentReferenceDirection(refs, tencent.referenceMode)
    : referenceDirection(refs);
  const pose = tencent?.bodyPose ? "Current body pose: " + tencent.bodyPose : "";
  const photograph = tencent?.photographic ? [
    "OUTPUT MEDIUM: LIVE-ACTION CAMERA PHOTOGRAPH.",
    "Apply the selected photographic lighting, framing and pose. Render a physically present subject in a real scene with natural surface microtexture, plausible reflections, and shadows grounded in the scene lighting.",
    "Keep documented facial geometry, proportions and nonhuman features. Render them as living anatomy with natural variation, without amplifying features into doll or animation proportions. Preserve canonical age.",
    "If reference artwork is supplied, apply its requested identity or composition cues. Use the photographic medium for all surface shading, materials and lighting. Do not reproduce the reference's illustration, animation, airbrushing or CGI finish, even in a close variation.",
  ].join(" ") : "";
  const additions=[direction,pose,photograph].filter(Boolean);
  const full=[options?.scene ? prompt : compileModelPrompt(prompt, model, parental, garments, visualGuide),...additions].filter(Boolean).join("\n\n");
  try{return budgetArtworkPrompt(prompt,full,model,additions);}catch(e){if(e instanceof ImagePromptBudgetError)throw new ArtworkProviderError(e.message,400);throw e;}
}
export function openRouterArtworkPrompt(prompt:string,model:string,refs:LoadedReference[],options?:ArtworkOptions):string{return prepareOpenRouterArtworkPrompt(prompt,model,refs,options).prompt;}

export function openRouterArtworkModel() {
  return process.env.OPENROUTER_IMAGE_MODEL?.trim() || DEFAULT_MODEL;
}

async function imageDeclineReason(response: Response, model: string, promptInfo:PreparedImagePrompt["info"]) {
  const reader = response.body?.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;
  try {
    while (reader && bytes < 16384) {
      const { value, done } = await reader.read();
      if (done) break;
      text += decoder.decode(value.subarray(0, 16384 - bytes), { stream: true });
      bytes += value.length;
    }
  } catch {
    // The HTTP status still identifies a decline if the error body is unavailable.
  } finally {
    await reader?.cancel().catch(() => {});
  }
  let detail = "";
  let bodyId:unknown;
  try {
    const parsed=JSON.parse(text);
    bodyId=parsed?.id;
    const error = parsed?.error;
    detail = [error?.message, typeof error?.metadata?.raw==="object"?JSON.stringify(error.metadata.raw):error?.metadata?.raw, error?.param].filter(x => typeof x === "string").join(" ");
  } catch {}
  const maximum=detail.match(/(?:max(?:imum)?(?:imum)?(?: allowed)?(?: prompt)?(?: length)?(?: is| of)?|limit(?: of)?|at most|not exceed)\s*[:=]?\s*(\d{2,7})\s*(characters?|bytes?|tokens?)/i);
  const lengthInfo="Sent "+promptInfo.sentBytes+" UTF-8 bytes"+(maximum?"; provider reported maximum "+maximum[1]+" "+maximum[2]!.toLowerCase():"")+". No automatic retry was sent.";
  const reason =
    /moderation|safety policy|content.policy|content.filter/i.test(detail) ? "The provider flagged the request under its content policy." :
    /prompt.{0,80}(too long|length|maximum|too many|limit|exceed)|context length/i.test(detail) ? "The provider rejected the prompt length. "+lengthInfo+" Shorten extra direction or use Tencent." :
    /aspect.ratio|resolution|quality parameter/i.test(detail) ? "The provider rejected the requested image settings." :
    /input.reference|reference image|image.format|mime.type|invalid.image/i.test(detail) ? "The provider rejected a reference image or its format." :
    /privacy|data policy|data collection/i.test(detail) ? "OpenRouter reports a provider data-policy restriction." :
    /no (available |eligible )?(endpoints?|providers?)|no provider|routing requirement/i.test(detail) ? "No eligible provider could serve these settings. Select another renderer or check OpenRouter routing and data policy." :
    /timeout|timed out|deadline exceeded/i.test(detail) || response.status===408 || response.status===504 ? "The provider timed out. Check OpenRouter Activity before retrying." :
    response.status===413 ? "The provider rejected the size of the reference request. Try a smaller render frame or lower resolution." :
    response.status===404 ? "No eligible endpoint was found for this model and request." :
    response.status===503 ? "The provider is temporarily unavailable or no endpoint meets the routing requirements." :
    response.status>=500 ? "The provider failed to complete the render. Check OpenRouter Activity before trying again or select another renderer." :
    "OpenRouter declined the request. Check the corresponding entry in OpenRouter Activity.";
  const reference=imageGenerationReference(response.headers.get("X-Generation-Id")??(typeof bodyId==="string"?bodyId:null));
  return (getCloudArtworkModel(model)?.label ?? model) + " (HTTP " + response.status + "). " + reason + reference;
}

// Restrict downloads to the dedicated OpenRouter generated-media buckets or
// Tencent's documented image output bucket. Both path-style and virtual-hosted
// GCS URLs are supported, regardless of regional bucket or signing version.
// Only follow a bounded OpenRouter redirect to a trusted image store.
// Never forward API credentials or expose signed queries.
function trustedAtlasImageUrl(url: URL): boolean {
  if (url.protocol !== "https:" || url.port || url.username || url.password) return false;
  // OpenRouter may return its own delivery URL instead of a direct GCS URL.
  if (url.hostname === "openrouter.ai") return url.pathname.length > 1;
  const bucket = /^openrouter-generated-media(?:-[a-z0-9]+)*$/;
  if (url.hostname === "storage.googleapis.com") {
    const [, name, ...object] = url.pathname.split("/");
    return bucket.test(name ?? "") && object.join("/").length > 0;
  }
  const gcsSuffix = ".storage.googleapis.com";
  if (url.hostname.endsWith(gcsSuffix))
    return bucket.test(url.hostname.slice(0,-gcsSuffix.length)) && url.pathname.length > 1;
  return url.hostname === "aigc-output-image-file-1326893053.cos.ap-guangzhou.myqcloud.com" &&
    url.pathname.length > 1;
}

function imageGenerationReference(generationId: string | null): string {
  return generationId && /^[A-Za-z0-9_-]{1,128}$/.test(generationId) ? " Generation reference: "+generationId+"." : "";
}

async function downloadAtlasImage(value: string, maxBytes: number, signal?: AbortSignal, generationId: string | null = null, label="Tencent"): Promise<Buffer> {
  // Some providers put inline bytes in the URL field instead of b64_json.
  const inline = /^data:image\/(?:png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/i.exec(value);
  if (inline) {
    if (inline[1]!.length > Math.ceil(maxBytes/3)*4) throw new ArtworkProviderError(label+"'s generated image exceeds the image size limit.");
    const bytes = Buffer.from(inline[1]!, "base64");
    if (bytes.length > maxBytes) throw new ArtworkProviderError(label+"'s generated image exceeds the image size limit.");
    return bytes;
  }
  let url: URL;
  try { url = new URL(value); } catch { throw new ArtworkProviderError(label+" returned an invalid image download link."+imageGenerationReference(generationId)); }
  if (!trustedAtlasImageUrl(url)) {
    const host = /^[a-z0-9.-]{1,120}$/.test(url.hostname) ? url.hostname : "unknown";
    const reference = imageGenerationReference(generationId);
    console.warn("Atlas image download host rejected", {model:label,host,generationId:reference ? generationId : undefined});
    throw new ArtworkProviderError(label+" returned an unrecognized image download link (host: "+host+")."+reference+" Check OpenRouter Activity before retrying.");
  }
  let download: Response;
  try {
    const timeout = AbortSignal.timeout(30000);
    const downloadSignal = signal ? AbortSignal.any([signal,timeout]) : timeout;
    // Follow only a first-party delivery redirect to an allowlisted image
    // store. Never follow arbitrary redirects, and never attach the API key.
    const fromRouter = url.hostname === "openrouter.ai";
    download = await fetch(url.href, { redirect:fromRouter?"manual":"error", credentials:"omit", cache:"no-store",signal:downloadSignal });
    if (fromRouter && [301,302,303,307,308].includes(download.status)) {
      const target = download.headers.get("Location");
      await download.body?.cancel().catch(() => {});
      const next = target ? new URL(target,url) : null;
      if (!next || !trustedAtlasImageUrl(next) || next.hostname === "openrouter.ai")
        throw new Error("Untrusted image redirect");
      download = await fetch(next.href,{redirect:"error",credentials:"omit",cache:"no-store",signal:downloadSignal});
    }
  } catch { throw new ArtworkProviderError(label+"'s image was generated but could not be downloaded. Check OpenRouter Activity before trying again."); }
  const reader = download.body?.getReader();
  if (!download.ok || !reader || Number(download.headers.get("Content-Length")) > maxBytes) {
    await reader?.cancel().catch(() => {});
    throw new ArtworkProviderError(label+"'s image download failed or exceeded the image size limit. Check OpenRouter Activity.");
  }
  const chunks: Uint8Array[] = [];
  let received = 0;
  try {
    while (true) {
      const {done,value} = await reader.read();
      if (done) break;
      received += value.byteLength;
      if(received > maxBytes) throw new ArtworkProviderError(label+"'s generated image exceeds the image size limit.");
      chunks.push(value);
    }
  } catch(e) {
    if(e instanceof ArtworkProviderError) throw e;
    throw new ArtworkProviderError(label+"'s image download was interrupted. Check OpenRouter Activity before trying again.");
  } finally { await reader.cancel().catch(() => {}); }
  return Buffer.concat(chunks, received);
}

export async function generateOpenRouterArtwork(
  key: string, prompt: string, size: string, transparent: boolean,
  refs: LoadedReference[], signal?: AbortSignal, selectedModel?: string, options?: ArtworkOptions,
): Promise<Response> {
  checkArtworkReferences(refs);
  const model = selectedModel ?? options?.legacyModel ?? openRouterArtworkModel();
  const benchmark = options?.map && options.mapBenchmark ? atlasBenchmarkSettings(model,size) : null;
  if(options?.mapBenchmark&&!benchmark)throw new ArtworkProviderError("Unsupported Atlas benchmark model or dimensions.",400);
  const benchmarkGpt=benchmark&&model===ATLAS_FINAL_GPT?renderModelSettings(model,size,"high"):null;
  const cloud = getCloudArtworkModel(model) ?? (benchmark ? atlasMapTestModel(model) : undefined);
  if(!supportsTencentResolution(selectedModel,options?.cloudResolution))throw new ArtworkProviderError("Resolution selection is only supported for Tencent.",400);
  if (options?.tencent && model !== TENCENT_IMAGE_MODEL) throw new ArtworkProviderError("These artwork controls require Tencent.", 400);
  const nativeFinal=options?.nativeAtlasFinal===true;
  if(options?.nativeAtlasPng&&!nativeFinal)throw new ArtworkProviderError("Native PNG is available only for Atlas high-resolution artwork.",400);
  if(nativeFinal&&(!options?.map||model!==ATLAS_FINAL_GPT||size!==ATLAS_FINAL_GPT_SIZE||transparent))throw new ArtworkProviderError("Invalid native Atlas final artwork settings.",400);
  const seedreamFinal=options?.seedreamAtlasFinal;
  if(seedreamFinal&&(!options?.map||nativeFinal||transparent||options?.mapBenchmark||options?.cloudResolution||refs.length>4||!(seedreamFinal==="2K"&&model===ATLAS_FINAL_SEEDREAM_55&&size==="2048x1024"||seedreamFinal==="4K"&&model===ATLAS_FINAL_SEEDREAM_45&&size==="4096x2048")))throw new ArtworkProviderError("Invalid Seedream Atlas final resolution or model.",400);
  // Registered edits use two or three aligned inputs. Benchmark models
  // are deliberately limited to one guide, and cannot be reused here.
  const edit=options?.atlasEdit ? renderModelSettings(model,size,options?.quality) : null;
  if(options?.atlasEdit&&(!edit||!options.map||!selectedModel||!refs.length||transparent||
    options.mapBenchmark||options.cloudResolution||options.tencent||nativeFinal||seedreamFinal))
    throw new ArtworkProviderError("Invalid Atlas edit model or dimensions.",400);
  const highRes=nativeFinal||!!seedreamFinal||!!edit||!!benchmarkGpt||model===TENCENT_IMAGE_MODEL&&options?.cloudResolution==="4K";
  const maxBase64=nativeFinal||seedreamFinal?Math.ceil(ATLAS_FINAL_MAX_BYTES/3)*4:(highRes?24:16)*1024*1024;
  const riverflow = model === RIVERFLOW;
  if (riverflow && refs.reduce((n, ref) => n + ref.image.size, 0) > 3_000_000) throw new ArtworkProviderError("Riverflow needs a base figure under 3 MB. Choose GPT Image for larger files.", 400);
  if (selectedModel && !cloud && !edit) throw new ArtworkProviderError("Unknown selected artwork model.", 400);
  if (cloud && (transparent || refs.length > cloud.maxReferences)) throw new ArtworkProviderError("This model requires opaque artwork and supports up to " + cloud.maxReferences + " references.", 400);
  if (!MODELS.has(model) && !cloud && !riverflow && !seedreamFinal && !edit) throw new ArtworkProviderError("The configured artwork model is not supported by this integration.", 503);
  const recraft = model.startsWith("recraft/");
  const aspectRatio = benchmark?.aspectRatio ?? artworkOutputRatio(size,model);
  const cloudSettings = model === GROK_IMAGE_MODEL ? { resolution: "1K", quality: "low" } :
    recraft || model === MUSE_IMAGE_MODEL ? {} : { resolution: benchmark?.resolution ?? options?.cloudResolution ?? "1K" };
  const references = await Promise.all(refs.map(async ref =>
    ({ type: "image_url", image_url: { url: "data:" + ref.image.type + ";base64," + Buffer.from(await ref.image.arrayBuffer()).toString("base64") } })
  ));
  const tencent = options?.tencent;
  const prepared=prepareOpenRouterArtworkPrompt(prompt,model,refs,options);
  const promptHeaders={"X-Spark-Prompt-Mode":prepared.info.mode,"X-Spark-Prompt-Bytes":String(prepared.info.sentBytes),"X-Spark-Prompt-Omitted":String(prepared.info.omittedRecords)};
  // Restore GPT's original inline response and provider-default planning.
  // Still accept a signed URL if the provider supplies one unexpectedly.
  const gptMap=options?.map===true&&isGptAtlasRenderer(model);
  const tencentMap=options?.map===true&&model===TENCENT_IMAGE_MODEL;
  const signedMap=tencentMap||gptMap;
  const deliveryLabel=model===TENCENT_IMAGE_MODEL?"Tencent":model;
  const timeout=AbortSignal.timeout(nativeFinal||edit?300000:highRes?180000:120000);
  const requestSignal=signal?AbortSignal.any([signal,timeout]):timeout;
  let response:Response;
  try { response=await fetch("https://openrouter.ai/api/v1/images", {
    method: "POST",
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json", "HTTP-Referer": "https://calibreco.com.au", "X-Title": "Calibre" },
    body: JSON.stringify({
      model, prompt: prepared.prompt,
      ...(edit ?? benchmarkGpt ?? (nativeFinal ? { size, quality: options?.quality ?? "max", background: "opaque", output_format: options?.nativeAtlasPng?"png":"webp", ...(options?.nativeAtlasPng?{}:{output_compression:100}) } : seedreamFinal ? { resolution:seedreamFinal,aspect_ratio:"2:1",output_format:"jpeg" } : riverflow ? { size, background: transparent ? "transparent" : "opaque", output_format: "webp" } : { aspect_ratio: tencent?.aspectRatio ?? aspectRatio, ...(cloud ? cloudSettings : { quality: options?.quality ?? "medium", background: transparent ? "transparent" : "opaque" }), ...(model.includes("2.6") ? { output_format: "png" } : {}) })),
      n: 1, stream: false,
      ...(tencentMap ? { response_format:"url" } : {}),
      ...(tencent?.seed !== undefined ? { seed: tencent.seed } : {}),
      ...(references.length ? { input_references: references } : {}),
    }),
    signal: requestSignal,
  }); } catch(error) {
    if(signal?.aborted) throw error;
    const timedOut=timeout.aborted || error instanceof Error && error.name==="TimeoutError";
    if(options?.map)console.warn("Atlas image request interrupted",{model,reason:timedOut?"timeout":"network",size,promptBytes:prepared.info.sentBytes,referenceCount:refs.length});
    throw new ArtworkProviderError((getCloudArtworkModel(model)?.label??model)+(timedOut?" did not return an image before the timeout.":" could not be reached or the connection was interrupted.")+" Check OpenRouter Activity before retrying. No automatic retry was sent.",timedOut?504:502);
  }
  if (!response.ok) {
    const status = response.status;
    if(options?.map) {
      const generationId=response.headers.get("X-Generation-Id");
      console.warn("Atlas image provider HTTP failure",{model,status,size,promptBytes:prepared.info.sentBytes,referenceCount:refs.length,generationId:imageGenerationReference(generationId)?generationId:undefined});
    }
    if ([400,403,404,408,413,422].includes(status)||status>=500) {
      const detail=await imageDeclineReason(response,model,prepared.info);
      throw new ArtworkProviderError(detail+" No automatic generation retry was sent.",[400,403,404,408,413,422,503,504].includes(status)?status:502);
    }
    await response.body?.cancel().catch(() => {});
    throw new ArtworkProviderError(status === 401 ? "OpenRouter authentication failed. Check the server API key." :
      status === 402 ? "OpenRouter credits or API key spending allowance are exhausted." :
      status === 429 ? "OpenRouter is rate limited. Try again later." :
      "The image provider could not complete the request.", [400, 401, 402, 403, 422, 429].includes(status) ? status : 502);
  }
  // Bound buffered responses to protect memory on shared hosting.
  const reader = response.body?.getReader();
  if (!reader) throw new ArtworkProviderError("The image provider returned no response body.");
  const decoder = new TextDecoder();
  let raw = "", received = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > maxBase64 + 2 * 1024 * 1024) throw new ArtworkProviderError("The generated image is too large.");
      raw += decoder.decode(value, { stream: true });
    }
    raw += decoder.decode();
  } catch(error) {
    if(error instanceof ArtworkProviderError || signal?.aborted)throw error;
    if(options?.map)console.warn("Atlas image response interrupted",{model,size,received,timeout:timeout.aborted});
    throw new ArtworkProviderError((getCloudArtworkModel(model)?.label??model)+" returned an interrupted image response."+imageGenerationReference(response.headers.get("X-Generation-Id"))+" Check OpenRouter Activity before retrying.",timeout.aborted?504:502);
  } finally { await reader.cancel().catch(() => {}); }
  let body: { data?: { b64_json?: unknown; url?: unknown; error?: unknown }[]; error?: unknown };
  try { body = JSON.parse(raw); } catch { throw new ArtworkProviderError("The image provider returned an invalid response."); }
  const item = body?.data?.[0];
  let b64 = item?.b64_json;
  let bytes: Buffer;
  // Accept the valid inline fallback without performing another request.
  const validInline = typeof b64 === "string" && !!b64 && b64.length <= maxBase64 && /^[A-Za-z0-9+/]+={0,2}$/.test(b64);
  if (validInline) bytes = Buffer.from(b64 as string, "base64");
  else if (signedMap && typeof item?.url === "string") {
    bytes = await downloadAtlasImage(item.url, Math.floor(maxBase64/4)*3, signal, response.headers.get("X-Generation-Id"),deliveryLabel);
    b64 = bytes.toString("base64");
  } else if (signedMap) {
    const generationId=response.headers.get("X-Generation-Id");
    const reference=imageGenerationReference(generationId);
    const detail=body?.error || item?.error ? deliveryLabel+" reported an image generation error." :
      typeof b64 === "string" && b64.length > maxBase64 ? deliveryLabel+" returned an image larger than the supported size." :
      deliveryLabel+" returned no usable image or download link.";
    // Metadata only; never emit prompts, private references, or signed links.
    console.warn("Atlas image response failed", {model,reason:detail, generationId:reference ? generationId : undefined});
    throw new ArtworkProviderError(detail+reference+" Check OpenRouter Activity before retrying. No automatic generation retry was sent.");
  } else throw new ArtworkProviderError("The provider returned no usable inline image.");
  const png = bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  const webp = bytes.subarray(0,4).toString() === "RIFF" && bytes.subarray(8,12).toString() === "WEBP";
  if ((!png && !jpeg && !((cloud || riverflow || nativeFinal || edit || benchmarkGpt) && webp)) || (transparent && !png && !(riverflow && webp))) throw new ArtworkProviderError("The provider returned an unsupported image format.");
  if(edit||benchmarkGpt){
    const settings=edit??benchmarkGpt!;
    const {width,height}=imageSize(bytes);
    const [w,h]=size.split("x").map(Number);
    // Reject a wrong crop or downgraded output inside the refund boundary.
    const wrongSize=settings.size ? width+"x"+height!==settings.size : !width||!height||width*height<w*h*.95;
    if(!width||!height||width*height>16777216||Math.max(width,height)>8192||wrongSize||
      Math.abs(Math.log(width/height/(w/h)))>.01)
      throw new ArtworkProviderError("The renderer returned the wrong map resolution or aspect ratio.");
  }
  if (riverflow && (!webp || (transparent && !webpHasAlpha(bytes)))) throw new ArtworkProviderError("Riverflow did not return a WebP with an alpha channel. Try another generation.");
  if (options?.requirePngAlpha && (!png || !pngHasAlpha(bytes))) throw new ArtworkProviderError("The map token came back without transparency. Try another generation.");
  if (options?.binary) {
    return new Response(new Uint8Array(bytes), {
      headers: { "Content-Type": jpeg ? "image/jpeg" : webp ? "image/webp" : "image/png", "Cache-Control": "private, no-store",...promptHeaders },
    });
  }
  return new Response("event: image_generation.completed\ndata: " + JSON.stringify({ type: "image_generation.completed", b64_json: b64 }) + "\n\n", {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", "X-Image-Format": jpeg ? "jpeg" : webp ? "webp" : "png", "X-Image-Replay": "disabled",...promptHeaders },
  });
}

/** Container-level alpha indication; browser verifies actual transparent and opaque pixels. */
export function webpHasAlpha(bytes: Buffer): boolean {
  if (bytes.length < 21 || bytes.toString("ascii",0,4)!=="RIFF" || bytes.toString("ascii",8,12)!=="WEBP") return false;
  const chunk=bytes.toString("ascii",12,16);
  return (chunk==="VP8X" && bytes.length>=30 && Boolean(bytes[20]&0x10)) || (chunk==="VP8L" && bytes.length>=25 && bytes[20]===0x2f && Boolean(bytes.readUInt32LE(21)&0x10000000));
}


// An indexed or RGB PNG may carry transparency in a tRNS chunk before IDAT.
function pngHasAlpha(bytes: Buffer): boolean {
  if (bytes.length < 33 || bytes.toString("ascii", 12, 16) !== "IHDR") return false;
  if (bytes[25] === 4 || bytes[25] === 6) return true;
  for (let offset = 33; offset + 12 <= bytes.length;) {
    const size = bytes.readUInt32BE(offset);
    const kind = bytes.toString("ascii", offset + 4, offset + 8);
    if (offset + size + 12 > bytes.length || kind === "IDAT") return false;
    if (kind === "tRNS") return size > 0;
    offset += size + 12;
  }
  return false;
}
