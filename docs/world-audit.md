# World Audit — initial release

World Audit is a project workspace and Spark Activity destination. It is editor/owner-only; all data reads are project-scoped using the authenticated caller's existing policies. No database migration or access policy change is required.

## Quick check
Reads all pages of lore, relationships, Atlas maps/features, manuscripts/chapters, realms, eras and gallery records. Reports structural inconsistencies, candidate review issues and development opportunities separately. Reuses existing Atlas and alchemy logic. A failed source read fails the scan instead of claiming an empty successful result.

## Spark review
A free plan assigns saved source text to bounded primary excerpts, with linked contextual excerpts and identity metadata. Deep and continuity modes support a device-local changes-only baseline. A deleted source invalidates the incremental selection. A hash of the prepared source corpus is checked before each paid batch. Existing Spark write metering/model routing is used per batch. A batch only accepts quotations verified against its actual provided units; contradictions need two distinct sources and become advisory review candidates, not certified facts. Private lore/linked records are excluded by default, with explicit inclusion available. Ordinary prose may itself contain confidential statements.

The project shell retains the active run when the user changes studios within the same open project. It is not a durable server-side audit queue: reloads, closing the browser, leaving the project or losing the account session can interrupt processing. No paid retry is started automatically. Full report text is session-only; account/project-scoped local history, hashed decisions and baseline fingerprints remain on the device. No automatic edits, AI image/audio analysis, or exhaustive all-pairs semantic guarantee. Large projects have bounded context per batch, with visible primary/excerpt coverage. Durable cross-device reports, workflow-backed execution and reviewed patch application are follow-on work requiring explicit queue/storage design and tests.
