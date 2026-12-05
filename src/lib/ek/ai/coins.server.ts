import { NOT_ENOUGH_COINS, RATE_LIMITED } from "@/lib/ek/coins";
import { resolveAction, type SparkBase, type SparkMode } from "@/lib/ek/spark-modes";
import { parsePrefs } from "@/lib/ek/theme";

async function admin() { return (await import("@/integrations/supabase/client.server")).supabaseAdmin; }

/** Hourly caps per Spark job type (shared by both modes), so one account can't run up large AI costs even with coins. */
const RATE_LIMITS: Record<SparkBase, number> = { text: 60, write: 60, import: 60, quick: 120, assist: 60, token: 30, image: 20, cover: 20, map: 10, map_hd: 5, music_pro: 6 };

/** The member's saved Spark mode; the server decides, so the browser can't pick Thinking at the Lite price. */
export async function sparkModeOf(userId: string): Promise<SparkMode> {
  const { data, error } = await (await admin()).from("profiles").select("theme").eq("id", userId).maybeSingle();
  if (error) { console.error("Spark mode lookup failed"); throw new Error("Could not verify your saved Spark mode. Please refresh before generating."); }
  return parsePrefs(data?.theme).sparkMode ?? "lite";
}

/** Reserve coins for one Spark job in the given mode. Returns the ledger id, null when the balance is too low, or "limited" when rate-limited. */
export async function reserveCoins(userId: string, base: SparkBase, mode: SparkMode, ref = ""): Promise<string | null | "limited"> {
  const boost = (await userTier(userId)) >= 3 ? 2 : 1;
  const { data: allowed, error: rlError } = await (await admin()).rpc("check_rate_limit", {
    _user: userId, _bucket: base, _limit: RATE_LIMITS[base] * boost, _window_seconds: 3600,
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
  return runChargedSteps(bases,b=>reserveCoins(userId,b,mode),refundCoins,()=>run(mode));
}

/** Shared reservation lifecycle. The reservation loop is inside the try block so a
 * transport or RPC exception on a later step cannot strand earlier known charges.
 * Never retry an ambiguous reservation automatically. Attempt every known refund. */
export async function runChargedSteps<T extends {ok:boolean}>(bases:readonly SparkBase[],reserve:(base:SparkBase)=>Promise<string|null|"limited">,refund:(id:string)=>Promise<boolean>,run:()=>Promise<T>):Promise<T|{ok:false;error:string;coins:true}> {
  const ids:string[]=[];
  const rollback=async()=>{
    const refunds=await Promise.allSettled(ids.map(id=>Promise.resolve().then(()=>refund(id))));
    ids.length=0;
    return refunds.every(r=>r.status==="fulfilled"&&r.value===true);
  };
  const refundWarning="Spark could not confirm all coin refunds. Check your wallet before retrying.";
  try{
    for(const base of bases){
      const id=await reserve(base);
      if(!id||id==="limited"){
        const restored=await rollback();
        return {ok:false,error:restored?(id==="limited"?RATE_LIMITED:NOT_ENOUGH_COINS):refundWarning,coins:true};
      }
      ids.push(id);
    }
    const output=await run();
    if(!output.ok&&!(await rollback()))return {ok:false,error:refundWarning,coins:true};
    return output;
  }catch(error){
    if(!(await rollback()))return {ok:false,error:refundWarning,coins:true};
    throw error;
  }
}

/** The caller's plan tier (0 free … 3 Guildhall); beta members count as Smith. */
export async function userTier(userId: string): Promise<number> {
  const { data, error } = await (await admin()).rpc("user_tier", { _user: userId });
  if (error) { console.error("user_tier", error.message); return 0; }
  return data ?? 0;
}
