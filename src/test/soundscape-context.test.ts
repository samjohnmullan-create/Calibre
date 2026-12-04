import {describe,it,expect} from "vitest";
import {soundscapeCandidates,reviewedSoundscape} from "@/lib/ek/soundscape-context";
import {defaultSoundBrief} from "@/lib/ek/sound-forge";
const root={id:"a",project_id:"world",name:"Forest",type:"biome",is_secret:false,properties:[] as {key:string;value:string}[]};
const wolf={...root,id:"b",type:"fauna",name:"Moon wolf",properties:[{key:"Habitat",value:"Pine woods"}]};
const edge={project_id:"world",source_id:"b",target_id:"a",valid_from:10,valid_to:20};
describe("soundscape context",()=>{
 it("uses eligible connected lore only",()=>{expect(soundscapeCandidates(root,[root,wolf],[edge],"world",15)).toEqual([wolf]);expect(soundscapeCandidates(root,[root,wolf],[edge],"world",21)).toEqual([]);expect(soundscapeCandidates(root,[root,{...wolf,is_secret:true}],[edge],"world",15)).toEqual([]);expect(soundscapeCandidates(root,[root,{...wolf,properties:[{key:"_canon_status",value:"draft"}]}],[edge],"world",15)).toEqual([]);});
 it("builds a bounded editable prompt only from selected candidates",()=>{const r=reviewedSoundscape(defaultSoundBrief("biome"),root,[wolf],["b","other"]);expect(r.prompt).toContain("Moon wolf");expect(r.prompt).toContain("Pine woods");expect(r.included).toEqual(["b"]);expect(r.prompt.length).toBeLessThanOrEqual(450);expect(reviewedSoundscape(defaultSoundBrief("biome"),root,[wolf],[]).prompt).not.toContain("Moon wolf");});
});
