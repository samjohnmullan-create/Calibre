import {describe,it,expect} from "vitest";
import {buildProjectArtwork,fileMedia,filterProjectMedia,mergeMedia,mediaKind} from "@/lib/ek/project-media";
const project="world",path="world/gallery/hero/image.webp";
const entry=(overrides:Record<string,unknown>={})=>({id:"hero",project_id:project,type:"character",name:"Hero",cover_path:path,properties:[{key:"Clothing image",value:path},{key:"Token image",value:path}],created_at:"2026-01-01",updated_at:"2026-01-03",tags:["royal"],is_secret:false,...overrides}) as Parameters<typeof buildProjectArtwork>[1][number];
describe("project media gallery",()=>{
 it("deduplicates a cover, gallery and specialist assignments while keeping their collections",()=>{
  const result=buildProjectArtwork(project,[entry()],[{project_id:project,lore_entry_id:"hero",storage_path:path,caption:"Portrait",created_at:"2026-01-02"}],[],[],true);
  expect(result).toHaveLength(1);expect(result[0].collections).toEqual(expect.arrayContaining(["Characters","Wardrobe","Atlas","Tokens"]));expect(result[0].captions).toContain("Portrait");expect(result[0].links).toHaveLength(1);
 });
 it("rejects foreign paths, foreign rows, hidden entries and non-media documents",()=>{
  const other=entry({id:"secret",is_secret:true,cover_path:"world/gallery/secret/hidden.png",properties:[]});
  const result=buildProjectArtwork(project,[entry({cover_path:"foreign/image.png",properties:[]}),other],[{project_id:project,lore_entry_id:"hero",storage_path:"world/../foreign.png",caption:"bad",created_at:""},{project_id:project,lore_entry_id:"hero",storage_path:"world/map.json",caption:"data",created_at:""},{project_id:"foreign",lore_entry_id:"hero",storage_path:path,caption:"foreign",created_at:""}],[],[],false);
  expect(result).toEqual([]);expect(mediaKind("world/a.mp4")).toBe("video");
 });
 it("retains historical and current map artwork with one record per path",()=>{
  const map={id:"map",project_id:project,name:"Atlas",image_path:"world/map/new.png",lore_entry_id:null,created_at:"2026-01-01"};
  const result=buildProjectArtwork(project,[],[],[map],[{project_id:project,map_id:"map",storage_path:"world/map/old.png",version:1,created_at:"2026-01-01"},{project_id:project,map_id:"map",storage_path:map.image_path,version:2,created_at:"2026-01-02"}],true);
  expect(result).toHaveLength(2);expect(result.every(a=>a.collections.includes("Atlas"))).toBe(true);
 });
 it("searches source labels, captions and tags, with type and favourites filters",()=>{
  const assets=buildProjectArtwork(project,[entry()],[],[],[],true);
  expect(filterProjectMedia(assets,"Wardrobe","image","royal hero",new Set(),"name")).toHaveLength(1);
  expect(filterProjectMedia(assets,"Favourites","all","",new Set([assets[0].id]),"recent")).toHaveLength(1);
  expect(filterProjectMedia(assets,"All media","audio","",new Set(),"recent")).toHaveLength(0);
 });
 it("keeps different buckets distinct and preserves all source links",()=>{
  const a=fileMedia("project-files",path,"Hero","image",["Characters"],"2026-01-01",[{kind:"lore",id:"a",label:"A"}]);
  const b=fileMedia("project-files",path,"Map","image",["Atlas"],"2026-01-02",[{kind:"map",id:"b",label:"B"}]);
  const c=fileMedia("world-audio",path,"Audio","audio",["Audio"],"2026-01-01");
  const merged=mergeMedia([a,b,c]);expect(merged).toHaveLength(2);expect(merged.find(x=>x.id===a.id)?.links).toHaveLength(2);
 });
});

it("includes historical token artwork and keeps it in its original project",()=>{const results=buildProjectArtwork(project,[entry({cover_path:null,properties:[]})],[{project_id:project,lore_entry_id:"hero",storage_path:"world/tokens/hero/previous.webp",caption:"",created_at:"2026-01-02"}],[],[],true);expect(filterProjectMedia(results,"Tokens","image","hero",new Set(),"recent")).toHaveLength(1);});
