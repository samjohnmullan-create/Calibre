import { createFileRoute, redirect } from "@tanstack/react-router";

// Invite codes are retired: Forge & Ink is open to everyone. Old links land on the worlds page.
export const Route = createFileRoute("/_authenticated/invite")({
  staticData: { sitemap: false },
  beforeLoad: () => { throw redirect({ to: "/projects", replace: true }); },
});
