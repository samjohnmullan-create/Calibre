# Chronology Studio: realm comparison, phase one

The application already stores realm_id on lore entries and has an explicit realms hierarchy. This change uses those existing IDs rather than inferring a world from a name, date or summary. Unassigned entries remain visible under their own scope. Assigning a realm never changes the stored year values.

The comparison is a year-level, two-realm preview. Each side has an independent local year axis until a user supplies an explicit anchor and rate. Linked rows share a start time on a common axis, not a proportional visual scale. No anchors are persisted in this phase. Existing project calendars and eras remain intact and are not applied across multiple realms.

## Next schema phase
- Add explicit realm-to-calendar ownership (multiple calendars may exist per realm; choose a default) and calendar-aware date fields; preserve project-level legacy rows until reviewed.
- Store temporal anchors with same-project foreign keys and project-member/editor RLS, a positive rational rate, date precision, and review/canon status.
- Support Gregorian BC/AD without a civil year zero, custom labels, and separate local dates from a shared axis. Do not infer that 1989 belongs to any particular calendar or that an offset in existing summaries is canon.
- Add multi-anchor/segment validation, travel and cross-world event occurrences, master and character timelines, era bands, and cross-world date checks in Spark, Atlas, Writing Studio and MCP. Existing raw date consumers must not assume cross-realm comparability.
- Test migration against a copy, verify access policies and test in an authenticated browser before enabling production.

## Persistent realm chronology
Each realm may have a default calendar. Legacy project calendars remain separate. Gregorian formatting uses astronomical integer coordinates (1 BC = 0, 2 BC = -1), and labelled inputs convert without inventing a civil year zero. Custom epoch calendars may name the before/after labels and year zero. No existing data is changed by the additive schema migration.

A saved pairwise temporal anchor is unique in canonical UUID order and reverses automatically when viewing the worlds in reverse order. Shared-event links project an existing lore record into another world using its direct saved anchor. The source record remains authoritative and unreadable/absent sources or missing anchors produce no projection. The current UI reads shared links and saves anchors; editing shared links, segmented time, multiple calendar conversion, and master timeline traversal remain follow-up work. Existing consumers of raw years must be made realm-aware separately.

## Master chronology and Spark project audit
The master view uses affine conversions across saved anchor paths with a selected reference calendar. Conflicting cycles disable cross-realm conversion for that component. Unconnected and unassigned entries are kept separate. A source entry appears once, with labelled equivalent dates and explicit shared-event indicators. The calendar tab can register a new realm. The project audit reads the same chronology metadata, compares participation dates only after conversion, and includes named calendars and anchors in continuity and deep Spark evidence. Chapter date checks use the location calendar as a candidate, not a confirmed birth/death date. No existing lore is changed. Individual generation tools and explicit cross-world travel/lifespan tracking are still separate work.
