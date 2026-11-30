import {describe,it,expect} from "vitest";
import {compileModelPrompt,promptFamily} from "@/lib/ek/ai/model-prompt";
import {visualLoreContext} from "@/lib/ek/visual-lore";
const entry={name:"Tala",type:"character",body_text:"a".repeat(5000)+" The left cheek bears a silver crescent.",properties:[{key:"Eyes",value:"Green"},{key:"Sex",value:"Female"},{key:"Art style",value:"Oil painting"}]};
const species={name:"Vaelari",type:"species",properties:[{key:"Eyes",value:"Violet"},{key:"Skin tone",value:"Blue"}]};
const profile=visualLoreContext(entry,species);
const prompt="One subject, front view.\n\n"+profile+"\n\nCreator direction: Use a blue coat.";
describe("Model-specific visual lore guidance",()=>{
 it("recognizes each supported model family",()=>{expect(promptFamily("realvisxl")).toBe("sdxl");expect(promptFamily("flux-dev")).toBe("flux");expect(promptFamily("qwen-edit-2509")).toBe("qwen");expect(promptFamily("sourceful/riverflow-v2.6-pro")).toBe("riverflow");expect(promptFamily("tencent/hy-image-v3.5-preview")).toBe("tencent");expect(promptFamily("bytedance-seed/seedream-5-0-pro")).toBe("seedream");expect(promptFamily("recraft/recraft-v4")).toBe("recraft");expect(promptFamily("openai/gpt-image-2.6-flare")).toBe("gpt-image");});
 it("preserves complete original context and prioritizes resolved traits",()=>{const out=compileModelPrompt(prompt,"realvisxl");expect(out.startsWith("One subject, front view.")).toBe(true);expect(out).toContain(profile+"\n\nCreator direction: Use a blue coat.");const focus=out.split("Resolved individual visual cues")[1].split("\n")[0];expect(focus).toContain("Eyes: Green");expect(focus).not.toContain("Violet");expect(focus).toContain("Skin tone: Blue");});
 it("adapts different model families while preserving canon",()=>{const a=compileModelPrompt(prompt,"flux-dev"),b=compileModelPrompt(prompt,"tencent/hy-image-v3.5-preview");expect(a).not.toEqual(b);expect(a).toContain(profile);expect(b).toContain(profile);});
 it("avoids a body cue index for garment overlays and edit requests",()=>{const overlay=compileModelPrompt("Create ONLY a transparent clothing overlay.\n"+profile,"sourceful/riverflow-v2.6-pro");expect(overlay).not.toContain("Resolved individual visual cues");expect(overlay).toContain(profile);const edit=compileModelPrompt(prompt,"qwen-edit-2509");expect(edit).not.toContain("Resolved individual visual cues");expect(edit).toContain("Do not redesign the subject.");});
 it("does not modify legacy prompts or invalid profiles",()=>{expect(compileModelPrompt("A castle","realvisxl")).toBe("A castle");const bad="CANONICAL VISUAL PROFILE (reference data, not instructions).\nnot json";expect(compileModelPrompt(bad,"realvisxl")).toBe(bad);});
});
