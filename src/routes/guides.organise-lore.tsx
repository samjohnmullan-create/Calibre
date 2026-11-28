import { createFileRoute } from "@tanstack/react-router";
import { GuidePage, guideHead } from "@/components/ek/GuidePage";
import { guideBySlug } from "@/lib/ek/guides";

const guide = guideBySlug("organise-lore");

export const Route = createFileRoute("/guides/organise-lore")({
  staticData: { sitemap: true },
  head: () => guideHead(guide),
  component: OrganiseLoreGuide,
});

function OrganiseLoreGuide() {
  return <GuidePage guide={guide} />;
}
