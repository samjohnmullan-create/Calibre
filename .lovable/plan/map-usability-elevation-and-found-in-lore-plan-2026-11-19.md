# Map usability, elevation and "Found in" lore plan

## Decisions
- Child maps get their elevation from the parent map's terrain. This is instant and costs no coins. An optional "Detail terrain with Spark" button stays available.
- Tools are grouped by what you're doing. Each main tool opens its own smaller tools.
- Any marker placed on the map (town, fauna, flora, landmark and so on) creates or links a lore entry, and that entry's "Found in" updates automatically.

## 1. Tool groups with their own smaller tools
A labelled dock replaces the icon-only strip. Pick a task and only its tools appear:

```text
Select    -> pick, move, multi-select, lock
Place     -> Settlement | Landmark | Fauna | Flora | Character | Item | Label
Territory -> Draw area | Reuse region border | Slice | Contested claimants
Route     -> Draw road | Path | River | Sea lane | Spark trace route
Terrain   -> Trace landmass | Elevation view | Biome view | Detail terrain (Spark)
Detail    -> Select region -> Create child map
```
- The group you pick switches to the right layer automatically, using the existing layer types.
- The existing tool filter decides which tools show inside each group.
- On mobile the dock becomes a bottom bar, and the smaller tools open in a sheet.

## 2. Placing a marker adds to lore
- Choosing Place -> Fauna (or any marker type) opens a short card: "Link existing" (search lore of that type) or "Create new" (name only, the rest can be filled in later).
- New entries are saved as real lore entries of the right type. The map pin points at that lore entry and never copies it.
- Map-only text labels stay as plain notes and don't create lore.

## 3. Automatic "Found in"
- When a marker or area is placed or moved, the map finds the smallest named area around it, then the larger ones, up to the map's own continent or world.
- It saves a "located within" link to the nearest enclosing place, replacing any link it made earlier. Links you made by hand are never touched.
- The lore page "Found in" shows the full chain (for example: Whispering Woods, Aethelgard, Northreach).
- A message confirms where it was placed: "Placed in Whispering Woods - lore updated", with an Undo button.
- On a child map, the chain carries on into the parent map's areas.
- Fauna and flora can be found in several areas, so the map adds another place each time instead of replacing the old one.

## 4. Elevation for every generated map
- New world maps: terrain is saved straight away for the final accepted image, not for an earlier draft.
- Child maps: terrain is copied from the parent map's terrain for the region you chose and saved with the new map.
- Imported maps with no terrain: the Terrain group asks "Generate elevation" once.
- The Physical view shows saved terrain straight away, with no manual "Read terrain" step.

## 5. Cleaner layout
- One top bar: breadcrumbs (parent and child maps), View/Edit, the year slider and settings.
- Clicking a feature opens a small card (name, lore type, Found in, Open lore, Edit) instead of a full-height panel.
- The minimap and legend fold away so they don't cover the map.

## Technical details
- Containment: point-in-polygon on the map's area features, using their live region geometry (territories.ts). Sorted by area, smallest first. Lifted to the parent map using the inverse of the coverage transform.
- Relationship: `entity_relationships` with rel_type `located_within`. Rows made automatically are marked in `notes`/a flag so they can be replaced safely. No change to the database structure unless a flag column is needed, and only as an added column.
- Elevation for child maps: new helper `resampleElevation(parentAnchors, transform, coverage)` in geometry/elevation code, plus tests. It saves `{projectId}/elevation/{mapId}.json` tied to the child map's image path.
- World generation saves elevation after the image is uploaded, using the final `image_path`.
- Tests: containment ordering, auto link replaced while manual links are kept, interpolating elevation inside and outside the region's edge, and which tools show for each group.

## Optional extras (tell me which ones to include)
1. **Measure tool**: tap two points to see the distance and travel time on foot, horse or ship, using your world's scale.
2. **Fauna and flora markers**: place a marker wherever a creature or plant is found. Each marker adds that region to its lore, so it can be found in several regions at once. No range drawing is needed.
3. **Quick filter**: show only one lore type, such as all fauna or all settlements.
4. **Pin clustering**: when zoomed out, nearby pins group together so the map stays readable.
5. **Journey planner**: pick a start and an end town and it follows your roads to give the route and the days it takes.
6. **Map notes for collaborators**: comment pins only editors can see, for planning sessions.
7. **Snapshot export**: save the current map view, including the layers you have turned on, as an image.

## 6. Generated maps place your lore
- When Spark generates a map, it reads your existing places (settlements, landmarks, regions, roads) and suggests a pin position for each one.
- The suggested pins appear as drafts in a review list where you can Accept all, move them, or skip them. Once accepted, they become normal pins linked to the existing lore, never copies.
- Lore that already has a pin on this map is skipped.

## 7. Roads that are easy to find, and linking roads from a settlement
- The Route tool sits in the main dock, labelled "Roads & Routes", so it is always visible in Edit mode.
- Selecting a settlement shows a "Connect road" action in its card. Pick another settlement (on the map or from a list) and choose either "Draw it myself" or "Straight / Spark trace".
- The new road becomes its own road lore entry, connecting both towns with its distance worked out from the world's scale. Both town pages list it under "Roads".
- A road end dropped near a settlement snaps to it and links it automatically.
