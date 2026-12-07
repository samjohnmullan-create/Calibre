/** Stable group identity is encoded in the artwork filename, not inferred from
 * editable captions or group names. No additional database table is needed. */
export function groupArtworkScope(path:string):string|undefined{
 const match=/^lineage-art-([a-f0-9]+)--[a-f0-9-]{36}\.(?:png|jpg|webp)$/i.exec(path.split("/").at(-1)??"");
 if(!match||match[1].length%2||match[1].length>960)return undefined;
 try{const bytes=Uint8Array.from(match[1].match(/../g)!.map(x=>parseInt(x,16)));const id=new TextDecoder("utf-8",{fatal:true}).decode(bytes);return id&&id.length<=120?id:undefined;}catch{return undefined;}
}
export function groupArtworkPath(projectId:string,entryId:string,groupId:string,uniqueId:string,extension:"jpg"|"png"|"webp"="jpg"){
 if(!groupId||groupId.length>120||!/^[a-f0-9-]{36}$/i.test(uniqueId))throw Error("Invalid artwork identity.");
 const encoded=Array.from(new TextEncoder().encode(groupId),x=>x.toString(16).padStart(2,"0")).join("");
 return projectId+"/gallery/"+entryId+"/lineage-art-"+encoded+"--"+uniqueId+"."+extension;
}
export function artworkMatchesPopulation(path:string,approvedRaceId:string|undefined,populationId:string){
 const embedded=groupArtworkScope(path);
 return (embedded===undefined||embedded===populationId)&&(!approvedRaceId||approvedRaceId===populationId);
}
