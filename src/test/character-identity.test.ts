import { referenceSheetDirection,referenceSheetFacts } from "@/lib/ek/reference-sheet";
// @vitest-environment node
import { describe,it,expect } from "vitest";
import { identityPaths,identityDescription,setIdentityValue,prioritizeIdentity,identityViewDirection,markingEditorOwnsDeepField,supplementalAppearanceFields,LEGACY_SCAR_NOTES_KEY } from "@/lib/ek/character-identity";
import {emptyMarking,upsertMarking} from "@/lib/ek/anatomical-markings";
import { artworkPrompt } from "@/lib/ek/archetypes";
import { remapBackup } from "@/lib/ek/transfer";

describe("canonical character identity",()=>{
  const props=[{key:"_identity_face",value:"world/face.png"},{key:"_identity_body",value:"world/body.png"},{key:"_identity_features",value:"Amber eyes and angular face"},{key:"Age",value:"38"}];
  const sources=[{path:"world/new-cover.png",label:"Cover"},{path:"world/body.png",label:"Body"},{path:"world/face.png",label:"Face"}];
  it("prioritises only pinned images and deduplicates views",()=>{
    expect(prioritizeIdentity(sources,props)).toEqual([sources[2],sources[1]]);
    expect(identityPaths([...props,{key:"_identity_back",value:"world/face.png"}])).toEqual(["world/face.png","world/body.png"]);
    expect(prioritizeIdentity(sources,[])).toEqual(sources);
  });
  it("never uses a path outside the authorized source list",()=>{
    expect(prioritizeIdentity(sources,[{key:"_identity_face",value:"other/face.png"}])).toEqual([]);
  });
  it("keeps other properties intact while changing or clearing identity",()=>{
    expect(setIdentityValue(props,"_identity_face","")).toEqual(props.slice(1));
    expect(setIdentityValue(props,"_identity_face","world/new.png")).toContainEqual({key:"_identity_face",value:"world/new.png"});
  });
  it("uses appearance facts but not private image paths in artwork prompts",()=>{
    expect(identityDescription(props)).toContain("Amber eyes");
    const prompt=artworkPrompt({name:"Archivist",type:"character",properties:props});
    expect(prompt).toContain("CANONICAL CHARACTER APPEARANCE");
    expect(prompt).not.toContain("world/face.png");
  });
  it("clears image pins from cross-world restores, preserving stable appearance facts",()=>{
    const backup=remapBackup({schema:"forgeandink.project",schema_version:2,lore_entries:[{id:"entry",properties:props}]},"new",{newId:()=>"new-entry"});
    expect(backup.lore_entries[0].properties).toEqual(props.slice(2));
  });
});


describe("identity view generation",()=>{
  it("requests a single frontal headshot for the primary face",()=>{
    const d=identityViewDirection("_identity_face");
    expect(d.framing).toBe("headshot");expect(d.pose).toBe("facing forward");expect(d.brief).toContain("One subject");
  });
  it("uses full-length framing for body and side views",()=>{
    expect(identityViewDirection("_identity_body").framing).toBe("full body");
    expect(identityViewDirection("_identity_profile")).toMatchObject({framing:"full body",pose:"side profile"});
  });
  it("does not impose a conflicting frontal pose for rear views",()=>{
    const d=identityViewDirection("_identity_back");expect(d.framing).toBe("full body");expect(d.pose).toBe("automatic");expect(d.brief).toContain("facing completely away");
  });
});


describe("reference sheet studio",()=>{
  it("excludes saved composite sheets from default identity references",()=>{
    const portrait={path:"world/gallery/face.png",label:"Face"};
    const sheet={path:"world/gallery/reference-sheet-123.png",label:"Reference sheet · Generated"};
    expect(prioritizeIdentity([portrait,sheet],[])).toEqual([portrait]);
  });
  it("requests a landscape turnaround without AI lettering",()=>{
    const prompt=referenceSheetDirection("photorealistic");
    expect(prompt).toContain("front full body");expect(prompt).toContain("rear full body");expect(prompt).toContain("No labels");
  });
  it("uses authored facts and skips blank fields",()=>{
    expect(referenceSheetFacts([{key:"Age",value:"38"},{key:"Eyes",value:""},{key:"_identity_marks",value:"Scar"}])).toEqual([{label:"Age",value:"38"},{label:"Scars, markings & distinctive features",value:"Scar"}]);
  });
});

describe("single physical description and marking owner",()=>{
  it("reserves the marking description for the marking editor, not the appearance notes",()=>{
    expect(supplementalAppearanceFields.map(f=>f.key)).toEqual(["_identity_features","_identity_build","_identity_surface"]);
    expect(markingEditorOwnsDeepField("character","vitals","scars")).toBe(true);
    expect(markingEditorOwnsDeepField("ruler","vitals","scars")).toBe(true);
    expect(markingEditorOwnsDeepField("species","vitals","scars")).toBe(false);
    expect(markingEditorOwnsDeepField("character","vitals","voice")).toBe(false);
  });
  it("retains older injury notes without reinterpreting them as new markings",()=>{
    const props=[{key:LEGACY_SCAR_NOTES_KEY,value:"Fell in battle"},{key:"_identity_marks",value:"A star-shaped birthmark"}];
    expect(setIdentityValue(props,"_identity_features","Amber eyes")).toEqual([...props,{key:"_identity_features",value:"Amber eyes"}]);
    expect(referenceSheetFacts(props)).toEqual([{label:"Scars, markings & distinctive features",value:"A star-shaped birthmark"}]);
  });
  it("reuses actual physical traits and only active anatomical details in artwork sheets",()=>{
    let props=upsertMarking([{key:"Age",value:"25"},{key:"Skin tone",value:"Olive"},{key:"Weight",value:"75 kg"}],{...emptyMarking("active"),location:"Left cheek",fromAge:20,referencePath:"private/file.png"});
    props=upsertMarking(props,{...emptyMarking("future"),location:"Future injury",fromAge:30});
    const facts=referenceSheetFacts(props);
    expect(facts).toContainEqual({label:"Skin tone",value:"Olive"});
    expect(facts).toContainEqual({label:"Weight",value:"75 kg"});
    expect(JSON.stringify(facts)).toContain("Left cheek");
    expect(JSON.stringify(facts)).not.toMatch(/Future injury|private\/file\.png/);
  });
  it("does not treat dated changes with an unknown age as active artwork facts",()=>{
    const props=upsertMarking([],{...emptyMarking("dated"),location:"Dated injury",fromAge:20});
    expect(referenceSheetFacts(props)).toEqual([]);
  });
});
