import {OpenWorldStudio} from "@/components/ek/OpenWorldStudio";
import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/p/$projectId/explore")({
  staticData: { sitemap: false },
  head: () => ({ meta: [{"title": "Open Worlds — Forge & Ink"}, {"name": "description", "content": "Discover your Forge & Ink world through its atlas and lore."}, {"property": "og:title", "content": "Explore Mode — Forge & Ink"}, {"property": "og:description", "content": "Discover your Forge & Ink world through its atlas and lore."}, {"property": "og:type", "content": "website"}, {"name": "twitter:card", "content": "summary_large_image"}] }),
  component: Page,
});

function Page(){const {projectId}=Route.useParams();return <OpenWorldStudio projectId={projectId}/>;}
