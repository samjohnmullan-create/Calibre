import { NOT_ENOUGH_COINS, RATE_LIMITED } from "@/lib/ek/coins";
import { resolveAction, type SparkBase, type SparkMode } from "@/lib/ek/spark-modes";
import { parsePrefs } from "@/lib/ek/theme";

async function admin() { return (await import("@/integrations/supabase/client.server")).supabaseAdmin; }

/** Hourly caps per Spark job type (shared by both modes), so one account can't run up large AI costs even with coins. */
const RATE_LIMITS: Record<SparkBase, number> = { text: 60, write: 60, import: 60, quick: 120, assist: 60, token: 30, image: 20, cover: 20, map: 10, map_hd: 5, music_pro: 6 };
// The existing account-specific exemption is the only eligibility source.
// Retain a finite abuse/cost ceiling for rendering loops and provider outages.
const UNLIMITED_ATLAS_RATE_LIMITS = { map: 60, map_hd: 60 } as const;

async function hourlyLimit(userId:string,base:SparkBase):Promise<number> {
  const ordinary=RATE_LIMITS[base]*((await userTier(userId))>=3?2:1);
  if(base!=="map"&&base!=="map_hd")return ordinary;
  const {data,error}=await (await admin()).from("unlimited_coin_accounts").select("user_id").eq("user_id",userId).maybeSingle();
  // Never grant an exemption on a failed query or a different account's row.
  if(error){console.error("atlas rate exemption",error.message);return ordinary;}
  return data?.user_id===userId?UNLIMITED_ATLAS_RATE_LIMITS[base]:ordinary;
}

/** The member's saved Spark mode; the server decides, so the browser can't pick Thinking at the Lite price. */
export async function sparkModeOf(userId: string): Promise<SparkMode> {
  const { data, error } = await (await admin()).from("profiles").select("theme").eq("id", userId).maybeSingle();
  if (error) console.error("spark mode", error.message);
  return parsePrefs(data?.theme).sparkMode ?? "lite";
}

/** Reserve coins for one Spark job in the given mode. Returns the ledger id, null when the balance is too low, or "limited" when rate-limited. */
export async function reserveCoins(userId: string, base: SparkBase, mode: SparkMode, ref = ""): Promise<string | null | "limited"> {
  const limit = await hourlyLimit(userId,base);
  const { data: allowed, error: rlError } = await (await admin()).rpc("check_rate_limit", {
    _user: userId, _bucket: base, _limit: limit, _window_seconds: 3600,
  });
  if (rlError) { console.error("check_rate_limit", rlError.message); throw new Error("Usage could not be checked."); }
  if (!allowed) return "limited";
  const { data, error } = await (await admin()).rpc("spend_coins", { _user: userId, _action: resolveAction(base, mode), _ref: ref });
  if (error) { console.error("spend_coins", error.message); throw new Error("Coins could not be checked."); }
  return (data as string | null) ?? null;
}

export async function refundCoins(ledgerId: string) {
  const { error } = await (await admin()).rpc("refund_coins", { _ledger: ledgerId });
  if (error) console.error("refund_coins", error.message);
  return !error;
}

/** Run a Spark server function body in the member's mode, charging coins and refunding when it fails or returns ok:false. */
export async function charged<T extends { ok: boolean }>(userId: string, base: SparkBase, run: (mode: SparkMode) => Promise<T>): Promise<T | { ok: false; error: string; coins: true }> {
  return chargedMany(userId, [base], run);
}

/** Like charged(), but reserves several jobs at once (e.g. size-scaled smart import); all refunded on failure. */
export async function chargedMany<T extends { ok: boolean }>(userId: string, bases: readonly SparkBase[], run: (mode: SparkMode) => Promise<T>): Promise<T | { ok: false; error: string; coins: true }> {
  const mode = await sparkModeOf(userId);
  const ids: string[] = [];
  const refundAll = () => Promise.all(ids.map(refundCoins));
  for (const b of bases) {
    const lid = await reserveCoins(userId, b, mode);
    if (!lid || lid === "limited") { await refundAll(); return { ok: false, error: lid === "limited" ? RATE_LIMITED : NOT_ENOUGH_COINS, coins: true }; }
    ids.push(lid);
  }
  try {
    const out = await run(mode);
    if (!out.ok) await refundAll();
    return out;
  } catch (e) { await refundAll(); throw e; }
}

/** The caller's plan tier (0 free … 3 Guildhall); beta members count as Smith. */
export async function userTier(userId: string): Promise<number> {
  const { data, error } = await (await admin()).rpc("user_tier", { _user: userId });
  if (error) { console.error("user_tier", error.message); return 0; }
  return data ?? 0;
}
