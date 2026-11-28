import { createFileRoute } from "@tanstack/react-router";
import { coinsForPrice } from "@/lib/ek/coin-packs";
import { packCoins } from "@/lib/ek/plans";
import { type StripeEnv, verifyWebhook } from "@/lib/stripe.server";

async function credit(session: any, env: StripeEnv) {
  const userId: string | undefined = session.metadata?.userId;
  const base = coinsForPrice(session.metadata?.priceId);
  if (session.mode === "subscription") return true;
  if (!userId || !/^[0-9a-f-]{36}$/i.test(userId) || base <= 0) { console.warn("Coin purchase skipped", session.id); return true; }
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: tier } = await supabaseAdmin.rpc("paid_tier", { _user: userId, _env: env });
  const coins = packCoins(base, tier ?? 0);
  // Idempotent: the ledger allows one purchase row per checkout session ref.
  const { error } = await supabaseAdmin.rpc("credit_coins", { _user: userId, _amount: coins, _kind: "purchase", _ref: `${env}:${session.id}` });
  if (error) { console.error("credit_coins failed", error.message); return false; }
  return true;
}

async function syncSubscription(sub: any, env: StripeEnv) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const item = sub.items?.data?.[0];
  const priceId = item?.price?.lookup_key || item?.price?.metadata?.lovable_external_id || item?.price?.id;
  const start = item?.current_period_start ?? sub.current_period_start;
  const end = item?.current_period_end ?? sub.current_period_end;
  const row = {
    stripe_subscription_id: sub.id, stripe_customer_id: typeof sub.customer === "string" ? sub.customer : sub.customer?.id,
    product_id: typeof item?.price?.product === "string" ? item.price.product : item?.price?.product?.id ?? "", price_id: priceId ?? "",
    status: sub.status, cancel_at_period_end: !!sub.cancel_at_period_end, environment: env, updated_at: new Date().toISOString(),
    current_period_start: start ? new Date(start * 1000).toISOString() : null, current_period_end: end ? new Date(end * 1000).toISOString() : null,
  };
  const userId = sub.metadata?.userId;
  const { error } = userId && /^[0-9a-f-]{36}$/i.test(userId)
    ? await supabaseAdmin.from("subscriptions").upsert({ ...row, user_id: userId }, { onConflict: "stripe_subscription_id" })
    : await supabaseAdmin.from("subscriptions").update(row).eq("stripe_subscription_id", sub.id).eq("environment", env);
  if (error) { console.error("subscription sync failed", error.message); return false; }
  return true;
}

export const Route = createFileRoute("/api/public/payments/webhook")({
  staticData: { sitemap: false },
  server: { handlers: { POST: async ({ request }) => {
    const raw = new URL(request.url).searchParams.get("env");
    if (raw !== "sandbox" && raw !== "live") return Response.json({ received: true, ignored: "invalid env" });
    let event;
    try { event = await verifyWebhook(request, raw); } catch (e) { console.error("Webhook verify failed", e); return new Response("Invalid signature", { status: 400 }); }
    const s = event.data.object;
    const paid = (event.type === "checkout.session.completed" && s.payment_status !== "unpaid") || event.type === "checkout.session.async_payment_succeeded";
    if (paid && !(await credit(s, raw))) return new Response("Retry", { status: 500 });
    if (event.type.startsWith("customer.subscription.") && !(await syncSubscription(event.type === "customer.subscription.deleted" ? { ...s, status: "canceled" } : s, raw)))
      return new Response("Retry", { status: 500 });
    return Response.json({ received: true });
  } } },
});
