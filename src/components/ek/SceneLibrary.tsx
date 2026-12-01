import {useState} from "react";
import {Link,useNavigate} from "@tanstack/react-router";
import {Clapperboard,Plus,ArrowLeft} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {EntryArtwork} from "./EntryArtwork";
import {createEntry,useInvalidateLore,type LoreEntry} from "@/lib/ek/api";
import {readScene,readStoryboard} from "@/lib/ek/scene-studio";
import {toast} from "sonner";
export function SceneLibrary({projectId,entries,canEdit}:{projectId:string;entries:LoreEntry[];canEdit:boolean}){
 const [query,setQuery]=useState(""),[name,setName]=useState(""),[creating,setCreating]=useState(false),[filter,setFilter]=useState<"all"|"saved">("all");
 const navigate=useNavigate(),invalidate=useInvalidateLore(projectId);
 const all=entries.filter(e=>e.project_id===projectId&&["story","event"].includes(e.type));
 const scenes=all.filter(e=>{const configured=readScene(e.properties).cast.length>0||readStoryboard(e.properties).length>0;return (filter==="all"||configured)&&(!query.trim()||(e.name+" "+(e.summary??"")).toLowerCase().includes(query.trim().toLowerCase()));});
 async function create(){if(!canEdit||!name.trim()||creating)return;setCreating(true);try{const row=await createEntry({project_id:projectId,type:"story",name:name.trim(),properties:[]});invalidate();setName("");await navigate({to:"/p/$projectId/lore/$entryId",params:{projectId,entryId:row.id},hash:"scene-studio"});}catch(e){toast.error((e as Error).message);}finally{setCreating(false);}}
 return <div className="workspace-page space-y-4"><Button variant="ghost" asChild size="sm"><Link to="/p/$projectId/lore" params={{projectId}} search={{}}><ArrowLeft className="h-4 w-4"/>Lore library</Link></Button><header><p className="eyebrow flex items-center gap-2"><Clapperboard className="h-4 w-4"/>Storytelling</p><h1 className="mt-1 text-4xl">Scene Studio</h1><p className="mt-2 text-sm text-muted-foreground">Direct your characters, build scenes and create illustrated storyboards. Open any story note or event to work on its saved composition.</p></header>
 {canEdit&&<form onSubmit={e=>{e.preventDefault();void create();}} className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-3"><Input className="min-w-0 flex-1" maxLength={120} value={name} onChange={e=>setName(e.target.value)} placeholder="Name a new scene" aria-label="New scene name"/><Button type="submit" disabled={creating||!name.trim()}><Plus className="h-4 w-4"/>Create scene</Button></form>}
 <div className="flex flex-wrap gap-2"><Input className="min-w-0 flex-1" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search story notes and events" aria-label="Search scenes"/><Button variant="outline" aria-pressed={filter==="all"} onClick={()=>setFilter("all")}>All</Button><Button variant="outline" aria-pressed={filter==="saved"} onClick={()=>setFilter("saved")}>Saved scenes</Button></div>
 <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{scenes.map(e=>{const plan=readScene(e.properties),shots=readStoryboard(e.properties);return <Link key={e.id} to="/p/$projectId/lore/$entryId" params={{projectId,entryId:e.id}} hash="scene-studio" className="min-w-0 rounded-lg border bg-card p-3 hover:border-primary/60"><EntryArtwork entry={e}/><p className="mt-2 text-xs text-muted-foreground">{e.type==="event"?"Event":"Story note"}{e.is_secret?" · Secret":""}</p><h2 className="break-words font-display text-xl">{e.name}</h2><p className="mt-1 text-xs text-muted-foreground">{plan.cast.length?plan.cast.length+" cast · "+shots.length+" storyboard shots":shots.length?shots.length+" storyboard shots":"Ready to compose"}</p>{e.summary&&<p className="mt-2 line-clamp-2 text-sm">{e.summary}</p>}<p className="mt-3 text-sm font-medium text-primary">Open Scene Studio →</p></Link>;})}</div>{!scenes.length&&<p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">{all.length?"No scenes match this filter.":"No story notes or events yet. Create your first scene above."}</p>}
 </div>;
}
