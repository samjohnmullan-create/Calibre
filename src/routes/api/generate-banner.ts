import {createFileRoute} from "@tanstack/react-router";
export const Route=createFileRoute("/api/generate-banner")({
 staticData:{sitemap:false},
 server:{handlers:{POST:async({request})=>(await import("@/lib/ek/ai/banner-request.server")).handleBannerRequest(request)}}
});
