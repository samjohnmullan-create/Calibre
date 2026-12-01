<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Everkindle architecture
- owner_tier grants verified non-anonymous admins tier 3; billing and world membership stay separate. Why: full features without fake subscriptions.
- First Flame uses immutable founding_members rows and a locked claim RPC; no user FK prevents recycled numbers. Cached status is identity-keyed; tests use isolated PostgreSQL only.
- Marker edits use route-local previews and viewport-normalised drag deltas, then one feature-store operation; marker_scale lives in existing style JSON. Feature undo never claims to undo lore relationships. Why: per-placement edits preserve shared artwork and avoid pointer-move writes.
- Active private-artwork queries renew signed URLs before their 20-second expiry; the URL cache expires before the refresh interval. Why: long map/lore editing sessions must not reload expired image links.
- Map CommandDock is presentation-only; the existing map route owns tool state, geometry and persistence, while FeaturePanel docks responsively. Why: command-centre navigation must not create a second marker or saving system.
- Map content hierarchy and classification/filter rules live in map-navigation.ts; ContentBrowser consumes the existing RLS lore index with fail-closed secret filtering and route-owned session navigation. Why: browsing must never write lore, features or artwork, and Stage 3 must reuse canonical IDs and private image references.
- New marker placements/copies and inspector links share marker-library.ts layer rules; locked/hidden Fauna/Flora cannot be bypassed and nature lore requires markers. Local/projected markers share MarkerArt/MapBanner; backups/history/manual layer edits retain their data. Why: canonical artwork/layers stay consistent without rewriting old placements.
- Workspace overview counts use a SECURITY INVOKER aggregate RPC; lore/map indexes and private-file cleanup use shared pagination, with errors propagated. Why: bounded requests must not silently truncate records or report failed cleanup as success.
- Agent tools live in src/lib/mcp behind OAuth client-claim validation and caller RLS; ordinary callers have read-only catalogs, while world creation uses the verified administrator as owner. World updates, content writes and image access recheck admin role and world ownership on every call. Writes append body text, merge facts and use updated_at (relationship field snapshots) for concurrency; outputs strip secrets and storage references. Images are bounded PNG/JPEG/WebP bytes, never caller URLs; map uploads assign only initial artwork to preserve calibration. Lore gallery uploads use the existing private artwork gallery. Paid generation remains opt-in by server setting and requires approval per generation. No delete or publish tools. Why: admin automation must never modify other users' worlds, erase hidden content or fetch arbitrary URLs.
- Shared theme tokens define all workspace surfaces and accents; reusable EntryArtwork resolves existing private covers/heraldry through signed URLs, so presentation never duplicates media or lore.
- The public landing page uses a scoped night theme and bundled illustrations; shared Brand, SparkIcon and Button variants keep identity consistent across both workspace themes without exposing private project artwork.
- Political placements may reference a same-map region feature through style.region_feature_id; resolve its live geometry with territories.ts and derive group heraldry from canonical controls relationships, so boundaries and ownership are not duplicated.
- Spark banner generation uses a bearer-verified streaming image route and a fixed browser alpha clip/export frame; only reviewed artwork is assigned to canonical lore properties, so map and lore share one private image path. Durable banner_ai_access rows prevent automatic retries of denied AI access.
- Canonical lore lives only in `lore_entries`; map placements are `map_features` rows pointing at a lore entry, so renames propagate everywhere — never copy lore names into features except for unlinked notes.
- Map positions are normalised 0..1 image coordinates; a child map stores `coverage` (polygon in parent coords) and an affine `transform` fitted in `src/lib/ek/geometry.ts`, whose status rules are covered by `src/test/geometry.test.ts`.
- Historical state uses `valid_from`/`valid_to` integer years on features and relationships (non-destructive versioning); events are `lore_entries` of type `event` with `start_year`/`end_year`, participants are typed relationships.
- Data access is browser Supabase client + RLS via `is_project_member`/`can_edit_project`; files live in the private `project-files` bucket under `{project_id}/…` and are shown via signed URLs.
- The map viewer is a custom CSS-transform pan/zoom (`MapViewport`) with one SVG overlay sharing the transform; no map library, because fictional maps don't fit web-map projections.
- tsconfig relaxes noUncheckedIndexedAccess / exactOptionalPropertyTypes / noPropertyAccessFromIndexSignature to keep geometry and Supabase JSON code readable.
- AI map seeding calls Lovable AI from `src/lib/ek/ai/seed.functions.ts` (auth + RLS-scoped context) with helpers in `*.server.ts`; suggestions are only drafts until the user accepts, then become normal lore entries + map features — AI output must never be written as canon without review.
- AI map images go through the server route `src/routes/api/generate-map.ts` (bearer-verified, RLS client) because image SSE can't cross createServerFn; prompts are built only from style rulebooks (`src/lib/ek/map-styles.ts` → `rulesToPrompt`) and `src/lib/ek/settlement.ts`, so styles stay strict and reproducible.
- AI-detailed child maps use the drawn region (snapped to the output aspect) as coverage + rect transform, and copy parent features as new placements of the same lore entries (`carryOver`), never new lore.
- Land outlines are traced in the browser from the map/sketch image by `src/lib/ek/landmass.ts` (tested in `src/test/landmass.test.ts`) onto a `landmass`-category layer; slicing uses `splitPolygon`. The toolbar shows a tool only when the active layer archetype or current selection can use it (`showTool` in the map route).
- Civilisation/species/character entries use a structured culture blueprint stored as lore properties (src/lib/ek/culture.ts); Spark only fills empty traits, and figures are transparent base-layer WebPs so clothing can be layered later.
- Clothing overlays are reviewed image edits of the private base figure, saved with its source path so mismatched figures can't reuse them.
- Wardrobe slot designs live in canonical lore properties through wardrobe.ts; the culture panel and clothing generator share them, and Spark fills only empty slots so race/culture outfits never duplicate or overwrite authored facts.
- All visitor downloads use preprepared blobs and shared file delivery on supported touch devices; synchronous clicks preserve mobile user activation and delayed URL cleanup keeps downloads alive.
- Cache workspace reads briefly through the request-scoped QueryClient and skip unchanged lore saves; explicit mutation invalidation preserves fresh canonical data without repeat navigation traffic.
- Studio keeps canonical cast, beats/ideas and chapter saves; Spark drafts require review. Server quotes bound usage; private holds settle once/refund failures, with only the existing account exempt. Why: no canon overwrite or client-priced AI.
- Child-map markers, areas and routes are lifted onto the parent live (sub-pixel shapes dropped) via `projectIntoParent` (geometry.ts, tested in parent-sync.test.ts) instead of duplicate rows, so a town added while zoomed in shows on the wider map without drift.
- Google Ads tag loads only after canTrack("advertising"); claim conversion fires only on fresh claims. Why: consent first, no duplicates.

- Spark text calls pick per-task models via runStructured's model arg; cheap tasks bill quick/assist/token. Why: simple tasks stay cheap.
- Opaque lore covers use Seedream JPEG streams without replay; alpha artwork keeps its existing model. Failed streams refund coins. Why: protect transparency and avoid duplicate paid generations.
- Auth guard uses local getSession; links preload on intent. Why: no per-navigation auth round trip; RLS protects data.
