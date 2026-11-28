/** Coin packs sold through checkout. Price ids match the payment catalog; the webhook credits coins from this table only. */
export const COIN_PACKS = [
  { priceId: "coins_small_once", coins: 120, label: "Pouch", price: "$5" },
  { priceId: "coins_medium_once", coins: 300, label: "Chest", price: "$10" },
  { priceId: "coins_large_once", coins: 850, label: "Hoard", price: "$25" },
] as const;
export const coinsForPrice = (priceId: string | null | undefined) => COIN_PACKS.find((p) => p.priceId === priceId)?.coins ?? 0;
