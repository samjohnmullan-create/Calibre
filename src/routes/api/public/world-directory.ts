import {createFileRoute} from "@tanstack/react-router";
export const Route=createFileRoute("/api/public/world-directory")({staticData:{sitemap:false},server:{handlers:{GET:async({request})=>{const {handleDirectory}=await import("@/lib/ek/open-worlds.server");return handleDirectory(request);}}}});
