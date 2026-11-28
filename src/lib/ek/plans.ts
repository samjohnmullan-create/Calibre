/** Subscription plans. Price ids match the payment catalog; database limits (enforce_plan_limits, grant_plan_coins) mirror these numbers. */
export type Tier = 0 | 1 | 2 | 3;
export const UNLIMITED = Infinity;

export const PLANS = [
  { tier: 0 as Tier, key: "free", label: "Free", monthly: "$0", yearly: "$0", monthlyId: null, yearlyId: null, coins: 0,
    worlds: 2, mapsPerWorld: 3, words: 15000, editors: 0, hdMaps: false, childMaps: false, clothing: false, packBonus: 0, sparkBoost: 1,
    perks: ["2 worlds", "3 maps per world", "15,000 manuscript words", "Coin packs for Spark"] },
  { tier: 1 as Tier, key: "smith", label: "Smith", monthly: "$8", yearly: "$72", monthlyId: "smith_monthly", yearlyId: "smith_yearly", coins: 120,
    worlds: 10, mapsPerWorld: UNLIMITED, words: UNLIMITED, editors: 5, hdMaps: true, childMaps: false, clothing: false, packBonus: 0, sparkBoost: 1,
    perks: ["10 worlds", "Unlimited maps and words", "5 editors", "High-res maps", "120 coins every month"] },
  { tier: 2 as Tier, key: "master", label: "Master Smith", monthly: "$15", yearly: "$135", monthlyId: "master_smith_monthly", yearlyId: "master_smith_yearly", coins: 250,
    worlds: UNLIMITED, mapsPerWorld: UNLIMITED, words: UNLIMITED, editors: 10, hdMaps: true, childMaps: true, clothing: true, packBonus: 0.1, sparkBoost: 1,
    perks: ["Unlimited worlds", "10 editors", "Detailed child maps", "Figure clothing layers", "250 coins every month", "10% bonus coins on packs"] },
  { tier: 3 as Tier, key: "guild", label: "Guildhall", monthly: "$35", yearly: "$315", monthlyId: "guildhall_monthly", yearlyId: "guildhall_yearly", coins: 600,
    worlds: UNLIMITED, mapsPerWorld: UNLIMITED, words: UNLIMITED, editors: 25, hdMaps: true, childMaps: true, clothing: true, packBonus: 0.1, sparkBoost: 2,
    perks: ["Everything in Master Smith", "25 editors", "Priority Spark (double hourly limits)", "600 coins every month"] },
] as const;

export const PLAN_PRICE_IDS: string[] = PLANS.flatMap((p) => [p.monthlyId, p.yearlyId].filter((x): x is NonNullable<typeof x> => !!x));
export const tierForPrice = (priceId: string | null | undefined): Tier => (PLANS.find((p) => p.monthlyId === priceId || p.yearlyId === priceId)?.tier ?? 0);
export const planFor = (tier: number) => PLANS[Math.max(0, Math.min(3, tier))];
/** Coins from a pack after the plan's bonus. */
export const packCoins = (coins: number, tier: number) => Math.floor(coins * (1 + planFor(tier).packBonus));
/** Plan coins roll over but never exceed two months' allowance. */
export const nextPlanBalance = (planBalance: number, allowance: number) => Math.max(planBalance, Math.min(planBalance + allowance, 2 * allowance));
export const PLAN_LIMIT = "PLAN_LIMIT:";
export const planLimitMessage = (msg: string | undefined) => (msg?.includes(PLAN_LIMIT) ? msg.split(PLAN_LIMIT)[1]!.trim() : null);
