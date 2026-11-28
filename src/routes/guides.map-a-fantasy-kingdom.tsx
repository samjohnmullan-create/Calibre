import { createFileRoute } from "@tanstack/react-router";
import { GuidePage, guideHead } from "@/components/ek/GuidePage";
import { guideBySlug } from "@/lib/ek/guides";

const guide = guideBySlug("map-a-fantasy-kingdom");

export const Route = createFileRoute("/guides/map-a-fantasy-kingdom")({
  staticData: { sitemap: true },
  head: () => guideHead(guide),
  component: MapAFantasyKingdomGuide,
});

function MapAFantasyKingdomGuide() {
  return <GuidePage guide={guide} />;
}
