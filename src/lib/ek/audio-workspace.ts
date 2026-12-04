import {supportsMusicForge} from "./music-forge";
import {supportsSoundForge} from "./sound-forge";
export const AUDIO_TOOLS=["music","instruments","ensembles","traditions","sounds","mixer","voices","narration","audiobook","library"] as const;
export type AudioTool=typeof AUDIO_TOOLS[number];
export const AUDIO_GROUPS=[
 {id:"music",label:"Music & culture",description:"Compose songs, invent instruments and develop musical traditions.",tools:["music","instruments","ensembles","traditions"]},
 {id:"sound",label:"Sound & atmosphere",description:"Create soundscapes, individual effects and layered mixes.",tools:["sounds","mixer"]},
 {id:"voice",label:"Voice & narration",description:"Design character voices, record chapters and assemble audiobooks.",tools:["voices","narration","audiobook"]},
 {id:"library",label:"Audio library",description:"Browse and listen to saved private world recordings.",tools:["library"]},
] as const satisfies readonly {id:string;label:string;description:string;tools:readonly AudioTool[]}[];
export function audioGroupFor(tool:AudioTool){return AUDIO_GROUPS.find(g=>(g.tools as readonly AudioTool[]).includes(tool))??AUDIO_GROUPS[0];}
type Subject={id:string;project_id:string;type:string};
export function audioSubjectAllowed(type:string,tool:AudioTool){return tool==="instruments"?type==="instrument":tool==="voices"?type==="character"||type==="ruler":tool==="sounds"?supportsSoundForge(type):tool==="music"?supportsMusicForge(type):false;}
export function audioSubjectFor<T extends Subject>(entries:readonly T[],projectId:string,tool:AudioTool,id:string){return entries.find(e=>e.id===id&&e.project_id===projectId&&audioSubjectAllowed(e.type,tool));}
export type AudioWorkStatus={dirty:boolean;busy:boolean};
export function audioLeaveState(states:readonly AudioWorkStatus[]){return states.some(s=>s.busy)?"busy":states.some(s=>s.dirty)?"unsaved":"clear";}
