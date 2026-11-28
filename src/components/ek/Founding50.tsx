import { useEffect, useState } from "react";
import { Link, getRouteApi } from "@tanstack/react-router";
import { reportFoundingClaim } from "@/lib/google-ads";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Flame } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { claimFounding, founderLabel, foundingKey, foundingQuery } from "@/lib/ek/founding";

function FirstFlameBadge({ number }: { number: number }) {
  return <span className="founder-badge inline-flex max-w-full items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs leading-relaxed">
    <Flame aria-hidden="true" className="h-4 w-4 shrink-0" />
    <span className="font-medium tabular-nums">{founderLabel(number)}</span>
  </span>;
}

/** Mounted inside the existing account menus, not a new profile surface. */
export function FounderAccountBadge() {
  const { user } = getRouteApi("/_authenticated").useRouteContext();
  const { data } = useQuery(foundingQuery(user.id));
  if (!data?.founder_number) return null;
  return <div className="max-w-72 px-2 py-2"><FirstFlameBadge number={data.founder_number} /></div>;
}

export function Founding50Invitation() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const qc = useQueryClient();
  // Session is read locally; the existing root auth listener invalidates this cache on sign-in.
  const session = useQuery({
    queryKey: ["founding50", "session"], enabled: mounted, staleTime: Infinity,
    retry: false, refetchOnWindowFocus: false,
    queryFn: async () => {
      const { data, error } = await supabase.auth.getSession();
      if (error) throw new Error("Couldn't check your sign-in. Please try again.");
      return data.session?.user.id ?? null;
    },
  });
  const status = useQuery({ ...foundingQuery(session.data ?? null), enabled: mounted && session.isSuccess });
  const claim = useMutation({
    mutationFn: claimFounding, retry: false,
    onSuccess: (data) => {
      if (status.data?.state === "eligible" && data.founder_number) void reportFoundingClaim(data.founder_number);
      qc.setQueryData(foundingKey(session.data ?? null), data);
    },
  });
  const data = status.data;
  const loading = !mounted || session.isPending || status.isPending;
  const error = session.error ?? status.error ?? claim.error;

  return <section id="founding-50" aria-labelledby="founding-heading" className="border-b border-night-border bg-night-surface">
    <div className="mx-auto flex max-w-6xl flex-col gap-4 px-6 py-7 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 max-w-2xl">
        <h2 id="founding-heading" className="flex items-center gap-2 font-display text-2xl"><Flame aria-hidden="true" className="h-5 w-5 shrink-0 text-starlight" />The Founding 50</h2>
        <p className="mt-2 text-sm leading-relaxed text-night-muted">The Founding 50 — Be among the first to shape Forge &amp; Ink. Claim your permanent First Flame badge and numbered place in our history.</p>
      </div>
      <div className="flex min-h-20 flex-col items-start gap-2 sm:max-w-72 sm:items-end">
        <div role="status" aria-live="polite" className="text-sm text-night-text">
          {data?.founder_number ? <><FirstFlameBadge number={data.founder_number} /><p className="mt-2 text-xs tabular-nums text-night-muted">{data.remaining} founding places remaining</p></>
            : data?.state === "full" ? "All 50 founding places have been claimed."
            : data ? <span className="tabular-nums">{data.remaining} founding places remaining</span>
            : loading && !error ? "Loading founding places…" : null}
        </div>
        {data?.state === "claimed" ? <p className="text-xs text-night-muted">Your permanent place is already claimed.</p>
          : data?.state === "signed_out" ? <Button asChild><Link to="/auth" search={{ next: "/#founding-50" }}><Flame />Claim Your Place</Link></Button>
          : data?.state === "unverified" ? <><Button disabled>Claim Your Place</Button><p className="text-xs text-night-muted">Verify your email or phone, then sign in again to claim.</p></>
          : <Button disabled={loading || !!session.error || !!status.error || claim.isPending || data?.state !== "eligible"} onClick={() => claim.mutate()}><Flame />{claim.isPending ? "Claiming…" : "Claim Your Place"}</Button>}
        {error && <div className="text-xs text-night-text"><p role="alert">{error.message}</p>
          {(session.error || status.error) && <Button variant="link" size="sm" className="h-auto px-0 text-starlight" onClick={() => { if (session.error) void session.refetch(); else void status.refetch(); }}>Try again</Button>}
        </div>}
      </div>
    </div>
  </section>;
}
/** Dashboard prompt for signed-in users who haven't claimed yet; hides once claimed or when places run out. */
export function FounderDashboardCard() {
  const { user } = getRouteApi("/_authenticated").useRouteContext();
  const qc = useQueryClient();
  const status = useQuery(foundingQuery(user.id));
  const claim = useMutation({
    mutationFn: claimFounding, retry: false,
    onSuccess: (data) => {
      if (status.data?.state === "eligible" && data.founder_number) void reportFoundingClaim(data.founder_number);
      qc.setQueryData(foundingKey(user.id), data);
    },
  });
  const data = status.data;
  if (!data || data.state === "full" || data.state === "signed_out") return null;
  if (data.founder_number) {
    if (!claim.isSuccess) return null;
    return <section role="status" className="mb-6 rounded-xl border bg-card/70 p-4"><FirstFlameBadge number={data.founder_number} /><p className="mt-2 text-sm text-muted-foreground">Welcome to the Founding 50 — your place is permanent.</p></section>;
  }
  return <section aria-labelledby="founder-card-heading" className="mb-6 grid gap-3 rounded-xl border border-primary/40 bg-card/70 p-4 sm:flex sm:items-center sm:justify-between">
    <div className="min-w-0">
      <h2 id="founder-card-heading" className="flex items-center gap-2 font-display text-xl"><Flame aria-hidden="true" className="h-5 w-5 shrink-0 text-primary" />Become one of the Founding 50</h2>
      <p className="mt-1 text-sm text-muted-foreground"><span className="tabular-nums">{data.remaining}</span> of 50 permanent, numbered First Flame places remain. One click claims yours.</p>
      {data.state === "unverified" && <p className="mt-1 text-xs text-muted-foreground">Verify your email, then sign in again to claim.</p>}
      {claim.error && <p role="alert" className="mt-1 text-xs text-destructive">{claim.error.message}</p>}
    </div>
    <Button className="shrink-0" disabled={data.state !== "eligible" || claim.isPending} onClick={() => claim.mutate()}><Flame />{claim.isPending ? "Claiming…" : "Claim Your Place"}</Button>
  </section>;
}
