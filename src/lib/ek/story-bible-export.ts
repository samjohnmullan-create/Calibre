import {isCanonical} from "./canon-status";
import {readableWriting} from "./writing-links";
import type {StoryThread} from "./story-tracker";
import type {LoreEntry} from "./api";
export const BIBLE_SECTIONS=["outline","threads","lore","ideas"] as const;
export type BibleSection=typeof BIBLE_SECTIONS[number];
type Chapter={id:string;title:string;summary:string|null;year?:number|null;word_count?:number;status?:string;pov_character_id?:string|null;location_id?:string|null};
export function buildStoryBible(input:{title:string;projectId:string;entries:readonly LoreEntry[];selected:readonly string[];chapters:readonly Chapter[];threads:readonly StoryThread[];ideas:readonly {text:string;chapter_id:string|null;used:boolean}[];sections:readonly BibleSection[]}){
 const picked=new Set(input.selected),sections=new Set(input.sections),visible=input.entries.filter(e=>e.project_id===input.projectId&&!e.is_secret&&isCanonical(e.properties)&&picked.has(e.id)).sort((a,b)=>a.type.localeCompare(b.type)||a.name.localeCompare(b.name));
 const names=new Map(visible.map(e=>[e.id,e.name])),chapterNames=new Map(input.chapters.map(c=>[c.id,readableWriting(c.title)]));
 const plain=(s:string|null|undefined)=>readableWriting(s??"");
 const lines=["# "+plain(input.title)+" — Story Bible","","Author-only working reference. May contain plot spoilers or private information in user-authored prose and planning notes. Only explicitly selected non-secret canonical lore entries are included.",""];
 if(sections.has("outline")){lines.push("## Chapter outline","");for(const [i,c] of input.chapters.entries()){lines.push("### "+(i+1)+". "+plain(c.title));const meta=[c.year!=null?"Year "+c.year:"",c.word_count!==undefined?c.word_count+" words":"",c.status??"",c.pov_character_id&&names.has(c.pov_character_id)?"POV: "+names.get(c.pov_character_id):"",c.location_id&&names.has(c.location_id)?"Location: "+names.get(c.location_id):""].filter(Boolean);if(meta.length)lines.push(meta.join(" · "),"");lines.push(plain(c.summary),"");}}
 if(sections.has("threads")){lines.push("## Character arcs, plot threads & foreshadowing","");for(const t of input.threads){lines.push("### "+plain(t.title)+" ("+t.kind+" · "+t.status+")");if(t.characterId&&names.has(t.characterId))lines.push("Character: "+names.get(t.characterId));if(t.setupChapter&&chapterNames.has(t.setupChapter))lines.push("Setup chapter: "+chapterNames.get(t.setupChapter));if(t.payoffChapter&&chapterNames.has(t.payoffChapter))lines.push("Payoff chapter: "+chapterNames.get(t.payoffChapter));lines.push("Setup: "+plain(t.setup),"Development: "+plain(t.development),"Payoff: "+plain(t.payoff),"");}}
 if(sections.has("lore")){lines.push("## Selected canonical lore","");let kind="";for(const e of visible){if(e.type!==kind){kind=e.type;lines.push("### "+kind,"");}lines.push("#### "+plain(e.name),plain(e.summary));for(const p of Array.isArray(e.properties)?e.properties:[]){if(p&&typeof p==="object"&&!Array.isArray(p)&&typeof p.key==="string"&&typeof p.value==="string"&&!p.key.startsWith("_")&&!/secret|private|memory|spoiler|image|path|token|banner|figure/i.test(p.key))lines.push("- "+plain(p.key)+": "+plain(p.value.slice(0,1500)));}lines.push("");}}
 if(sections.has("ideas")){lines.push("## Mind dump & unused ideas","");for(const idea of input.ideas.filter(i=>!i.used&&(!i.chapter_id||chapterNames.has(i.chapter_id))))lines.push("- "+(idea.chapter_id?"["+chapterNames.get(idea.chapter_id)+"] ":"")+plain(idea.text),"");}
 return lines.join("\n");
}
