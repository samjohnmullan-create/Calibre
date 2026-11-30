// @vitest-environment node
import { describe,it,expect } from "vitest";
import { identityPaths,identityDescription,setIdentityValue,prioritizeIdentity } from "@/lib/ek/character-identity";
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
