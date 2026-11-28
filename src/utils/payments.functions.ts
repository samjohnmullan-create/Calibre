import { createServerFn } from "@tanstack/react-start";
import type Stripe from "stripe";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { COIN_PACKS } from "@/lib/ek/coin-packs";
import { PLAN_PRICE_IDS } from "@/lib/ek/plans";
import { type StripeEnv, createStripeClient, getStripeErrorMessage } from "@/lib/stripe.server";

async function resolveOrCreateCustomer(stripe: Stripe, options: { email?: string; userId: string }): Promise<string> {
  if (!/^[a-zA-Z0-9_-]+$/.test(options.userId)) throw new Error("Invalid userId");
  const found = await stripe.customers.search({ query: `metadata['userId']:'${options.userId}'`, limit: 1 });
  if (found.data.length) return found.data[0].id;
  if (options.email) {
    const existing = await stripe.customers.list({ email: options.email, limit: 1 });
    if (existing.data.length) {
      const c = existing.data[0];
      if (c.metadata?.userId !== options.userId) await stripe.customers.update(c.id, { metadata: { ...c.metadata, userId: options.userId } });
      return c.id;
    }
  }
  const created = await stripe.customers.create({ ...(options.email && { email: options.email }), metadata: { userId: options.userId } });
  return created.id;
}

/** Only our own sites may receive users back from checkout or billing. */
function safeReturnUrl(raw: unknown): string {
  let u: URL;
  try { u = new URL(String(raw)); } catch { throw new Error("Invalid return URL"); }
  const h = u.hostname;
  const ok = (u.protocol === "https:" && (h === "forgeandink.com" || h === "www.forgeandink.com" || h.endsWith(".lovable.app") || h.endsWith(".lovableproject.com")))
    || (u.protocol === "http:" && h === "localhost");
  if (!ok || u.pathname !== "/coins") throw new Error("Invalid return URL");
  return u.toString().replace("%7BCHECKOUT_SESSION_ID%7D", "{CHECKOUT_SESSION_ID}");
}

/** Signed-in only: the buyer is always the caller, so coins can't be bought into someone else's wallet by accident. */
export const createCheckoutSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { priceId: string; returnUrl: string; environment: StripeEnv }) => {
    if (!COIN_PACKS.some((p) => p.priceId === data.priceId) && !PLAN_PRICE_IDS.includes(data.priceId)) throw new Error("Unknown product");
    if (data.environment !== "sandbox" && data.environment !== "live") throw new Error("Invalid environment");
    return { ...data, returnUrl: safeReturnUrl(data.returnUrl) };
  })
  .handler(async ({ data, context }): Promise<{ clientSecret: string } | { error: string }> => {
    try {
      const email = (context.claims as any)?.email as string | undefined;
      const stripe = createStripeClient(data.environment);
      const prices = await stripe.prices.list({ lookup_keys: [data.priceId] });
      if (!prices.data.length) throw new Error("Price not found");
      const price = prices.data[0];
      const recurring = price.type === "recurring";
      if (recurring) {
        // One plan at a time: changes go through the billing portal instead.
        const { data: subs } = await context.supabase.from("subscriptions").select("status,current_period_end").eq("user_id", context.userId).eq("environment", data.environment);
        if (subs?.some((s) => ["active", "trialing", "past_due"].includes(s.status) && (!s.current_period_end || new Date(s.current_period_end) > new Date())))
          return { error: "You already have a plan. Use Manage billing to change it." };
      }
      const productId = typeof price.product === "string" ? price.product : price.product.id;
      const product = await stripe.products.retrieve(productId);
      const customer = await resolveOrCreateCustomer(stripe, { email, userId: context.userId });
      const session = await stripe.checkout.sessions.create({
        line_items: [{ price: price.id, quantity: 1 }],
        mode: recurring ? "subscription" : "payment",
        ui_mode: "embedded_page",
        return_url: data.returnUrl,
        customer,
        ...(recurring ? { subscription_data: { metadata: { userId: context.userId } } } : { payment_intent_data: { description: product.name } }),
        metadata: { userId: context.userId, priceId: data.priceId, managed_payments: "true" },
        managed_payments: { enabled: true },
      } as unknown as Stripe.Checkout.SessionCreateParams);
      return { clientSecret: session.client_secret ?? "" };
    } catch (error) {
      return { error: getStripeErrorMessage(error) };
    }
  });

export const createPortalSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { returnUrl: string; environment: StripeEnv }) => {
    if (data.environment !== "sandbox" && data.environment !== "live") throw new Error("Invalid environment");
    return { ...data, returnUrl: safeReturnUrl(data.returnUrl) };
  })
  .handler(async ({ data, context }): Promise<{ url: string } | { error: string }> => {
    const { data: sub } = await context.supabase.from("subscriptions").select("stripe_customer_id").eq("user_id", context.userId)
      .eq("environment", data.environment).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (!sub?.stripe_customer_id) return { error: "No plan found." };
    try {
      const portal = await createStripeClient(data.environment).billingPortal.sessions.create({ customer: sub.stripe_customer_id, return_url: data.returnUrl });
      return { url: portal.url };
    } catch (error) { return { error: getStripeErrorMessage(error) }; }
  });
