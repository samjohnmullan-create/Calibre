# Lore creation and editing flow

Lore uses one shared page structure for characters, geographic entries, species and other entry types. Navigation is presentation only. The canonical entry, its properties, relationships, artwork and existing save/review operations remain authoritative.

## Starting an entry

The library gives **New entry** the main action. Cards, list and tree choices stay beside the results; search, filters, tags and collection browsing remain available.

The creation dialog asks for the entry type, name and an optional first thought. Geographic parent selection and species body plan are optional disclosures. **Create & open** saves the entry once and opens its editor. Character Spark is an alternative draft path with its existing review step. Creation is protected against duplicate submission and dismissal during an active save.

## Shared pages

| Page | Contents |
| --- | --- |
| Overview | Name, type, summary, writing or biography, tags, canon status and visibility |
| Details | Type-specific facts, attributes, species and biology, specialist tools, extra fields and deep-dive facts |
| Mind & voice | Character personality, memories, knowledge, voice and conversation; shown for individual characters |
| Connections | Linked lore, relationships, family, cultural/ecological connections and Atlas measurements |
| History | Dates, life timeline, event consequences, appearances and revisions |
| Wardrobe | Clothing, outfits and the wardrobe figure; shown when the entry supports it |
| Artwork & media | Cover artwork, identity references, scene tools, tokens, heraldry, gallery and saved audio briefs |

Pages are derived from the sections the entry can display. Every available page can be opened immediately. Back/Continue moves between pages; it does not save, approve, generate or mark a record complete. All sections remain optional beyond the entry name. The existing autosave status, manual save retry and Read action remain in the editor header.

## Layout and state

- The compact entry title and save controls stay available across pages. Name and summary inputs live in Overview.
- One content column gives forms and specialist tools the full editor width. Small screens use a native page selector; larger screens use page buttons.
- Spark assistance is a collapsed disclosure containing the existing tools. It stays mounted so background reviews and activity links remain available.
- Sections stay collapsed until opened. Changing pages hides the existing section components rather than unmounting them, retaining tool drafts, selections and active work.
- `lore-workspace.ts` owns the stable section-to-page mapping. Hash links, Spark actions and cross-tool callbacks select the correct page before opening its section, including repeated links to the same hash.
- The viewer privacy class stays on the whole editor. Existing RLS, read-only behavior, canon handling, field ownership and approvals are unchanged.
- Species entries continue to use the shared editor inside their dedicated Species workspace.

## Validation boundaries

Navigation and creation tests cover page availability, invalid-page fallback, shared anchors, duplicate creation prevention, parent-world inheritance, species routing and returning from Character Spark. Existing section lifecycle tests cover deferred mounting and retained child input. Live verification uses existing records without changing their content or launching paid generation.
