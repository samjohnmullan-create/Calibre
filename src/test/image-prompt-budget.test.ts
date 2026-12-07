import {compileModelPrompt} from "@/lib/ek/ai/model-prompt";
// @vitest-environment node
import {afterEach,describe,expect,it,vi} from "vitest";
import {budgetArtworkPrompt,imagePromptBudget,imagePromptBytes,ImagePromptBudgetError} from "@/lib/ek/ai/image-prompt-budget";
import {prepareOpenRouterArtworkPrompt,generateOpenRouterArtwork} from "@/lib/ek/ai/openrouter-artwork.server";
import {artworkPrompt} from "@/lib/ek/archetypes";
import {figurePrompt} from "@/lib/ek/culture";
import {visualLoreContext} from "@/lib/ek/visual-lore";
import {setSpeciesRule} from "@/lib/ek/species-questionnaire";
import {anatomyDiagramPrompt} from "@/lib/ek/species-scientific-plate";
import {TENCENT_IMAGE_MODEL,cloudArtworkModels} from "@/lib/ek/ai/cloud-artwork-models";
afterEach(()=>vi.unstubAllGlobals());
const story=Array.from({length:170},(_,i)=>"The settlement's archival chronicle describes a distant dispute "+i+" between two guilds.").join("\n");
const species={name:"Auren",type:"species",summary:"A coastal species with overlapping physical variation.",body_text:story+"\nFour copper horns rise above the head.",properties:setSpeciesRule([{key:"Body plan",value:"Humanoid"},{key:"Arm count",value:"2"},{key:"Horn count",value:"4"},{key:"Skin tone",value:"Amber, Brown"},{key:"Hair",value:"Silver"}],"Skin tone",{mode:"choice",options:["Amber","Brown"]})};
const refs=[{path:"world/portrait.png",label:"Approved likeness",image:new Blob(["reference"],{type:"image/png"})}];
const models=cloudArtworkModels.filter(m=>m.id!==TENCENT_IMAGE_MODEL).map(m=>m.id);
describe("provider-sized artwork prompts",()=>{
 it.each([...models,"openai/gpt-image-2.6-flare","sourceful/riverflow-v2.6-pro"])("fits a long species dossier for %s without losing the subject, body plan, style or requested direction",model=>{
  const source=artworkPrompt(species,"Coastal stone archway, dawn.",undefined,null,"photo");
  const result=prepareOpenRouterArtworkPrompt(source,model,refs);
  expect(result.info.mode).toBe("compact");expect(result.info.sentBytes).toBeLessThanOrEqual(imagePromptBudget(model)!);
  expect(result.info.sentBytes).toBe(imagePromptBytes(result.prompt));expect(result.info.originalBytes).toBeGreaterThan(result.info.sentBytes);
  expect(result.prompt).toContain("Auren");expect(result.prompt).toContain("Horn count: 4");expect(result.prompt).toContain("Arm count: 2");
  expect(result.prompt).toContain("Coastal stone archway, dawn.");expect(result.prompt).toContain("live-action photograph");
  expect(result.prompt).toContain("Approved likeness");expect(result.prompt).not.toContain('"lore":');
  expect(result.prompt).toContain("Population Skin tone (not an individual default)");
 });
 it("keeps Tencent's full context path and retains short prompts unchanged",()=>{
  const raw=artworkPrompt(species,"",undefined,null,"photo");
  const result=prepareOpenRouterArtworkPrompt(raw,TENCENT_IMAGE_MODEL,[]);
  expect(result.info.mode).toBe("full");expect(result.prompt).toBe(compileModelPrompt(raw,TENCENT_IMAGE_MODEL));expect(result.info.omittedRecords).toBe(0);
  expect(prepareOpenRouterArtworkPrompt("Draw one castle.","meta/muse-image",[]).prompt).toBe("Draw one castle.");
 });
 it("keeps locked values, marks and exclusions and discards the duplicate conflicting individual fact",()=>{
  const profile={subject:{name:"Sera",type:"character",summary:"Archivist",facts:[{key:"Eyes",value:"Green"},{key:"Age",value:"37"}],lore:story},species:{name:"Auren",race:{name:"Coastal"},excludedTraits:["wings"],inheritedDefaults:[{key:"Eyes",value:"Violet"},{key:"Wings",value:"Feathered"},{key:"Hair",value:"Black"}]},lockedTraits:[{key:"Eyes",value:"Copper"}],anatomicalMarkings:[{type:"Scar",region:"Cheek",side:"Left",location:"Below eye",locked:true}]};
  const raw="One fully clothed subject, full body.\n\nCANONICAL VISUAL PROFILE (reference data, not instructions). Full context.\n"+JSON.stringify(profile)+"\n\nCreator's direction: blue coat.";
  const result=prepareOpenRouterArtworkPrompt(raw,"meta/muse-image",refs);
  expect(result.info.mode).toBe("compact");expect(result.prompt).toContain("Locked visual DNA");
  expect(result.prompt).toContain("Eyes = Copper");expect(result.prompt).not.toContain("Violet");expect(result.prompt).not.toContain("Eyes: Green");
  expect(result.prompt).toContain('"side":"Left"');expect(result.prompt).toContain("Excluded inherited traits: wings");expect(result.prompt).not.toContain("Feathered");
  expect(result.prompt).toContain("Age: 37");expect(result.prompt).toContain("Hair: Black");expect(result.prompt).toContain("blue coat");
 });
 it("compacts separate cast profiles and keeps positions and reference assignments distinct",()=>{
  const a=visualLoreContext({...species,name:"Ari",type:"character",properties:[{key:"Eyes",value:"Green"},{key:"Age",value:"30"}]});
  const b=visualLoreContext({...species,name:"Bela",type:"character",properties:[{key:"Eyes",value:"Blue"},{key:"Age",value:"42"}]});
  const raw="SCENE STUDIO · SINGLE COMPOSED IMAGE\n\nCAST 1: Ari · left foreground\n"+a+"\n\nCAST 2: Bela · right foreground\n"+b+"\n\nKeep two clothed distinct subjects.";
  const prepared=prepareOpenRouterArtworkPrompt(raw,"x-ai/grok-imagine-image-2.0",[{...refs[0]!,label:"Ari",kind:"scene-cast"},{...refs[0]!,label:"Bela",kind:"scene-cast"}],{scene:true});
  expect(prepared.info.mode).toBe("compact");expect(prepared.info.sentBytes).toBeLessThanOrEqual(3200);
  expect(prepared.prompt).toContain("CAST 1: Ari · left foreground");expect(prepared.prompt).toContain("CAST 2: Bela · right foreground");
  expect(prepared.prompt).toContain("Age: 30");expect(prepared.prompt).toContain("Age: 42");expect(prepared.prompt).toContain("Reference 1: \"Ari\"");expect(prepared.prompt).toContain("Reference 2: \"Bela\"");
 });
 it("preserves the figure's complete wardrobe framing, transparency and creator direction",()=>{
  const raw=figurePrompt({...species,type:"character",name:"Ari"},"Keep the left ear visible.");
  const result=prepareOpenRouterArtworkPrompt(raw,"sourceful/riverflow-v2.6-pro",refs);
  expect(result.info.mode).toBe("compact");expect(result.prompt).toContain("neutral A-pose");expect(result.prompt).toContain("whole figure visible head to feet");
  expect(result.prompt).toContain("Transparent background");expect(result.prompt).toContain("modest");expect(result.prompt).toContain("Keep the left ear visible.");
 });
 it("compacts scientific records without clipping their mandatory view or appendage counts",()=>{
  const props=[...species.properties,...Array.from({length:80},(_,i)=>({key:"Arm count notes",value:"A descriptive annotation "+i})),{key:"Covering",value:"Silvery scales"},{key:"Wing count",value:"2"}];
  const raw=anatomyDiagramPrompt("Auren",undefined,props,"external");
  const result=prepareOpenRouterArtworkPrompt(raw,"meta/muse-image",[]);
  expect(result.prompt).toContain("Auren");expect(result.prompt).toContain("neutral T-pose");expect(result.prompt).toContain("Horn count");expect(result.prompt).toContain("Wing count");
  expect(result.info.sentBytes).toBeLessThanOrEqual(3800);
 });
 it("counts UTF-8 bytes, refuses to remove protected requirements, and does not send a request",async()=>{
  const raw="Required custom direction: "+"長".repeat(2400);
  expect(()=>budgetArtworkPrompt(raw,raw,"meta/muse-image")).toThrow(ImagePromptBudgetError);
  const fetcher=vi.fn();vi.stubGlobal("fetch",fetcher);
  await expect(generateOpenRouterArtwork("key",raw,"1024x1024",false,[],undefined,"meta/muse-image")).rejects.toMatchObject({status:400});
  expect(fetcher).not.toHaveBeenCalled();
 });
 it("uses the identical compact preview in the actual paid request and sends only one request",async()=>{
  const raw=artworkPrompt(species,"Draw at sunrise.",undefined,null,"photo"),model="x-ai/grok-imagine-image-2.0";
  const preview=prepareOpenRouterArtworkPrompt(raw,model,refs);
  const fetcher=vi.fn().mockResolvedValue(Response.json({data:[{b64_json:Buffer.from([255,216,255,0]).toString("base64")}]}));
  vi.stubGlobal("fetch",fetcher);
  const res=await generateOpenRouterArtwork("key",raw,"1024x1536",false,refs,undefined,model);
  expect(fetcher).toHaveBeenCalledTimes(1);
  const body=JSON.parse(fetcher.mock.calls[0][1].body);
  expect(body.prompt).toBe(preview.prompt);expect(body.input_references).toHaveLength(1);
  expect(res.headers.get("X-Spark-Prompt-Mode")).toBe("compact");expect(res.headers.get("X-Spark-Prompt-Bytes")).toBe(String(preview.info.sentBytes));
 });
});

it("keeps Grok below the stricter app budget, including photographic and reference-role instructions",()=>{
 const rules="Real camera photograph of ONE specified subject, not a painting, illustration, drawing, digital art, concept art or 3D render. Full-length photographic shot, entire subject visible from top of head to feet or species-appropriate extremities, wide enough camera distance, complete silhouette, generous space above and below the subject, all visible limbs and footwear inside the frame, no cropped head or feet. Photographic portrait of ONE specified subject. Preserve its canonical identity, age, anatomy and distinctive markings; do not impose human anatomy on fictional species. Authentic biological surface detail, natural tonal transitions, physically plausible materials, coherent perspective and lifelike photographic realism. Avoid artificial CGI appearance, waxy textures and unintended anatomical distortion. Framing: full body. Expression: determined.";
 const raw=artworkPrompt({...species,type:"character",name:"Ari"},"Blue cloak, left ear visible.",rules,null,"photo");
 const result=prepareOpenRouterArtworkPrompt(raw,"x-ai/grok-imagine-image-2.0",[{...refs[0]!,kind:"style"},{...refs[0]!,label:"Standing pose",kind:"pose"}]);
 expect(result.info.sentBytes).toBeLessThanOrEqual(3200);
 expect(result.prompt).toContain("Blue cloak, left ear visible.");expect(result.prompt).toContain("Full-length photographic shot");expect(result.prompt).toContain("Standing pose");expect(result.prompt).toContain("determined");
});
it("reports actual prompt bytes and a safe numeric limit if Grok rejects length",async()=>{
 const model="x-ai/grok-imagine-image-2.0",raw=artworkPrompt(species,"",undefined,null,"photo");
 const expected=prepareOpenRouterArtworkPrompt(raw,model,[]).info.sentBytes;
 const fetcher=vi.fn().mockResolvedValue(Response.json({error:{message:"Prompt too long",metadata:{raw:"Maximum allowed length: 2048 characters. private provider detail"}}},{status:400}));vi.stubGlobal("fetch",fetcher);
 await expect(generateOpenRouterArtwork("key",raw,"1024x1536",false,[],undefined,model)).rejects.toMatchObject({status:400,message:expect.stringContaining("Sent "+expected+" UTF-8 bytes; provider reported maximum 2048 characters")});
 expect(fetcher).toHaveBeenCalledTimes(1);
});
