import {useEffect,useRef,useState,type ReactNode} from "react";
import {useQuery} from "@tanstack/react-query";
import {supabase} from "@/integrations/supabase/client";

type Props={path?:string|null;alt?:string;className:string;fallback?:ReactNode;width?:number};
export function PrivateThumbnail(props:Props){
 return props.path?<Preview key={props.path} {...props} path={props.path}/>:<>{props.fallback}</>;
}
function Preview({path,alt="",className,fallback,width=512}:Props & {path:string}){
 const host=useRef<HTMLSpanElement>(null);
 const [visible,setVisible]=useState(false);
 const [original,setOriginal]=useState(!/\.(png|webp|jpe?g)$/i.test(path)||/\/tokens\//i.test(path));
 const [failed,setFailed]=useState(false);
 const [loaded,setLoaded]=useState<string>();
 useEffect(()=>{
  if(!host.current||typeof IntersectionObserver==="undefined"){setVisible(true);return;}
  const observer=new IntersectionObserver(([entry])=>setVisible(entry.isIntersecting),{rootMargin:"240px"});
  observer.observe(host.current);
  return ()=>observer.disconnect();
 },[]);
 const query=useQuery({
  queryKey:["private-thumbnail",path,original?0:width],enabled:visible&&!failed,
  gcTime:0,staleTime:10000,refetchInterval:15000,refetchOnWindowFocus:"always",retry:false,
  queryFn:async()=>{
   const bucket=supabase.storage.from("project-files");
   const {data,error}=original?await bucket.createSignedUrl(path,20):
    await bucket.createSignedUrl(path,20,{transform:{width,quality:78,resize:"contain"}});
   if(error||!data?.signedUrl)throw Error("Preview unavailable");
   return data.signedUrl;
  }
 });
 useEffect(()=>{if(query.isError&&!original){setLoaded(undefined);setOriginal(true);}},[query.isError,original]);
 // Keep decoded pixels mounted through URL renewals. A failed access check
 // removes the image immediately. Never persist a preview across sessions.
 const src=visible&&!failed&&!query.isError&&query.data?(loaded||query.data):undefined;
 useEffect(()=>{if(!visible||query.isError)setLoaded(undefined);},[visible,query.isError]);
 return <span ref={host} className="grid size-full min-h-px min-w-0 place-items-center overflow-hidden">
  {src?<img key={src} src={src} alt={alt} className={className} decoding="async" draggable={false}
    onLoad={()=>setLoaded(src)} onError={()=>{setLoaded(undefined);if(original)setFailed(true);else setOriginal(true);}}/>:fallback}
 </span>;
}
