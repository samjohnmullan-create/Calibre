import {describe,it,expect} from "vitest";
import {publicationArchive,importPublicationArchive,editionChanges,readerEntryMatches,readerDestination,directoryQuery} from "@/lib/ek/open-worlds-curation";
import type {PublicationDraft,ReaderWorld} from "@/lib/ek/open-worlds";
const p="00000000-0000-4000-8000-000000000001",a="00000000-0000-4000-8000-000000000002",b="00000000-0000-4000-8000-000000000003";
const draft:PublicationDraft={title:"World",introduction:"Welcome",theme:"hearth",entries:[{id:a,excerpt:"Approved",spoiler:false}],maps:[]};
describe("open worlds curation",()=>{
 it("imports only same-world draft content without any publication credentials",()=>{const raw=JSON.stringify(publicationArchive(p,draft));expect(importPublicationArchive(raw,p)).toEqual(draft);expect(()=>importPublicationArchive(raw,b)).toThrow();expect(()=>importPublicationArchive(JSON.stringify({...publicationArchive(p,draft),code:"private"}),p)).toThrow();});
 it("identifies revisions without publishing",()=>{const changed={...draft,entries:[{...draft.entries[0]!,spoiler:true},{id:b,excerpt:"New",spoiler:false}]};expect(editionChanges(draft,changed)).toMatchObject({changed:1,added:1,removed:0,presentation:false});});
 it("keeps unrevealed spoiler names out of search and visible ordering",()=>{const world:ReaderWorld={...draft,entries:[{id:a,name:"Zebra",type:"place",excerpt:"Visible",spoiler:false},{id:b,name:"A secret",type:"place",excerpt:"Twist",spoiler:true}],maps:[]};expect(readerEntryMatches(world,"secret","",[])).toEqual([]);expect(readerEntryMatches(world,"","",[]).map(e=>e.id)).toEqual([a,b]);expect(readerDestination(world,b,undefined).tab).toBe("lore");expect(readerDestination(world,"foreign",undefined).entry).toBe("");});
 it("bounds directory search and strips filter operators",()=>{expect(directoryQuery(new URLSearchParams({q:"a%,(visibility.eq.private)",page:"999"}))).toEqual({words:["a","visibility","eq","private"],page:100,offset:2400});expect(directoryQuery(new URLSearchParams({page:"-1"})).page).toBe(0);});
});
