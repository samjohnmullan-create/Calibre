/** Spark coin actions and client-safe helpers. Prices live in the coin_prices table. */
import type { CoinAction, SparkBase } from "./spark-modes";
export type { CoinAction, SparkBase } from "./spark-modes";
/** Sum every billed step; missing prices must never appear as a free action. */
export function actionCost(prices: readonly { action: string; coins: number }[], actions: readonly CoinAction[]): number | null {
  let total = 0;
  for (const action of actions) {
    const price = prices.find((p) => p.action === action);
    if (!price || !Number.isFinite(price.coins) || price.coins < 0) return null;
    total += price.coins;
  }
  return total;
}
export const mapCoinActions = (size: string, withPlanning = false): SparkBase[] => [
  ...(withPlanning ? ["write" as const] : []), isHdSize(size) ? "map_hd" : "map",
];
export const NOT_ENOUGH_COINS = "You don't have enough Spark coins for this. Top up on the Coins page.";
export const RATE_LIMITED = "Spark is resting — you've used a lot of AI in the last hour. Try again a little later.";
export const COIN_STATUS = 402;
/** Map image sizes billed at the high-res price. */
export const isHdSize = (size: string) => { const [w, h] = size.split("x").map(Number); return (w ?? 0) * (h ?? 0) > 2_200_000; };
/** Coin price from a measured AI cost (credits) and a markup, rounded up so cost is always covered. */
export const coinsFor = (credits: number, creditsPerCoin: number, markup = 1.3) => Math.max(1, Math.ceil((credits * markup) / creditsPerCoin));
/** Smart import is billed per block of notes: one text action per 3,000 words (minimum one). */
export const IMPORT_WORDS_PER_ACTION = 3000;
export const wordCount = (text: string) => (text.trim().match(/\S+/g) ?? []).length;
export const importActions = (text: string): SparkBase[] =>
  Array.from({ length: Math.max(1, Math.ceil(wordCount(text) / IMPORT_WORDS_PER_ACTION)) }, () => "import" as const);
