# Spark reliability: Vercel migration, batch 1

## Verified baseline
- Lore review and character drafts store private results and coin ledger IDs in local SQLite; Tencent stores image bytes in another SQLite database. These files are not shared across Vercel function instances and cannot be assumed writable or durable.
- Review and Tencent runners use setImmediate without a guaranteed invocation lifecycle.
- Runpod already persists provider state in spark_image_jobs and files in spark-job-results. Keep its current callback and RLS checks.
- Production stays on the current release. This batch changes the review store boundary to support async I/O, includes a proposed Postgres adapter and schema, and does not select or provision it yet.

## Next release gates
1. Validate the SQL contract in an isolated database: concurrent starts, user/world/kind separation, retry fencing, result preservation, charge reconciliation and grants. No schema modification in the Lovable-managed migration directory; use the authorised schema path.
2. Close the reserve-before-record gap: ledger creation and recording must be atomic or reconciled by a stable attempt reference. Never automatically retry a paid provider call with an ambiguous outcome.
3. Evaluate Vercel durable Workflows/Queues with the current Nitro/Lovable wrapper and pinned dependencies. Persist an immutable, private job payload or reference; do not put API keys or user access tokens in queue payloads. Recheck access at execution and before returning drafts. For a bounded waitUntil fallback verify the actual Nitro adapter and function timeout; it is not durable execution.
4. Connect the Postgres adapter only after storage and worker tests pass. No SQLite or tmp fallback for shared production queues.
5. Adapt Tencent: keep images in private object storage, scope metadata to account/world/entry, retain current explicit review and image size limits. Preserve Runpod's path and avoid double charges.
6. Verify browser close/reopen, redeploy during a running job, duplicate request, timeout, provider error, retry, old results, and revoked access on protected preview. Never write approved canon automatically.
7. Preserve cPanel as rollback until tested; old local SQLite records require a controlled export or expiry rather than pretending they migrated.

No production schema, environment variables or live site changed by this PR.

## Batch 2: atomic reservations and real PostgreSQL checks
- The reserve operation locks the exact attempt, applies existing write-mode rate and pricing rules, spends coins, and saves the ledger in the same transaction. A replay returns stale rather than starting another provider request. Unlimited-account sentinel IDs are retained.
- Added the service-role Supabase RPC transport and worker tests for successful reservation, stale attempts and ambiguous response recovery. Existing storage selection remains unchanged pending schema rollout and worker execution changes.
- CI runs the proposal against disposable PostgreSQL 17 and fake billing functions, checks RLS and grants, scope, deduplication, charges, retries and refunds. No live database or secret is used.
- Remaining gate: durable workflow execution. Prefer a supported Vercel Workflow SDK integration compatible with pinned TanStack Start/Nitro dependencies. Bounded waitUntil alone cannot resume after a crash. Verify preview, interrupted requests, and dependency lock before activation.

## Batch 3: durable lore review worker (off by default)
- Installed Workflow SDK 5.8.2 with the exact generated Bun lockfile. Prepend its Vite transforms to the existing framework configuration. Preserve the cPanel preset.
- Prepare lore prompts using the signed-in user's RLS-scoped client, then store the private prepared input in the proposed PostgreSQL queue. Dispatch only account/world/job IDs and an attempt timestamp to the durable workflow.
- Recheck membership and entry existence before generating and before storing a draft. The queue strips private payloads from list/start/retry responses and clears them on completion or expiry.
- Reuse atomic reservations and refund reconciliation; disable automatic retries of an ambiguous paid model call.
- `CALIBRE_DURABLE_LORE_REVIEWS=1` is required to select the new lore store and dispatcher. Do not enable until the SQL proposal is reviewed and installed in the intended environment and a protected preview has exercised a real workflow. Existing queues are unchanged otherwise.
- Character draft and Tencent image queues are not yet migrated. This change is the first consumer, not an all-queue cutover.

## Batch 4: durable character drafts (off by default)
- Preserve the existing two-pass character generation prompts, image references, field validation, targeted retries and authored revision checks. Capture the prepared request with the signed-in RLS client, not a persisted access token.
- New character and existing character drafts use the shared PostgreSQL job contract. The retry transaction installs a fresh private payload and attempt number while retaining the prior result. The workflow receives only identifiers; the database rechecks world editor membership and the character revision before provider use and result storage.
- Character inputs may include three existing bounded JPEG references; the private character payload limit is 6 MB. Terminal jobs clear private input. Existing HTTP request-size limits still apply.
- Enable with `CALIBRE_DURABLE_CHARACTER_DRAFTS=1` only after SQL rollout and preview workflow verification. Do not activate either feature flag until the reviewed schema is installed. Tencent remains on the old path.

## Batch 5: durable Tencent queue (off by default)
- New service-role-only Tencent queue tracks exact job attempts, atomic cover charges, current editor/admin permissions, results and refunds. It retains the existing three-active and twelve-result limits.
- Provision a separate private Supabase Storage bucket named `calibre-spark-tencent`, with 20 MiB file limit and allowed MIME types application/json, image/png, image/jpeg, image/webp. Do not widen the existing Runpod PNG bucket or add public/client access policies. Validate storage settings before activation.
- Stage the exact already-authorised references, prompt and options in the private bucket. Workflow arguments contain only IDs and attempt time, not image bytes, tokens or credentials. The worker reuses the existing OpenRouter request path, including 4K resolution and reference controls.
- Completed images are returned through short-lived signed URLs, bypassing Vercel's response-size limit. The reference-sheet UI does not send a user's bearer token to storage URLs.
- Cleanup uses only queue-owned paths and a grace period for interrupted uploads; list/start/worker operations reconcile existing failed charges. Global cleanup for inactive accounts and authenticated preview tests remain release gates.
- `CALIBRE_DURABLE_TENCENT=1` is required to select this path. Keep all durable flags disabled until the reviewed SQL, private bucket, full regression checks and actual preview workflow runs pass. No change to existing Runpod jobs or live database.

## Release validation
- Batch 5 isolated PostgreSQL contract, Tencent worker tests, compilation and preview build succeeded. Full suite caught four legacy artwork mocks using the old store entry point; update the mock and add a durable reference-sheet request regression before cutover.
- Production keys are scoped only to production. Do not retrieve or print them or broaden access to all previews. Validate the Workflow runtime with synthetic inputs first, then use a protected production candidate or branch-scoped credentials for the real generation checks.
