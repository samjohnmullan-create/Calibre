import {createFileRoute} from "@tanstack/react-router";
import {LivingUniverse} from "@/components/ek/LivingUniverse";
export const Route=createFileRoute("/_authenticated/p/$projectId/universe")({staticData:{sitemap:false},head:()=>({meta:[{title:"Living Universe — Forge & Ink"},{name:"description",content:"Explore private alternate timelines and review projected world developments."}]}),component:Page});
function Page(){const {projectId}=Route.useParams();return <LivingUniverse projectId={projectId}/>;}
