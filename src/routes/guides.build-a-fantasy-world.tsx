import { createFileRoute } from "@tanstack/react-router";
import { GuidePage, guideHead } from "@/components/ek/GuidePage";
import { guideBySlug } from "@/lib/ek/guides";

const guide = guideBySlug("build-a-fantasy-world");

export const Route = createFileRoute("/guides/build-a-fantasy-world")({
  staticData: { sitemap: true },
  head: () => guideHead(guide),
  component: BuildAFantasyWorldGuide,
});

function BuildAFantasyWorldGuide() {
  return <GuidePage guide={guide} />;
}
