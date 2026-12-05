# MCP coverage and release checklist

## Contract

MCP exposes creative workspace actions through the verified OAuth caller. It is not a service-role database console. Standard readers keep caller RLS and secret filtering. Specialist actions require a fresh administrator check and ownership of the requested world. A legitimate app capability is a candidate for a validated MCP tool; an internal storage key, provider credential, billing mutation or unrestricted SQL query is not.

As of the proposed v0.18 release, catalogue tests expect 24 ordinary-user tools, 144 administrator tools, plus six image, three audio and one writing tool when their separate paid flags are enabled (154 total). The numbers describe the advertised catalogue, not evidence that every website operation is available or that a provider is configured.

## Coverage review

| Workspace | Existing MCP coverage | Remaining parity / verification |
|---|---|---|
| Worlds and lore | List, search, create, update, exact passage edit, owner-only complete documents, dates, canon, secrecy, individual entry deletion | World deletion, collaborator invitations/roles, custom lore type and realm editing, revision restoration, remaining specialist fields |
| Relationships and timeline | Read, create and update links, calendars and timeline events | Individual relationship/event deletion, era editing, advanced relationship review/graph workflows |
| Natural and cultural lore | Ingredient profiles, harvestable parts, preparations, conditional reactions, reviewed calculation and product approval, species response previews, preparation experiments, currency denominations, language lexicon and corrections/removal | Dependency-aware harvest component removal, specimen records and other specialist editors |
| Atlas | Map creation/metadata, initial artwork, historical assets, placements, overlay layers, geometry edits, individual placement removal; hierarchy and anchor inspection, calibration previews and approved placement using saved anchors, geography file inspection, latitude/wind settings, reviewed manual elevation edits, recorded cross-map journeys | Atomic replacement of anchor rows and calibration together; map artwork version replacement, hydrology editing, land-mask and climate raster surveys, terrain generation, terrain-aware route proposals |
| Writing | Manuscripts and chapters, exact rich-text passage updates, cast, beats, mind dump, individual record removal, genre/voice settings, chapter directions and recaps, structured plot tracker, manuscript statistics, Story Bible export, reviewed context and paid Spark writing drafts | Transactional chapter reorder, dependency-aware manuscript/chapter deletion, full rich-document replacement, separate writing companion and multi-chapter evidence reviews |
| Characters and species | Complete owner reads, personality/history, memory, knowledge, attitudes, historical stages, visual DNA, bloodline rules, species/race assignment, saved voice, species group metadata, structured species/group traits, variation rules, trait scope and question visibility, anatomical markings with age ranges and locks, scientific diagram callouts | Species group removal and reference reconciliation, character conversations and offspring review, detailed inheritance and reference generation workflows |
| Wardrobe and scenes | Clothing designs, reusable garments/outfits, applying assets, scene plans, storyboard ordering/removal, approved scene draft generation | Fitted outfit/base-figure saving and review, pose/appearance guides, scene-specific approved image registration and continuity workflows |
| Audio | Music/song/sound briefs, instrument fields, ensemble/tradition, voice profiles, scoped durable jobs, private library management; reviewed multi-speaker and full chapter batches, ordered batch inspection, private PCM WAV assembly/mixing, small recording import and ZIP export, verified large audiobook browser plans | Server-side MP3 decoding and assembly, large inline binary transfers, fully persisted mixer projects and frozen worker price reservations |
| Media | Artwork previews, cover/identity assignment, approved species visuals, caption editing, unlinked gallery listing removal, scoped Spark result retrieval/save | Specialty artwork assignment and generation flows, larger assets, physical storage cleanup and complete reference-aware deletion |
| Open Worlds | Owner-only inspection, reviewed snapshot preview, explicit audience-bound publish approval, unpublish, rotate reader link | Authenticated end-to-end checks, real map-byte approval, collaborator management and availability of the existing publication migration |

This is a coverage review of the existing implemented MCP surfaces and inspected application modules, not a claim that every UI action has been exhaustively audited. Do not close the parity milestone based on tool count alone.

## Live OAuth acceptance (no secrets or destructive tests)

1. Connect to the deployed Calibre MCP server using the normal OAuth flow. Refresh the tool catalogue using the client's tools/list operation.
2. Call `get_mcp_access_report` with no project, then with an existing test world's project ID. Confirm authenticated identity, expected administrator role, and that world read, edit and ownership checks reflect the actual account.
3. Read the test world's overview, complete lore document, Atlas record, chapter, gallery and publication status using the appropriate tools. A failed read is a blocker; do not bypass it with service credentials.
4. In a disposable test world only, with the owner's permission, create and edit a harmless test entry, verify its updated value from the website, and remove it only after explicit deletion approval. Check stale updates fail. Test other users/roles only using authorized test accounts, and never reveal their private data.
5. Check generation flags and provider capability status without spending coins. Paid jobs, external publication and link rotation need separate explicit approvals. Do not perform them just to prove access.
6. For publication, review every exact excerpt and selected original map image. The review digest binds selected source content, audience and current edition revision; the publisher independently validates source bytes and the revision. Spoiler labels do not prevent transmission. Verify the publication table migration is available before claiming release capability.

Initial MCP map uploads use the same registered `v1.<ext>` path as the website. Existing older `assistant-...` map assets may require a reviewed re-upload or migration before Open Worlds accepts them. Do not rename existing calibrated maps automatically.

Atlas file edits use the website's existing private storage paths, compare the last observed file digest and map version, and verify the saved file after writing. Storage lacks an atomic conditional write across the map row and geography file; avoid simultaneous editing in the website. MCP elevation edits require explicit visual review because they do not reproduce the browser's land/water image mask. Existing anchor rows cannot be replaced by MCP until a transactional calibration workflow is available.

Writing generation uses a separate CALIBRE_MCP_PAID_WRITING flag. Review the existing packed context, mode and quote before a single approved request. Outputs are drafts, never applied automatically. A changed chapter, packed context or price invalidates the review digest. Foreground stream completion and actual OAuth access need live verification; interrupted or oversized output must not trigger automatic retries. Standard lore properties and hidden-only chapter bodies remain filtered; complete author records use owner tools.

Audio batch approval binds exact resolved spoken text, current chapter version, stable batch UUID, voices and current price estimate. Each clip is billed separately by the existing durable worker at execution; actual prices may change, and incomplete batches can retain successful clips. The separate paid audio flag and existing rollout gates must be enabled. Server mixing accepts 16-bit PCM WAV only, up to ten minutes, with the existing mixer and WAV export engine. MP3 decoding uses the existing browser workflow; reviewed mixer settings can be exported as JSON. Audiobook plans bind saved chapter order/versions and exact private recording bytes; the browser verifies them before attaching recordings. Inline MCP audio imports/previews/ZIPs are limited to 1.5 MB. The larger browser exporter retains its 40-chapter / 128 MB limit.

## Definition of done for new features

- Identify public/reader, owner/editor and administrator scopes and whether a new MCP action is required.
- Use the existing application schema, validation, ownership and RLS path; no arbitrary database mutation tools or writable internal property keys.
- Include discovery, scoped reads, appropriate validated updates, and deletion/approval semantics when supported by the website. Mark intentional exceptions (e.g. local browser-only export or privileged operational settings).
- Add catalogue, stale-write, role-revocation, cross-world and feature-specific tests. Check publication, billing and media side effects separately.
- Verify the deployed version and actual OAuth identity; distinguish code implemented, CI passed, deployment ready and authenticated feature verified.
