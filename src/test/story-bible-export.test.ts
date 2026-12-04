import {describe,it,expect} from "vitest";
import {buildStoryBible} from "@/lib/ek/story-bible-export";
import {blankThread} from "@/lib/ek/story-tracker";
import type {LoreEntry} from "@/lib/ek/api";
const e=(id:string,project_id:string,is_secret:boolean)=>({id,project_id,is_secret,name:id,type:"character",summary:"Summary",properties:[{key:"Public",value:"Visible fact"},{key:"Secret",value:"Hidden fact"}]}) as unknown as LoreEntry;
const input={title:"Novel",projectId:"world",entries:[e("Hero","world",false),e("Hidden","world",true),e("Foreign","other",false)],selected:["Hero","Hidden","Foreign"],chapters:[{id:"c",title:"Chapter",summary:"Beginning",year:12,word_count:200,pov_character_id:"Hero"}],threads:[{...blankThread,title:"Twist",payoff:"Hidden ending"}],ideas:[{text:"Spare thought",chapter_id:null,used:false},{text:"Used thought",chapter_id:null,used:true}]};
describe("Story Bible export",()=>{
 it("exports only selected sections and eligible lore",()=>{const s=buildStoryBible({...input,sections:["outline","lore"]});expect(s).toContain("Year 12");expect(s).toContain("POV: Hero");expect(s).toContain("Visible fact");expect(s).not.toContain("Hidden fact");expect(s).not.toContain("#### Hidden");expect(s).not.toContain("Foreign");expect(s).not.toContain("Hidden ending");expect(s).not.toContain("Spare thought");});
 it("includes opt-in plans and unused ideas only",()=>{const s=buildStoryBible({...input,sections:["threads","ideas"]});expect(s).toContain("Hidden ending");expect(s).toContain("Spare thought");expect(s).not.toContain("Used thought");expect(s).not.toContain("## Chapter outline");});
});
