import {createFileRoute} from "@tanstack/react-router";
export const Route=createFileRoute("/api/public/world")({staticData:{sitemap:false},server:{handlers:{GET:async({request})=>{const {handleReader}=await import("@/lib/ek/open-worlds.server");return handleReader(request);}}}});
