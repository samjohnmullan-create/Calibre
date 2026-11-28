import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { MemberEmails } from '@/components/ek/MemberEmails';
import { PageLoading } from '@/components/ek/PageLoading';

export const Route = createFileRoute("/_authenticated")({
  staticData: { sitemap: "exclude-subtree" },
  ssr: false,
  pendingComponent: PageLoading,
  beforeLoad: async () => {
    // Local session read: getUser() is a network round trip that blocked every page change. Data stays protected by RLS.
    const { data } = await supabase.auth.getSession();
    const user = data.session?.user;
    if (!user) throw redirect({ to: "/auth" });
    return { user };
  },
  component: () => (
    <>
      <MemberEmails />
      <Outlet />
    </>
  ),
});
