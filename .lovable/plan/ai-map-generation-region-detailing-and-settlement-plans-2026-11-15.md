# AI Map Generation, Region Detailing and Settlement Plans

## Goal
- AI can create a top-level world map.
- AI can turn any region of a map into a new, more detailed child map.
- Each style follows strict rules, so maps stay consistent at every level.
- A town's map size and layout reflect its population.
- Moving between levels should feel seamless.

All AI output stays a draft until the user accepts it. Accepted maps become ordinary imported maps, with the same layers, calibration and lore links as uploaded maps.

## 1. Style rulebooks
Each style is a strict, named rule set with these parts:
- **Palette**: exact colours for land, water, ink, accents and paper.
- **Linework**: stroke weight, coastline treatment, hatching or no hatching.
- **Terrain symbols**: how mountains, forests, hills, marsh and desert are drawn, such as icons, shaded relief or flat fills.
- **Typography**: whether text appears. The default is no text, because labels belong to Everkindle overlays, so names stay editable and in sync.
- **Lighting and texture**: paper grain, vignette, sun direction.
- **Projection and view**: flat top-down, with no perspective tilt and no frame or compass unless the rule allows it.
- **Forbidden elements**: for example, no photographic textures in an ink style.

Built-in styles:
- Antique parchment ink
- Painted fantasy atlas
- Topographic relief
- Clean modern cartographic
- Hand-drawn sketch
- Satellite-like realism

Custom styles:
- Users can duplicate a style and edit its rules to make their own.
- Each map records the style and the version of the rules it used. Later child maps reuse the exact same rules.

**Style inheritance:** a child map defaults to its parent's style. When the parent was imported rather than generated, the AI first studies the parent image. It then writes a derived rulebook covering palette, symbols and linework. The user can review and save that rulebook as the project's style. Later children follow it.

## 2. World map generation (top level)
New option in the map importer: **Generate with AI**. The steps are:
1. **Describe**: the AI draws on the world's lore, including continents, climate, kingdoms and existing names. The user can add a short brief.
2. **Pick a style and shape**: choose the aspect ratio, the land/sea balance, and the number of continents.
3. **Preview**: the AI builds the image. The user can regenerate it or make a targeted edit ("more islands in the east").
4. **Accept**: the image is saved like an upload, and the normal Identify → Finish steps follow.

Optional step: the AI suggests outlines for continents and regions as draft overlays, which the user accepts one by one. This reuses the existing seeding review.

## 3. Region detailing (upscale a region into a child map)
New **Detail region** tool on any map:
1. Draw a box or outline around the area, then name it. Naming it creates or links its lore entry.
2. Everkindle cuts out that part of the parent map at full resolution. The cut-out goes to the AI with three things:
   - the style rulebook
   - the lore for the region and its neighbours
   - the overlays already inside the area, such as rivers, roads, towns and borders, plus where they sit inside the cut-out
3. The AI redraws the area in more detail. It must keep coastlines, rivers, mountain ranges and the positions of existing places. It may only add detail between them, never move them.
4. The user reviews the result next to the parent cut-out, with a fade slider for comparison. They can regenerate it or edit it.
5. On accept:
   - The new map is saved as a child of the parent.
   - Its coverage is the drawn area, so its position is known exactly from the start.
   - Calibration starts as **approximate**, and the user can refine it with landmark anchors.
   - Features the parent already had inside the area are carried over automatically as placements of the **same** lore entries, never copies.

## 4. Seamless navigation
- **Zoom-through transition**: when you enter a child map, the camera zooms into the child's area on the parent, then cross-fades into the child. The child image starts out positioned and scaled exactly over the parent area. Going back plays the reverse.
- **Edge context**: beyond the child map's edges, the surrounding parent map shows dimmed. Panning near an edge never ends in blank space.
- **Neighbour hand-off**: when a sibling child map touches the current map's edge, an "Continue into X" prompt appears at that edge.
- **Consistent labels**: the same lore entry has the same name and icon at every level.

## 5. Population-aware settlement maps
When detailing a town, city or village, the AI uses the place's lore: population, settlement type, terrain, era and culture. It turns these into concrete layout rules.

| Population | Layout |
| --- | --- |
| Under 500 | Hamlet: a dozen buildings and fields |
| 500 – 5,000 | Village or small town: one market and a few streets |
| 5,000 – 25,000 | Walled town: districts, a keep and 1–2 gates |
| 25,000 – 100,000 | City: several districts, harbour or river quarters, outer suburbs |
| Over 100,000 | Metropolis: dense core, ring walls, many districts |

The rules cover:
- **Building count**: derived from population and household size, so the drawn buildings plausibly house the stated number of people.
- **Map footprint**: the area the map covers grows with the building count.
- **Features**: walls, gates, markets, temples, docks and farmland, depending on type, terrain and culture.

The resulting plan is shown to the user before generation ("~1,700 buildings, 3 districts, walled, river crossing"), and the user can adjust it.

After generation, the AI can suggest districts and landmarks as draft overlays, using the existing review flow.

## 6. Safety, cost and control
- Every generation shows a draft first. Nothing is saved until the user accepts.
- Generated maps get an "AI-generated" badge in the map details, and the style and brief used are recorded.
- Out-of-credits and busy errors show plain messages, with no automatic retries.
- Generations are tied to project members only. Images are stored privately, like uploads.

## Delivery order
1. Style rulebooks (built-in styles, custom styles, inheritance from a parent's style)
2. Region detailing, including carry-over of existing features
3. Seamless transitions, edge context and neighbour hand-off
4. World map generation
5. Population-aware settlement maps
6. Draft overlay suggestions after generation

Each stage is usable and tested before the next begins.

## Technical details
- **New tables**:
  - `map_styles`: id, project_id (null for built-ins), name, rules as structured JSON, version, source_map_id for derived styles.
  - `map_generations`: id, map_id, kind (world/region/settlement), style_id, style_version, brief, settlement_plan, status, created_by.
  - Both have project-member access policies.
  - New `maps.style_id` and `maps.generated` columns.
- **Rulebook to prompt**: one shared prompt builder that turns the rules into a fixed prompt section ("MUST" and "MUST NOT"). Prompts are never written ad hoc.
- **Derived styles**: a vision call on the parent image returns rule JSON that matches the rulebook schema. The schema is strict and all fields are required.
- **Region detailing**:
  - Crop in the browser at the parent's native resolution.
  - Send the image to the server route `src/routes/api/generate-map.ts`, which calls Lovable AI image editing (default image model) and streams previews with progressive blur.
  - Draw existing overlays on the crop as a guide only, so landmark positions are respected without appearing in the output.
  - Output size follows the area's aspect ratio, within the model's allowed sizes. Positions stay correct because coordinates are normalised.
- **Feature carry-over**:
  - Map each parent feature inside the coverage into child coordinates with the inverse of the child's transform (`invertAffine` in `geometry.ts`).
  - Insert new `map_features` rows that point to the same `lore_entry_id`.
  - Tests for the coordinate mapping are added next to `geometry.test.ts`.
- **Settlement plan**: a pure function in `src/lib/ek/settlement.ts` turns population, type and terrain into building count, footprint and features. Its unit tests check the population boundaries listed above.
- **Transitions**:
  - `MapViewport` gets an entry/exit animation that starts from the child's coverage box in parent screen space.
  - The parent image is rendered dimmed underneath the child, using the child's transform.
  - Siblings whose areas touch are found from coverage polygons.
- **Generated images**: saved to the private `project-files` bucket as a `map_assets` version, so they can be regenerated or replaced without losing overlays.
