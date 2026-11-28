# Everkindle — Foundation Plan (Phases 1–3)

Goal of this milestone: a working app where a user signs in, creates a project and world, imports nested maps, draws overlays, and links them to persistent lore. Phases 4–7 are designed for, not built.

## Phase 1 — Foundation and design
- Lovable Cloud: email + Google sign-in, profiles table, private storage.
- Design system: Everkindle brand, serif display (e.g. Cormorant/Fraunces) + clean sans body, ember/gold on charcoal (dark), bronze on parchment (light), theme switch in settings.
- Shell: collapsible desktop sidebar (Home, Atlas, Lore, Timeline, Relationships, Write, Explore — later sections shown as clearly labelled "coming in a later phase", not fake buttons), mobile bottom tab bar, global project/world switcher, Cmd-K search / mobile search sheet.
- Onboarding: "What would you like to create?" templates; create project with just a name; suggested next steps.
- Dashboard: recent projects, recently edited lore, atlas shortcut, favourites, Quick Capture (saved as untyped "idea" lore).
- Lore: library with type filters + tag filters, entry page (name, type, summary, rich text body, custom properties, tags, cover image), autosave with status indicator, revision snapshots.
- Search across name, summary, body, tags, type (Postgres full-text).

Acceptance: sign in, create project, create/edit lore, refresh, everything preserved.

## Phase 2 — Living Atlas foundation
- Import wizard: Import → Identify → Position → Calibrate → Add Lore → Finish; "quick finish" after Identify (<1 minute path).
- File validation (type, 25MB limit), SVG sanitised server-side; image dimensions recorded; replace image keeps overlays (new map_asset version).
- Viewer: custom pan/zoom engine (pointer events, pinch, wheel zoom anchored at cursor), image + SVG overlay sharing one transform so vectors stay aligned.
- Hierarchy: child maps shown as coverage regions on parent; double-click/tap or "Enter map" prompt when zoomed into a child; zoom-out past threshold offers "Return to parent"; breadcrumbs (Asterra / Merrow / Graymarch / Halewick); remembered viewport per map; mini overview inset.
- Calibration: draw coverage rectangle/polygon on parent; landmark anchor pairs; 1 anchor = approximate translation, 2 = similarity, 3+ = affine (least squares) with residual error; status badge Uncalibrated / Approximate / Calibrated.

Acceptance: import three nested maps, navigate down and back with viewports restored.

## Phase 3 — Overlays and lore integration
- Toolbar: Select, Marker, Area, Line/Route, Label, Edit geometry, Link lore; undo/redo; vertex editing; mobile bottom sheets with large targets.
- On placement: Link existing lore / Create new lore (inherits parent location + map) / Temporary note (convertible later).
- Entity card: overview + relationships + other maps where entity appears; open full lore inline.
- Layer manager: built-in categories (Political, Settlements, Natural, Biomes, Infrastructure, Magical, Notes) + custom; visibility, opacity, lock, order, presets (Political, Geography, Trade, Historical).
- Contested territory: polygon with striped fill, multiple claimant factions, linked conflict event.
- Era filter: features carry valid_from/valid_to; simple year slider/era select hides out-of-range features.
- Basic typed relationships (rules, resides in, member of, claims, located within…) with bidirectional display, plus "@" mentions in the editor creating references.
- Search result "Locate on map" with choice of map level.

Acceptance: renaming a lore entry updates every map label and card it appears on.

## Technical details

Spatial model (core separation):
```text
lore_entries (canonical identity)
   ▲ lore_entry_id (nullable for temp notes)
map_features (geometry in normalised 0..1 image coords, layer, style, valid_from/to)
   ▼ map_id
maps (parent_map_id, realm_id, scale, coverage_polygon on parent, transform_to_parent, world_transform, calibration_status)
   ├─ map_assets (versions, storage path, width/height)
   └─ map_anchors (child_xy, parent_xy)
realms (project_id, parent_realm_id, kind: universe|plane|world|…, coordinate_system: flat_xy|lat_lon|abstract)
```
Tables: profiles, projects, project_members (role owner/editor/viewer), realms, maps, map_assets, map_anchors, overlay_layers, map_features, lore_types (built-in + custom), lore_entries (properties jsonb, body jsonb, search tsvector), entity_relationships (source, target, type, valid_from/to, unique on triple), relationship_types, events + event_participants (minimal, for siege/contested conflicts), tags/entry_tags, revisions, saved_views, activity_log. All IDs uuid; every row carries project_id.

Security: RLS everywhere via `is_project_member(project_id, role)` security-definer function; private `maps` storage bucket with paths `{project_id}/…` and signed URLs; server functions with auth middleware for upload finalisation and SVG sanitisation; rich text stored as structured JSON and rendered safely.

Rendering: no heavy map library at first — a custom React viewer using CSS transform on an image plus a single SVG overlay in the same normalised space (vector-effect non-scaling stroke, zoom-adaptive labels, marker clustering). Rendering state kept separate from persistence hooks (TanStack Query mutations with optimistic updates). Tiled pyramids (OpenSeadragon-style) deferred until very large images demand it.

Editor: TipTap with mention extension for "@" linking.

Delivery: implemented in stages (1 → 2 → 3), each verified end-to-end in the browser on desktop and phone sizes before moving on.
