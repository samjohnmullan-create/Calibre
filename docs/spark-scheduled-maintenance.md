# Spark scheduled queue maintenance

The Vercel production scheduler invokes GET /api/spark-maintenance every ten minutes with the server-only CRON_SECRET. Configure a unique random production secret before deployment; never commit it, expose it to browser code, or share it across projects.

The worker finds bounded batches of existing Atlas, Tencent, Audio, Lore Review and Character Draft queue rows requiring maintenance. It calls the existing server-only reconciliation functions and RPCs; those retain all existing timeouts, ownership, billing, path checks and seven-day retention. No model calls are retried, and no canonical lore, imported map, or saved audio is changed. A failed attempt can become refundable without the user opening Activity. Existing per-request reconciliation remains as a faster recovery path.

The worker logs aggregate per-source attempt/error counts, not owner IDs or request payloads. If an individual Storage removal or refund is temporarily unavailable, its unchanged row remains eligible on subsequent runs. A queue read failure is isolated and surfaced as a partial failure (503); Vercel next invokes the schedule normally. Work is bounded to 80 candidate rows and eight distinct owners per source per run. At much higher volume, observe backlog and introduce a fair, indexed scheduler cursor before increasing these bounds.

This is queue maintenance, not a conversion of inline generation to durable jobs. It relies on the existing Supabase schema and Vercel Workflow workers, with no new tables, RLS grants, extensions or paid rendering requests. Rollback is to remove the cron entry and redeploy; ordinary per-request reconciliation continues.
