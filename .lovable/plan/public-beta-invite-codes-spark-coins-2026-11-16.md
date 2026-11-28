# Public beta: invite codes + Spark coins

## Goal
Open Everkindle as an invite-only beta. Membership is free; Spark (AI) features spend coins that people buy. Coin prices cover the real AI cost plus about 30%.

## What Spark costs today (per use, estimated)
Prices come from the live AI model list, in Lovable credits. Exact amounts depend on prompt length and image size, so step 1 measures them from real request logs before coin prices are locked.

| Spark action | Model | Estimated cost |
|---|---|---|
| Text help (lore review, culture/wardrobe fill, world plan, terrain read, chapter help, map seeding) | text model | ~0.05–0.4 credits |
| Banner / figure / clothing image (1024 px, high quality) | image model | ~0.5–0.8 credits |
| Map image, standard size | image model | ~0.6–1 credit |
| Map image, high res (3072x2048) | image model | ~2–3 credits |

## Coin system
- Each Spark action has a fixed coin price (e.g. text help 1-3 coins, banner/figure 8, map 10, high-res map 30), set from measured cost x 1.3. Prices live in one table so they can be tuned without code changes.
- Before any Spark action, the button shows its coin price; if the balance is too low, it offers to buy coins instead.
- Coins are reserved when an action starts and refunded automatically if the AI fails or is refused, so people never pay for nothing.
- Balance shown in the sidebar; a "Coins" page shows balance, packs to buy and a history of every spend/refund/purchase.
- New beta members get a small welcome grant (e.g. 50 coins) so they can try Spark — amount configurable.

## Buying coins
- One-time coin packs (e.g. small / medium / large with a bulk discount) via built-in payments. Before enabling, I will run the payment eligibility check and confirm the provider and your business country with you. Test mode first; live payments need account verification.
- Coins are added only after the payment is confirmed by the payment provider, never from the browser.

## Invite-only beta
- One unique invite code per person. Sign-up (email and Google) requires a valid unused code; the code is marked used and tied to that account.
- Admin page (only you) to generate codes, see used/unused, revoke codes, and grant coins manually.
- Existing accounts keep access.

## Launch-readiness checklist
1. Security scan and fix findings; confirm every table's access rules.
2. Rate limits on Spark routes (per user per minute) on top of coins.
3. Terms of Service and Privacy Policy pages, plus a refund note for coins.
4. Auth emails branded; password reset works; email confirmation on.
5. Error pages and empty states checked; mobile pass on key screens.
6. Finish the open map overlay fixes (sea detection on latest map, child map terrain data, rivers/lakes as overlays).
7. Publish, then test sign-up with a fresh invite code end to end.

## Technical details
- Tables: `invite_codes` (code, created_by, used_by, used_at, revoked), `user_roles` with `admin` + `has_role()` security-definer, `coin_wallets` (user_id, balance), `coin_ledger` (user_id, delta, kind: grant/purchase/spend/refund, action, ref, created_at), `coin_prices` (action, coins). RLS: users read own wallet/ledger; only admins write prices/codes. Balance changes only through security-definer functions (`spend_coins`, `refund_coins`, `credit_coins`) called server-side.
- Invite redemption: server function validates and consumes the code at sign-up; OAuth sign-ups without a redeemed code are routed to an "Enter invite code" screen and blocked from the app until redeemed (guard in `_authenticated/route.tsx`).
- Every AI entry point (4 image routes in `src/routes/api/*` and all `*.functions.ts` Spark serverFns) gets a shared `chargeSpark(userId, action)` wrapper: reserve -> call gateway -> refund on 402/403/429/5xx or stream failure. Record gateway run id in the ledger for cost reconciliation.
- Payments: coin packs as one-time products; webhook under `src/routes/api/public/` verifies signature and credits coins idempotently by payment id.
- Tests: coin price math (cost x 1.3 rounding), spend/refund never goes negative or double-refunds, invite code single use.
