import {createFileRoute,Link} from "@tanstack/react-router";
import {useEffect,useState} from "react";
import {Button} from "@/components/ui/button";
import {Brand} from "@/components/ek/Brand";
import {WorldReader,readerFetch} from "@/components/ek/WorldReader";
import type {ReaderWorld} from "@/lib/ek/open-worlds";
import {supabase} from "@/integrations/supabase/client";
export const Route=createFileRoute("/world/$code")({staticData:{sitemap:false},validateSearch:(s:Record<string,unknown>):{entry?:string;map?:string}=>({entry:typeof s.entry==="string"&&/^[0-9a-f-]{36}$/i.test(s.entry)?s.entry:undefined,map:typeof s.map==="string"&&/^[0-9a-f-]{36}$/i.test(s.map)?s.map:undefined}),head:()=>({meta:[{title:"Reader edition — Open Worlds"},{name:"robots",content:"noindex,nofollow"},{name:"referrer",content:"no-referrer"}]}),component:Page});
function Page(){
 const {code}=Route.useParams(),{entry,map}=Route.useSearch(),[state,setState]=useState<{code:string;world:ReaderWorld|null;loading:boolean}>({code,world:null,loading:true}),[refresh,setRefresh]=useState(0);
 useEffect(()=>{let active=true;const c=new AbortController();setState({code,world:null,loading:true});readerFetch("/api/public/world?"+new URLSearchParams({code}),c.signal).then(async r=>{if(!r.ok)throw Error("Unavailable");const world=await r.json();if(active)setState({code,world,loading:false});}).catch(()=>{if(active)setState({code,world:null,loading:false});});return()=>{active=false;c.abort();};},[code,refresh]);
 useEffect(()=>{const {data}=supabase.auth.onAuthStateChange(event=>{if(event==="SIGNED_OUT"||event==="SIGNED_IN"){setState({code,world:null,loading:true});setRefresh(v=>v+1);}});return()=>data.subscription.unsubscribe();},[code]);
 return <main className="min-h-screen bg-background"><div className="mx-auto max-w-6xl p-3 sm:p-6 space-y-4"><header className="flex items-center justify-between gap-2 flex-wrap"><Link to="/"><Brand/></Link><Button asChild variant="outline" size="sm"><Link to="/discover">Discover worlds</Link></Button></header>{state.code!==code||state.loading?<p role="status">Opening reader edition…</p>:state.world?<WorldReader key={code+":"+refresh+":"+entry+":"+map} world={state.world} code={code} initialEntry={entry} initialMap={map}/>:<div className="rounded-xl border p-6 space-y-3"><h1 className="font-display text-2xl">Reader edition unavailable</h1><p>The link may have expired or been revoked, or it may require an invited account.</p><Button asChild><Link to="/auth" search={{next:"/world/"+code}}>Sign in</Link></Button><Button variant="outline" onClick={()=>setRefresh(v=>v+1)}>Retry</Button></div>}</div></main>;
}
