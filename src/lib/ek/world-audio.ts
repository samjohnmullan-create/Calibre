import {z} from "zod";
export const WORLD_AUDIO_BUCKET="world-audio";
export const WORLD_AUDIO_LIMIT=32*1024*1024;
export const AUDIO_ROLES=["voice","dialogue","ambience","effects","music","scene","mix"] as const;
export type AudioRole=typeof AUDIO_ROLES[number];
const uuid=z.string().uuid();
const pattern=/^(voice|dialogue|ambience|effects|music|scene|mix)_([a-z0-9][a-z0-9-]{0,47})_([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.(mp3|wav)$/;
export function worldAudioFolder(user:string,project:string){return [user,project].map(v=>uuid.parse(v)).join("/");}
export function worldAudioName(role:AudioRole,label:string,id:string,mime:string){
 if(!AUDIO_ROLES.includes(role))throw new Error("Invalid audio category.");
 const ext=mime==="audio/mpeg"?"mp3":mime==="audio/wav"?"wav":null;
 if(!ext)throw new Error("Only MP3 and WAV recordings can be saved.");
 const stem=label.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,48).replace(/-+$/,"")||"recording";
 return role+"_"+stem+"_"+uuid.parse(id)+"."+ext;
}
export function parseWorldAudioName(name:string){
 const m=pattern.exec(name);
 return m?{role:m[1] as AudioRole,title:m[2]!.replace(/-/g," "),mime:m[4]==="wav"?"audio/wav":"audio/mpeg"}:null;
}
export function worldAudioPath(folder:string,name:string){
 const parts=folder.split("/");
 if(parts.length!==2||worldAudioFolder(parts[0]!,parts[1]!)!==folder||!parseWorldAudioName(name))throw new Error("Invalid audio path.");
 return folder+"/"+name;
}

/** Filter filenames after validating the existing private-library format. */
export function findWorldAudio(files:readonly {name:string}[],role:AudioRole|"all",query:string){
 const terms=query.toLowerCase().trim().split(/\s+/).filter(Boolean);
 return files.flatMap(f=>{const m=parseWorldAudioName(f.name);return m&&(role==="all"||m.role===role)&&terms.every(t=>(m.title+" "+m.role).includes(t))?[{name:f.name,...m}]:[];});
}
