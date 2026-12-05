import { getStripeEnvironment } from "@/lib/stripe";
import { getRouteApi } from "@tanstack/react-router";
import { queryOptions, useQuery, type QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const INVITE_KEY = "ek-invite-code";

/** Route hook: sign-up is open to everyone; make sure each new member gets their one-time welcome coins. */
export async function requireBeta(options?: { context: { user?: { id: string }; queryClient?: QueryClient } }) {
  const claim = async () => {
    const { error } = await supabase.rpc("claim_welcome" as never);
    if (error) throw error;
    return true;
  };
  const context = options?.context;
  if (context?.queryClient && context.user) {
    // Idempotent welcome allocation must not hold up every page change.
    void context.queryClient.prefetchQuery({ queryKey: ["welcome-coins", context.user.id], queryFn: claim, staleTime: Infinity, retry: 1 });
  } else {
    void claim().catch(() => { /* never block navigation */ });
  }
}

export const walletQuery = (userId: string) => queryOptions({
  queryKey: ["coins", "wallet"],
  staleTime: 0,
  refetchInterval: 20_000,
  queryFn: async () => {
    try { await supabase.rpc("grant_plan_coins", { _env: getStripeEnvironment() }); } catch { /* payments not configured */ }
    const { data } = await supabase.from("coin_wallets").select("balance").eq("user_id", userId).maybeSingle();
    return data?.balance ?? 0;
  },
});
export const useWallet = () => {
  const { user } = getRouteApi("/_authenticated").useRouteContext();
  return useQuery(walletQuery(user.id));
};

/** Own-account status only; the private exemption list is never exposed to the browser. */
export const coinAccessQuery = (userId: string) => queryOptions({
  queryKey: ["coins", "unlimited", userId],
  staleTime: 60_000,
  queryFn: async () => {
    const { data, error } = await supabase.rpc("has_unlimited_coins");
    if (error) throw error;
    return data;
  },
});
export const useCoinAccess = () => {
  const { user } = getRouteApi("/_authenticated").useRouteContext();
  return useQuery(coinAccessQuery(user.id));
};

export const pricesQuery = queryOptions({
  queryKey: ["coins", "prices"],
  staleTime: 60_000,
  retry: 2,
  queryFn: async () => { const {data,error}=await supabase.rpc("list_coin_prices"); if(error||!data)throw new Error("Spark prices could not be loaded."); return data; },
});

export const useIsAdmin = () => {
  const { user } = getRouteApi("/_authenticated").useRouteContext();
  return useQuery({
  queryKey: ["me", "admin"],
  queryFn: async () => {
    const { data } = await supabase.rpc("has_role", { _user_id: user.id, _role: "admin" });
    return !!data;
  },
  });
};
