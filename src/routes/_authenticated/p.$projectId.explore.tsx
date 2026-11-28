import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/p/$projectId/explore")({
  staticData: { sitemap: false },
  head: () => ({ meta: [{"title": "Explore Mode — Forge & Ink"}, {"name": "description", "content": "Discover your Forge & Ink world through its atlas and lore."}, {"property": "og:title", "content": "Explore Mode — Forge & Ink"}, {"property": "og:description", "content": "Discover your Forge & Ink world through its atlas and lore."}, {"property": "og:type", "content": "website"}, {"name": "twitter:card", "content": "summary_large_image"}] }),
  component: Page,
});

function Page() {
  const { projectId } = Route.useParams();
  return (
    <div className="mx-auto max-w-2xl px-5 py-16 md:px-10">
      <p className="eyebrow">Planned for a later phase</p>
      <h1 className="mt-1 text-3xl font-semibold">Explore Mode</h1>
      <p className="mt-3 text-muted-foreground">An immersive, read-only way to wander your atlas and encyclopedia without editing tools.</p>
      <p className="mt-6 text-sm">Until then, explore your world from the <Link to="/p/$projectId/atlas" params={{ projectId }} className="text-primary hover:underline">Atlas</Link> or <Link to="/p/$projectId/lore" params={{ projectId }} className="text-primary hover:underline">Lore</Link>.</p>
    </div>
  );
}
