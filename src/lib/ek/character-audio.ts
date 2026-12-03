import {z} from "zod";
export const AUDIO_BUCKET="character-audio";
export const MAX_AUDIO_BYTES=1500000;
const uuid=z.string().uuid();
export function audioFolder(userId:string,projectId:string,entryId:string){
 return [userId,projectId,entryId].map(id=>uuid.parse(id)).join("/");
}
const namePattern=/^[a-z0-9][a-z0-9-]{0,39}_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.mp3$/;
export function audioName(label:string,id:string){
 const stem=label.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,40).replace(/-+$/,"")||"recording";
 return stem+"_"+uuid.parse(id)+".mp3";
}
export function audioPath(folder:string,name:string){
 const parts=folder.split("/");
 if(parts.length!==3||audioFolder(parts[0]!,parts[1]!,parts[2]!)!==folder||!namePattern.test(name))throw new Error("Invalid audio file path.");
 return folder+"/"+name;
}
export function isAudioName(name:string){return namePattern.test(name);}
export function audioTitle(name:string){return name.split("_")[0]!.replace(/-/g," ");}
