# Chronology Studio: realm comparison, phase one

The application already stores realm_id on lore entries and has an explicit realms hierarchy. This change uses those existing IDs rather than inferring a world from a name, date or summary. Unassigned entries remain visible under their own scope. Assigning a realm never changes the stored year values.

The comparison is a year-level, two-realm preview. Each side has an independent local year axis until a user supplies an explicit anchor and rate. Linked rows share a start time on a common axis, not a proportional visual scale. No anchors are persisted in this phase. Existing project calendars and eras remain intact and are not applied across multiple realms.

## Next schema phase
- Add explicit realm-to-calendar ownership (multiple calendars may exist per realm; choose a default) and calendar-aware date fields; preserve project-level legacy rows until reviewed.
- Store temporal anchors with same-project foreign keys and project-member/editor RLS, a positive rational rate, date precision, and review/canon status.
- Support Gregorian BC/AD without a civil year zero, custom labels, and separate local dates from a shared axis. Do not infer that 1989 belongs to any particular calendar or that an offset in existing summaries is canon.
- Add multi-anchor/segment validation, travel and cross-world event occurrences, master and character timelines, era bands, and cross-world date checks in Spark, Atlas, Writing Studio and MCP. Existing raw date consumers must not assume cross-realm comparability.
- Test migration against a copy, verify access policies and test in an authenticated browser before enabling production.
