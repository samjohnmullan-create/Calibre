# Calibre batch release workflow

- Production branch: calibre-import. Vercel project calibre-forge-dev; live domain calibreco.com.au.
- Accumulate changes on calibre-batch; Vercel Git deployments are disabled for that branch only. Independent GitHub regression tests still run.
- Release a coherent tested batch to calibre-import, preferably a single fast-forward push after checking the production branch has not diverged.
- Verify Vercel READY, production domain assignment to the exact commit, HTTP and runtime checks. Stop on failures; do not call a build live merely because GitHub tests pass.
- Keep forgeandink.com untouched. Do not change hosting plan or billing without the owner's request.

## Current batch
- Base includes text conversation, interview and roleplay (GitHub checks passed; production deploy blocked by daily quota).
- Add mode-specific suggested questions and explicit local transcript export/import. Transcript files are experimental, not canon; no automatic cloud storage.
- Next: test the batch, improve session UX and reviewable memory extraction; release when Vercel permits.

- Added author-reviewed conversion of individual replies into existing personal memory or knowledge records. No AI charge, automatic canon change, or database migration. Existing editor autosave handles persistence.
