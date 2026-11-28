# Forge & Ink roadmap

## Detail boxes for every lore type
- [x] Characters and rulers: measurements & vitals (height, weight, apparent age, dominant hand, voice, scars), skills & capabilities, standing & means, background & daily life; rulers add rule & court. Descriptive stats, as chosen.
- [x] Every built-in lore type has a default box plus at least one more (71 boxes in all); no box repeats a fact the sheet already records, and earlier pack keys are unchanged.
- [x] Boxes fold, remember open/folded per account, hide without deleting and show a filled count; reading view shows only answered stats. Typical facts such as species height inherit to characters; person-only stats never appear on species.
- [x] Studio receives shown boxes within a per-entry budget; artwork prompts still exclude all box facts.
- [x] Rule tests pass; signed-in phone (411px) and desktop checks with temporary entries cover the default box, inheritance, save/reload, remembered fold, hide/restore, reading view, town and species sheets, with no sideways scroll or page errors. Temporary entries removed and saved preferences restored. Not published.
- [ ] Ready next: "Fill blanks with Spark" for a box (review before saving); let height, build and scars guide portraits and figures (kept out of artwork on purpose today); offer boxes on custom lore types by category; fold the main Blueprint card like the boxes; filter the lore list by box facts such as threat level or social rank.

## Token artwork names — comment 32998b3e-9c30-452f-9ad0-7252db7bd3bb
- [x] Rename token picker and six built-in display names for illustration rather than maps; preserve custom names, style IDs, rulebooks, prices and saved artwork.
- [x] Real signed-in picker verified at desktop/phone widths: all names visible, selection works, no overflow or runtime errors; five token regressions pass and preview build OK. No generation, artwork write or publication.

## Expanded appearance choices
- [x] Expand independent hair colour/length/texture/style, facial hair, eye colour/shape/pupils, skin undertone/texture/patterns, face/ears/nose and chest/waist/hips/limb proportions without replacing saved traits.
- [x] Add non-graphic sex-characteristic and reproductive anatomy choices to optional physiology, separate from image prompts.
- [x] 40 focused tests passed, preview build OK; real signed-in character and species choices save/reload, old Braided/Luminous traits remain, reader mode works and phone has no horizontal overflow or runtime errors. Temporary entries removed; no paid generation or publication.

## Optional lore deep-dive packs
- [x] Add collapsible physiology/bonds, combat, arcane, ecology, customs and psychology packs using canonical lore facts; no explicit sexual-generation features.
- [x] Resolve live species/cultural baselines by canonical ID, with personal overrides; exclude pack facts from artwork prompts and supply enabled resolved facts to Studio without changing prompts, models, prices or review flow.
- [x] Focused rules and existing writing/artwork regressions passed; real signed-in add pack, inheritance, override, save/reload, restore baseline and phone reading verified without overflow or runtime errors. Temporary entries removed. No paid generation or publication; unrelated unfinished Studio work unchanged.

## Writing Studio 2.0
- [ ] Collapsible one-window layout, focus mode and remembered per-account panels; retain chapter saves.
- [ ] Canonical featured cast, ordered beats and chapter/book ideas with same-world access checks.
- [ ] Cost-backed estimates, atomic holds and single-use settlement/refunds; preserve account-specific unlimited access.
- [ ] Lore-aware outlines, streaming Director/Continue drafts, inline helpers, context choices and review-only insertion.
- [ ] Update What's new and public roadmap; test database/pricing and verify real signed-in desktop/phone flows.

## Beck clothing generation
- [x] Reproduced a completed outfit failing during figure decoding after its private link expired; keep authenticated figure bytes throughout generation and use fresh private downloads for save/export.
- [x] 21 focused tests passed and preview build OK; signed-in Beck checks with 25-second local image fixtures confirm both modes prepare drafts and downloads past link expiry, without saving test artwork. A prior provider safety refusal is terminal; no prompt/model change or further inference probes, so post-fix real AI generation remains unverified.

## Performance check and current release
- [x] Measured homepage first paint p75 4.77s (39 readings), response p75 2.19s (47); other pages have insufficient samples to rank. Cloud has no exhaustion and ordinary reads average 1–5ms, so no paid capacity upgrade needed.
- [x] Removed the all-theme font download; load only the selected material, preserve the default reading font and preload homepage title artwork. No Spark prompt, model or price changes.
- [x] Updated What's new with current Spark modes, loading improvements, independent territory tools, detailed coasts and themed member emails; corrected stale homepage pricing copy and duplicate update keys.
- [x] 446 tests passed (18 optional integration tests skipped); final loading regressions pass and preview build OK. Signed-in phone/desktop worlds, lore, atlas and writing checked with no overflow or runtime errors; Earth artwork finished loading on phone. Basic security checks report no issues; deep scan not rerun.
- [x] Publication requested for forgeandink.com after saving the verified release; deployment completion is not yet confirmed.

## Spark mode controls beside generation
- [x] Add a visible Lite/Thinking choice beside every shared Spark action, preserving saved preferences, prompts and prices; choices wrap directly underneath when space is tight.
- [x] Signed-in phone/desktop checks confirm Thinking saves after reload and tags change from 2 to 4 coins; restored Sam to Lite. No overflow/runtime errors; 22 focused tests pass and preview build OK. No paid generation or publication requested.

## Loading delays and false empty worlds
- [x] Show visible page-loading placeholders rather than a blank dark screen.
- [x] Load dashboard and lore data through shared query options before rendering real counts/content; report failures with retry.
- [x] Remove repeated welcome-coin waits from navigation; signed-in desktop/phone checks with delayed real requests show 30 lore entries and 2 maps, lore opens, a simulated outage recovers through retry, no overflow or runtime errors. Focused loading regressions pass; preview build OK. Not published.

## Dark Basalt & Magma defaults and emails
- [x] Keep new-member defaults dark Basalt & Magma through intent selection; preserve saved appearance choices and isolate preference caches by user. New/default and saved-choice rules covered by tests.
- [x] Match all shared email layouts to charcoal/crimson with a legible light logo; all eight previews checked at desktop/phone widths, no overflow or runtime errors. 25 focused tests pass; signed-in workspace loads in dark Basalt & Magma. Not published; real new-account delivery remains unverified.

## Member thank-you emails
- [x] Branded member welcome and First Flame confirmation, using supplied logo, personal feedback requests and account/roadmap links.
- [x] Verified-member and claim hooks with server-derived recipient/number, forward-only eligibility and managed delivery keys; no email queue or schema changes.
- [x] Enable member sending with Sam’s confirmed Gmail reply inbox; no retroactive sends before activation.
- [ ] Publish the email changes and verify an actual new-member/founder delivery afterward.
- [x] Set up matching branded authentication emails for account confirmation, reset, sign-in, invitation, email change and security codes; all six secure previews render, unsigned requests are rejected, and the signed-in dashboard remains usable.
- [x] Welcome/founder layouts checked at desktop and phone widths with logo loading, no overflow, and six focused email tests passing.

## Map accuracy, reference grid, lore biomes and live sky
- [x] Reference grid: lettered columns / numbered rows on every map, the square under the pointer or tap, grid references in the map inspector and on lore pages; zoomed-in maps show which squares of the wider map they cover and can overlay them.
- [x] Placement accuracy: Spark reads a gridded, numbered copy of the map; continents are matched to landmasses by sight, continents sharing one landmass get their own outlines along its unchanged coast, borders are trimmed to the land they sit on, and latitude/geography context is supplied.
- [x] Re-check continent links proposes corrections for review; Outline missing land traces coast that was skipped without touching existing outlines; continents Spark cannot see are named rather than guessed.
- [x] Lore biomes: any biome entry carries its own map colour and climate profile, appears in new world plans and map art, and is drafted as an area linked to its entry; Spark fills empty profile fields for review.
- [x] Live sky: weather systems from afar, clouds closer, birds up close; rain, snow, fog or ash by regional climate; personal switches, reduced-motion respected, nothing saved into map data.
- [x] Checked on the real Earth map without saving anything: Spark's re-read proposed Africa/Europe/Asia as separate outlines on the joined landmass and corrected Antarctica, North America and South America; the tracer finds the un-outlined Australia. Temporary-world checks covered a zoomed-in map's two-level references, a custom biome filled by Spark and painted in its own colour, the sky switch, the missing-land tool and the phone layout; all temporary data removed. Field Guide and What's new updated. Not published.
- [ ] Earth map itself is unchanged: the author runs Spark → Outline missing land, then Re-check continent links, and accepts what looks right.
- [ ] Next for maps: measure tool that reports distance between two grid squares; printable/exportable map with the grid burnt in for the table; night-and-day and seasonal sky tied to the world calendar; wind and current arrows from the climate model; grid square search ("go to D4") in the map browser.

## Existing lore at map creation
- [x] New Spark maps include existing continents and political region/border drafts; names-only lore is included, canonical entries reused and continent outlines preserved. Independent polygons preview before acceptance; invalid polygons fall back honestly to proposed locations.
- [x] 46 focused regressions passed; real signed-in Spark state/region suggestions accepted and reopened as three canonical areas with the original continent unchanged. Phone zoom has no page overflow or runtime errors; temporary worlds/uploads removed. Preview build OK; not published.
- [x] Assessed optional regional weather: reuse canonical Climate/Biome kind facts and existing climate simulation, broad clouds when zoomed out, smaller birds when zoomed in; no external forecast or AI calls needed. Respect reduced motion and keep effects separate from saved geometry.
- [x] User chose to build everything discussed; tracked in the section above.

## Non-destructive states and regions
- [x] Draw separate states/regions inside a selected continent on Political borders, create/link region lore and reuse automatic located-within linking without changing the continent.
- [x] Verified the original geometry stays unchanged, real nested-region creation/link/reload and phone drawing controls; 362 regression tests passed and all temporary records were removed.

## Performance, security and owner access
- [x] Measured homepage visitor first paint p75 at 6.1s (46 readings); made both font sheets nonblocking, deferred secondary fonts and preloaded hero artwork. Patched dependencies; production dependency scan now reports no known vulnerabilities.
- [x] Verified existing administrator account receives tier 3 through all server/DB feature gates and displays complimentary access; billing, coins and world permissions unchanged. Five isolated database tests passed.
- [x] 361 regression tests passed; preview build OK, desktop/phone rendering and signed-in tier readback verified. Ready for requested publishing; deeper security review remains asynchronous.

## Slot pricing and Seedream cover trial
- [x] Match trait/wardrobe filling badges to the existing 5-coin charge; keep figure and outfit models/prices unchanged.
- [x] Use Seedream for opaque covers/portraits with canonical references, JPEG storage and no replay; retain alpha-dependent artwork. Covers remain 8 coins; provider cost is 0.18 credits plus 0.12 per reference.
- [x] Real reference-guided portrait generated, saved and reopened; real 5-coin slot fill saved and reopened on phone without overflow. 40 focused tests passed; commit without publishing.

## Seed new Spark maps with continents and lore
- [x] A freshly generated map opens with one reviewable list: landmasses traced and divided into continents (lore continent names first, Spark names the rest) plus existing unplaced lore pinned by Spark; nothing is written until accepted.
- [x] Import wizard passes a one-time seed flag; the map clears it after running so refreshes don't re-run. 347 tests pass, build OK. Not published.

## Trait filters, trait-aware tokens and trait gaps
- [x] Map browser filters for ticked traits (Temperament, Habits, Rarity, Biology, Domestication, Size, flora Effects/Lifecycle/Growing conditions/Cultivation) alongside existing Habitat/Diet/Movement.
- [x] Spark token prompts include visual traits (Size, Covering, Limbs, Natural weapons, Breath & element, Biology, Growth form, Magic) as reference facts; behaviour-only facts and file paths stay out.
- [x] Added tick-box groups: Habitat for fauna/flora, Domain for deities, Attunement for artefacts, Source & Cost for magic.
- [x] 342 tests pass (new filter, token-prompt and trait-group tests included). Not published.

## Lore galleries and automatic Spark references
- [x] Entry galleries with private uploads, captions, full-image navigation, cover reuse and removal of gallery-only references; imported/generated canonical assignments archived without duplicating files.
- [x] Cover, token, banner, figure and clothing generation automatically resolve same-entry artwork through caller permissions and private storage; existing formats and review-before-save preserved.
- [x] 337 regression tests and 5 isolated PostgreSQL gallery tests passed. Signed-in uploads, captions, cover reuse, reload, reader/phone galleries, removal and a real reference-based Spark token assignment/read-back verified; temporary entry removed, no runtime errors. Other generator formats verified through request tests, not live generations. Not published. Gallery references are omitted from cross-world restores like existing private artwork, and reference requests are bounded to 50 MB total.

## Homepage title — comment cfc5dd81-f4d3-4289-a6ce-70f9430e789d
- [x] Replace the homepage text title with the supplied transparent wordmark, keeping the accessible heading and original artwork proportions; desktop/phone artwork and layout verified, no overflow/runtime errors, build OK. Not published.

## Supplied cleaner brand assets
- [x] Replace shared light/dark navigation lockups and compact marks with the supplied transparent vectors; matching favicon updated. Homepage, sign-in and roadmap checked at desktop/phone sizes, both logo modes loaded without overflow or runtime errors; preview build OK. Not published.
- [x] Review supporting imagery; retain current page artwork rather than introduce embedded promotional text or unconfirmed feature/benefit claims.

## Early-user feedback, founder prompt, public roadmap
- [x] Feedback form opens from account menus, world sidebar and phone "More" sheet; no floating button.
- [x] Dashboard card invites unclaimed signed-in users to claim a Founding 50 place in one click (kept as a choice, not automatic).
- [x] Public /roadmap page from the uploaded brief, linked from homepage header/footer and account menu. Signed-in menu/card checks not exercised in browser; not published.

## First Flame — scoped Founding 50 MVP
- [x] Add immutable, own-visible founder assignments and verified-only atomic claim/status functions; deployed additive schema, no existing records changed.
- [x] Reuse homepage, sign-in return path and desktop/mobile account menus for invitation, cached live count and numbered badge.
- [x] 320 existing tests plus 8 actual isolated PostgreSQL tests passed, including duplicate/final-slot races, eligibility, own visibility and non-recycling. Signed-in/public production reads and desktop/mobile isolated claim/error/full/reload/menu states passed; zero production slots consumed. UI awaits publishing.

## Moon-Fox placement repair
- [x] Swept library/presets/inspector/Spark suggestions, duplication/adoption/detail copies, local/parent/child rendering, lore token commits, backup restore, image import, feature history/store, MCP tools and database artwork/project checks. Fixed new-copy layer resolution, fauna/flora default lore types, seed eligibility and shared projected token rendering; preserved imports/history/manual changes. 320 tests pass, build OK; real Moon-Fox phone/desktop artwork rechecked. Projected rendering/detail generation remain code-reviewed, not exercised with child maps; no further data/settings/permission changes.
- [x] Moon-Fox was linked to a 55-point land outline, not a marker. Repair keeps the outline as Landmass 3 and uses the canonical token pin at its former label position; no lore/artwork copies.
- [x] Library/preset/suggestion placements prioritise matching layers; inspector linking updates canonical ID and layer together and rejects fauna/flora on non-marker shapes. Dedicated nature layers cannot be bypassed when locked/hidden.
- [x] Signed-in phone tap placement, canonical token bytes/rendering, reload and desktop artwork verified; original Fauna lock restored. 316 tests pass, preview build OK. Paid generation, separate viewer and cross-map placement not retested; not published.

## Map Command Centre — Stage 4
- [x] Direct selected-marker drag with 6px threshold, normalised grab offset, per-placement marker_scale in existing style JSON and canonical-reference duplication; no schema/artwork changes.
- [x] Compact mobile/desktop actions, visible/unlocked layer guards, local previews, cancellation and rollback; confirmed affected rows and serialised marker/history saves.
- [x] Signed-in desktop select/duplicate/drag/resize/undo/redo/reload, failed PATCH rollback, fallback Fort symbol change; 411×765 touchscreen selection/drag/pan/pinch/cancel-size, no overflow/errors; locked read-only and hidden-marker absence exercised. Four original markers retained, test copies deleted, all layers restored. 306 tests passed before final no-row-delete test addition.
- [x] Limits: moves/duplicates use feature-only history and leave canonical located_within unchanged pending Stage 5 reconciliation; manual relationships untouched. Token replacement remains canonical, not per-placement (only existing fallback symbols can be changed here). Separate viewer, paid generation, cross-map/road/territory writes and layer reassignment were not retested. Stage 5 and publishing not started.

## Map Command Centre — Stage 3
- [x] Integrate canonical token thumbnails and existing TokenCreator into category browsing; settlements and historical locations reuse existing types/facts.
- [x] Repeated canonical-ID markers, mouse preview, mobile Cancel/Done and save counts reuse layers/store/renderer; network and response failures roll back.
- [x] 294 regression tests passed before final category additions; desktop three-copy/save/reload, actual token images, zoom/pan alignment, phone placement and real touchscreen/undo/redo passed. Simulated rejected save showed accurate error and no phantom; no browser errors or page overflow.
- [x] Actual viewer session: secret lore/signing denied, public token signing allowed, generation returned 403, marker write rejected and editing disabled. Existing storage SELECT narrowly hardened; no files copied. Temporary markers, secret fixture and viewer membership removed.
- [x] Stage 4 not started; not published. Paid Spark generation/assignment, token replacement fan-out and cross-map copies not exercised. Existing located_within logic unchanged; already-issued image links expire within five minutes. Existing map labels may overlap at dense zoom levels.

## Map-image disappearance — comment ebf79f94-7442-4089-9fcf-dc984e7d62f0
- [x] Confirmed whole-map artwork and linked marker images remain saved and load; original disappearance not reproduced.
- [x] Renew active private-image access before expiry and on return/remount; seven focused tests pass.
- [x] Signed-in marker colour update/save/reload retained map and token artwork; colour restored. Desktop and phone screenshots checked, no overflow/runtime errors. Synthetic browser-clock renewal check was inconclusive; automated mounted-query renewal test passes. No maps, lore, artwork or coordinates replaced; not published.

## Map Command Centre — Stage 2
- [x] Add declarative content hierarchy within the existing command drawer, independent from editing actions.
- [x] Search permitted canonical lore with combinable existing-property/tag filters and accurate empty states.
- [x] Preserve artwork references, session navigation, permissions and map records; no schema changes or Stage 3. Browser navigation issued no lore/map/feature/layer writes.
- [x] 285 tests passed; signed-in 1280×1800 and 411×765 checks verified Nature/Fauna, real search, combined Diet/Movement, empty Battles, drawer close/reopen memory and Select command; no overflow/runtime errors and build OK. Separate viewer session, child maps and editing writes not exercised; security isolation tested with fixtures. Stage 3 artwork selection deferred.

## Map Command Centre — Stage 1
- [x] Establish coordinate, artwork, layer and access test baseline.
- [x] Reuse editor actions through a collapsible command dock and responsive inspector.
- [x] Verify desktop/mobile category switching/collapse, real marker inspection, desktop docking, touch pan/pinch, terrain access, token image fetch and temporary label placement/save/reload/delete/undo/keyboard redo; 277 tests passed and preview build OK.
- [x] Stop before Stage 2. Child maps and separate viewer sessions not exercised; paid Spark generation and full road/territory writes not rerun. Schema, storage paths, viewport renderer and feature persistence unchanged; temporary labels removed.

## Publication readiness (19 November 2026)
- [x] Replace per-world summary requests with caller-scoped counts and report loading failures; signed-in browser confirmed one aggregate request.
- [x] Page lore and overview map reads without silently cutting off results; 1501-row regression passes, 48 real lore links verified.
- [x] Page private-file cleanup and stop world deletion when cleanup fails; 1002-file/nested/error regressions pass, temporary world and file cleanup verified.
- [x] Run regression tests and verify signed-in pages and cleanup: 265 tests passed, build OK, desktop/phone no overflow or runtime errors. Publication request follows final commit; live payments/paid Spark and hosted OAuth-client writes not retested.

## Worldbuilding search optimization
- [x] Update homepage search and share title/description for worldbuilding tool and lore builder; verified in browser, build OK. Reaches live site on next publish.
- [ ] Separate www sitemap submission blocked: Google lists only the verified apex property; www homepage and sitemap redirect to apex. Existing apex sitemap downloaded with six URLs, zero errors/warnings. No duplicate www URLs created.

## Admin AI writing
- [x] Extend owned-world admin tools to relationships, map metadata, manuscripts/chapters, calendars and timeline events; private image viewing/uploads (4 MB, initial map art only), no coin spending. Discovery: 39 admin / 23 ordinary tools; 48 tests passed. Signed-in saves/updates and image upload/read verified; temporary records removed. No Cloud/OAuth service changes. Republish and refresh assistant discovery required; hosted OAuth-client flow not retested.
- [x] Add conditional admin-only lore create/update tools restricted to owned worlds; retain regular read tools.
- [x] Update consent and connection guidance; test discovery, permissions and saving; regenerate manifest. Admin save/update verified through signed-in UI; temporary entry removed. Hosted OAuth-client write flow awaits republishing and client refresh.

## Lore pages rewrite (Nov 2026)
- [x] Archetype dossiers with Body form (dragons never humanoid), per-type Spark artwork, type-specific attributes and traits
- [x] Smart tags with counts, presets, trait-derived and Spark suggestions; tags filter the library
- [x] Entry points (atlas, chapters, history, mentions, located-within trail) and reader mode
- [x] Worlds page "Import world" accepts Word, Markdown and text files as well as backups
- [x] Spark prices visible to every signed-in member (accounts made after invites were removed saw "Cost unavailable")
- [x] Tests, browser check on phone + desktop, AGENTS rules
- [ ] Next lore ideas — aliases / also-known-as, canon status badges (draft, canon, rumour), mention hovercards in reader mode, public read-only codex link
- [x] Explain starting options and offer section switches during setup and Settings — verified creation, saved choices after reload and navigation off/on; six tests passed, test project deleted and preferences restored.
- [x] Comment e305f0cb-19eb-45aa-bf5a-d979f4e7d3e4 — crimson/red shared accents and sidebar glow; Atlas light/dark and lore desktop/phone verified, four preference tests pass; replied
- [x] Sweep repeated loading across screens — wallet/theme/admin reads reuse verified user, terrain reads wait for active lens; shared editor/search and major screens checked, 18 tests pass; live paid AI and checkout not rerun, first load still ~4 seconds
- [x] Try uploaded stone background on dark Basalt & Magma — compressed 2.9 MB to 301 KB, desktop/phone checked without overflow or errors
- [x] Investigate current lore slowdown — removed duplicate Auth request and closed-search traffic, reduced rich-text transaction work; signed-in navigation/search/save/reload verified, nine tests pass; initial page still around four seconds in sandbox
- [x] Comment c35298db-1882-456e-9d8d-a9181a042cbf — relationship web zoom/drag/reset; signed-in mouse wheel, dragging, touch controls and lore selection verified; four graph tests pass
- [x] Phase 3 tactile CSS engine — per-material grain/fleck/fibre SVG textures, ember rim-light, leather vignette, glass edges, paper deckle, velvet sheen, marble polish; reduced-motion safe
- [x] Rebrand follow-through — verified signed-in worlds/lore and all six light/dark themes; corrected palette inheritance and dark Paper & Ink; mobile chooser and lore have no horizontal overflow; preferences restored, four tests pass
- [x] Refine Ink & Forge logo: rough, bold single-colour identity with a pen smashing through the anvil; inspected light/dark versions without replacing the website logo.
- [x] Non-AI create-and-link in lore and chapter @ pickers: typed matches, duplicate warnings, persistent creation without leaving writing; signed-in desktop/mobile save/reload verified, 11 tests pass
- [x] Show current coin costs on every paid Spark action, including repeats and combined map generation; verified signed-in mobile/desktop costs, no phone overflow, seven tests pass
- [x] Comment 68dd48e1-5660-485c-906f-d774f9d5af57 — confirmed generated map saved latitude/elevation/world plan; corrected parchment/cyan sea masking; verified elevation, temperature, rainfall, biomes and reload; 39 tests pass
- [x] Deep security scan hardening — project ownership immutable, 64-bit invite codes, has_role locked to self/admin, signed artwork URLs reduced to 5 minutes; published
- [x] Map data consistency sweep — saved terrain/biomes bound to artwork versions; legacy data hidden after replacement; north-up nested maps derive parent latitude bands without copying raw overlays
- [x] Fix new-map climate/land display — confirmed separate saved data, corrected muted parchment sea detection shared by terrain and land tracing; verified elevation, temperature, equator and accepted biome views
- [x] Spark lore review — organise notes, identify @links/facts and review connected new entries before applying; verified live review, saved organisation, created continent, @link and typed relationship on reload
- [x] Choose existing lore worlds during map creation and retain the canonical link through saving — verified Annwn generation, save, reload and mobile selection
- [x] Less ordered world geography — varied continent sizes/layouts and explicit north/south polar coverage; real generation showed a dominant continent, smaller offset landmasses and polar ice at both edges
- [x] Optional natural/fantasy biome choices during map creation — automatic defaults, climate-aware placement and review warnings; verified real desert/fey generation and mobile layout
- [x] Combined world generation — reviewed terrain/water/biome plan drives map art; accepted elevation, latitudes and zones saved and verified through a real generation and reload
- [x] Preserve elevation heatmap colors — neutral contour grid, untinted terrain, accurate legend, no competing area fills
- [ ] Match heatmap to the user's reference palette — awaiting the reference image or palette
- [x] Starlit fireside redesign — shared dark/light theme, logo and favicon, buttons and Spark controls, product landing page; verified desktop/mobile, sign-in links and signed-in workspace
- [x] Culture wardrobe panel — saved body-slot outfit designs and Spark generation on the existing figure
- [x] Investigate and reduce repeat page loading and unnecessary lore saves; verify signed-in navigation
- [x] Clothing for figures — culture-informed transparent outfit overlay, review, save, toggle and export without changing the base
- [x] Interface refresh — editorial home, grouped navigation, atlas previews, clear map modes, lore artwork and formatting states
- [x] Replace the current colour palette with Mineral & Teal and editorial typography in both themes
- [x] Political borders reuse region boundaries and show the controlling group's banner
- [x] Spark group banner generator — fixed swallowtail silhouette and dimensions, lore-based artwork, review before assignment
- [x] Group banner designer — transparent WebP/PNG export, saved group identity, lore and atlas display
- [x] Phase 1 — sign-in, projects, dashboard, quick capture, lore library/editor, @-links, search, export, themes
- [x] Phase 2 — map import wizard, nested maps, pan/zoom, breadcrumbs, positioning, landmark calibration
- [x] Phase 3 — overlays (marker/area/route/label), lore linking, layers & presets, contested territory, era filter, undo/redo
- [ ] Phase 3 polish — add/remove polygon vertices, marker clustering, saved custom views
- [x] Phase 4 — fictional calendars & eras, era-grouped visual timeline, era filter
- [ ] Phase 4 follow-up — era picker on the atlas year filter, day/month dates on events, advanced cross-category filters
- [ ] Phase 5 — family trees, relationship web, civilisation/religion/magic/ecology designers
- [x] Writing Studio — books, ordered chapters, POV/setting/year, word goals, split-screen lore docket, Spark helpers
- [x] Towns and places added on zoomed-in maps show on the parent map
- [ ] Phase 6 — Explore Mode, Markdown import/export
- [ ] Phase 7 — multiverse explorer, AI assistant, sharing, subscriptions
- [x] AI map seeding: tap/outline a spot → suggest area, biome, town or POI → review → add
- [x] AI map generation: style rulebooks (built-in, custom, copied from parent), region detailing with carry-over, zoom transitions, parent edge context, neighbour hand-off, world map generation, population-aware towns, place suggestions
- [ ] AI artwork for characters/items (option B)
- [x] Flame gradient (blue → red → orange) on primary actions; AI branded "Spark" with flame button
- [x] Atlas "Create map" (Spark, any place from lore), view/edit mode, overlap picker, locked layers click-through
- [x] Sketch-and-stamp landscape builder → Spark render
- [x] Route types (highway, track, shipping lane, caravan), tolls/inns/lighthouses, Spark route tracing
- [x] Delete a map (settings menu)
- [x] Map lenses (political, climate & land, economy, arcana, fog of war), layer types with scoped tools & symbols, fog of war reveal, live legend
- [ ] Next overlay ideas — history ghosting, travel-time calculator, wind/current flows, auto borders from capitals, story travel paths

- [x] Active layer picker on toolbar; tools follow layer type; tap first point to close areas
- [x] Lore exports chips + trade relationships; Economy view shows town exports
- [ ] Next: scout-radius fog reveal, resource stamp on map writing to town lore, trade-route goods from "trades with" links
- [x] Map width presets (Spark asks when creating), scale bar, route distance & travel times, children inherit size
- [x] Contested territories: held-by owner, claimants with reasons, two-colour striping
- [x] Parent map outlines shown on zoomed-in maps, one-tap "place all here" (same lore)

## Public beta
- [x] Invite codes, beta gate, admin page
- [x] Spark coins: charging + refunds on every AI action, Coins page
- [x] Coin packs checkout (test mode)
- [ ] Go live with payments — needs Terms, Refund and Privacy pages plus your legal name, then verification
- [x] Measured real AI costs and retuned prices (text 5, image 3, map 6, map_hd 10)
- [x] Terms/Refund/Privacy pages, hourly Spark rate limits, security scan (deep scan running)
- [x] Fresh deep scan clean — reaffirmed 64-bit invite codes as latest migration, final warning marked fixed; zero active findings
- [ ] Overlay fixes — river/lake overlays, child-map terrain data, sea-detection recheck
- [x] Stripe checkout for coin packs (purchase credits coins; no subscriptions)

## Done
- [x] Agent integrations: OAuth-protected read-only world/lore/map server and browser-local Field Guide tools; requires republishing for the hosted revision.
- [x] Tutorials: searchable Field Guide (sidebar, phone More menu, map toolbar, ? key), self-ticking Getting started checklist on each world's Home with collapse/hide/restore, and how-it-works primers on empty Atlas, Lore, Timeline, Relationships and Writing pages
- [x] Beta suggestions box: floating Feedback button on all signed-in pages, beta_feedback table (own insert/read, admin read-all), admin page feedback list. Verified end-to-end.
- [x] Lore builder essentials: @-link hover previews, secret/spoiler blocks, relationship web, family trees, year filter, guided blueprints (magic, faith, deity, settlement, faction, language) + saved per-world field templates, nested lore tree from "located within"

## Map usability (Nov 2026)
- [x] Grouped map tools with subtools (Place, Territory, Roads & Routes, Terrain, Spark)
- [x] Placing pins creates/links lore and updates "Found in"
- [x] Child maps inherit parent elevation
- [x] Spark places existing lore on maps (review first)
- [x] Connect road from a settlement; road ends snap to towns
- [ ] Optional extras awaiting choice: measure tool, quick filter, pin clustering, journey planner, collaborator notes, snapshot export
- Google Ads Founding 50 campaign: goal + countries set; budget AUD 10/day set; conversion goal created; next: consent choice, install tracking, readiness, creation, campaign type, ads and sign-up tracking.
