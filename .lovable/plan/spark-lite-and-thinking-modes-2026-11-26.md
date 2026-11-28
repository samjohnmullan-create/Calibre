# Spark Lite and Thinking modes

## Goal
Every Spark feature gets two modes: **Lite** (cheaper, still capable model) and **Thinking** (the best model for that task). Both modes use the exact same prompts, lore context, reference art and safety rules — only the model, reasoning depth and coin price change. Nothing already built is removed or rewritten.

## What stays exactly the same
- All prompts, instructions, lore context, automatic art references, style rulebooks and sensitive-content wording.
- Reviewable drafts (Spark never writes canon without review), refunds on failure, hourly limits, admin full access.
- Your recent choices: base figures and outfits keep their current models; covers/portraits keep Seedream; transparent art keeps its current model.
- Existing prices remain the price of whichever mode matches today's model, so nobody pays more for what they get now.

## How the choice works
- A **Spark mode** setting (Lite / Thinking), saved per member, defaults to Lite.
- Each Spark button shows its price for the current mode and has a small arrow to switch mode for that one generation — no pop-up on every click.
- Big actions (world plans, map images, smart import) show both prices before starting.

## Model per feature (proposed)
| Feature | Lite (today's model unless noted) | Thinking |
|---|---|---|
| Tags, continent names | GPT-6 Luna — 2 | GPT-6.1 Sol — 4 |
| Trait / wardrobe fill, biome profiles | Gemini Flash — 5 | GPT-6 Astra — 8 |
| Map vision (seeding, borders, routes, elevation, state split) | Gemini Flash — 10 | GPT-6 Astra — 15 |
| Writing, lore review, world plan, smart import | Gemini Flash (new) — 5 | GPT-6 Astra (today) — 10 |
| Map tokens | GPT Image Flare — 4 | GPT Image Sunburst — 8 |
| Covers & portraits | Seedream 5 Pro — 8 | Seedream 5 Pro, higher quality — 12 |
| Banners, figures, outfits | Sunburst (unchanged) — 8 | Sunburst, high quality — 10 |
| Map images | Current model, standard — 12 / HD 20 | Current model, high quality — 18 / HD 28 |

Final Thinking prices are set from measured AI cost +30% (your existing rule) after a test call of each.

## Making sure you never lose money
Measured last 30 days (project running costs, not building): AI about 52 credits, database about 4.8, server functions about 3.1, network under 1 — so hosting is roughly 9 credits a month today and AI is most of the running cost. Building the app (about 1,060 credits) is your own work cost, not per-member.

Rules every price must pass (checked by an automatic test, so a future change can't break them):
- Coin value uses the **worst case**: the cheapest a coin is ever sold — the Hoard pack with the 10% plan bonus (935 coins for $25 ≈ $0.0267/coin) — minus card fees (about 2.9% + 30¢ per payment).
- Each mode's price ≥ its measured AI cost × 1.3, plus a hosting share per generation (storage, network and server time for that image or text).
- Free coins (50 welcome) and plan coins are counted as cost you carry, so each plan's monthly price must cover its included coins at worst-case AI cost plus that plan's share of hosting. Today: Smith 120 coins/$8, Master 250/$15, Guildhall 600/$35 — each is checked.
- Hourly limits stay, so one member can't run up costs faster than they pay.
- An admin cost panel shows, per month: coins spent per mode, AI credits used, hosting credits, and money received, so you can see margin directly.
- Credits are turned into dollars at the top-up pack price (the higher, safer rate), so every margin check uses the worst case.

## Build order
1. Write tests that capture each feature's current prompt text, so we can prove Lite and Thinking receive identical prompts.
2. Add Lite/Thinking prices to the price table (new rows; existing rows untouched).
3. Add one shared mode → model lookup; every Spark feature asks it for a model, prompt code untouched.
4. Add the mode setting and the button price/arrow control; update Pricing and Coins pages.
5. Add the break-even test and admin cost panel.
6. Test one real call per mode per feature, check refunds and charges, run the full test suite.

## Technical details
- `src/lib/ek/spark-modes.ts`: `SparkMode = "lite" | "thinking"`, table `{ task → { lite: {model, action, effort}, thinking: {...} } }`; tested in `src/test/spark-modes.test.ts` (every task has both modes, both priced, Lite ≤ Thinking).
- `runStructured` keeps its signature; callers pass `modelFor(task, mode)`. Prompt builders stay pure and are snapshot-free asserted by equality across modes.
- Server functions/routes accept an optional validated `mode` (default `lite`); the server, not the browser, picks model and price.
- New `CoinAction`s like `text_thinking`, `image_thinking`, `map_thinking`, `map_hd_thinking` inserted into `coin_prices` plus matching rate limits; `spend_coins` already reads prices by action.
- Mode preference saved in existing profile prefs (no new table).
- Thinking uses `reasoningEffort: "medium"`; Lite uses `low`, matching current behaviour.

## Optional ideas
- Per-world default mode.
