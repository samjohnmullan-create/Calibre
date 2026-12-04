import {createFileRoute} from "@tanstack/react-router";
export const Route=createFileRoute("/api/public/world-art")({staticData:{sitemap:false},server:{handlers:{GET:async({request})=>{const {handleReaderArt}=await import("@/lib/ek/open-worlds.server");return handleReaderArt(request);}}}});
