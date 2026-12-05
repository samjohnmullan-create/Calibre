# Spark cross-workspace reliability audit

## Scope and evidence

Audit of the Calibre-hosted Forge & Ink application, not just MCP. The production target is `calibre-forge-dev` / `calibreco.com.au`, branch `calibre-import`. No live paid generation, private creative record edits, provider changes or account permission changes were made.

Checked live deployment metadata, aggregate runtime error counts, configuration presence (without reading credentials), the live coin price catalogue and queue/RPC schema, aggregate historic job states, and Runpod endpoint health. All 16 paid actions in SPARK_ACTIONS have live prices. Durable review, character-draft, Tencent, audio, scene, chapter and music rollout flags are enabled. OpenRouter and Runpod credentials are configured; their presence is not proof of authentication or successful model inference. Runpod portrait, FLUX and Qwen endpoint health returned ready workers and no waiting/running jobs at inspection. Historical job records include completed artwork across multiple models, one ready music clip and settled writing jobs. Some older image jobs failed.

Production environment has no ELEVENLABS_API_KEY, so sound effect, creature-call and ambience generation cannot work with the existing sound provider. The legacy Lovable API key is also absent; banner generation must use OpenRouter.

## Repairs

- Route heraldry generation through the shared OpenRouter adapter, retaining opaque artwork for the existing uniform swallowtail crop, references, mode and billing. No dependency on the obsolete Lovable banner gateway or its old access-block record.
- Correct foreground Lyria preview subject validation; it previously referenced an unimported predicate, causing runtime failure. Match the shared music eligibility used by queued music.
- Check Atlas map editor permission and configured provider before charging seed suggestions.
- Wrap the entire multi-step coin reservation lifecycle in error handling. If a later reservation throws, attempt refunds of all earlier known reservations. Never replay an ambiguous charge automatically; report unconfirmed refunds.
- Fail closed when saved Spark mode cannot be read. Coordinate mode changes across shared Spark buttons, including direct long-writing controls, with the preference save. Retry price/mode lookup errors visibly rather than treating an RPC failure as an empty price list.
- Never resubmit a potentially paid image request automatically when an event stream is empty or interrupted. Consume a valid JSON result from the original response where applicable.
- Align narration availability indicators with speech provider configuration and explain unavailable background audio instead of silently removing the button. Preserve sound briefs, library and existing browser mixer.
- Add regression tests for actual banner/music handlers, permission and billing boundaries, shared button state, image transport and compiler linkage across AI modules and their calling UI/routes. Provider calls in regression tests are mocked.

## Workspace checklist

| Surface | Routed generation and review | Evidence / outstanding |
|---|---|---|
| Lore encyclopedia and entry editors | Structured fills, reviews, tags, cover art, reusable references | Shared OpenRouter structured and artwork paths inspected; durable queue enabled; live per-entry generation not tested |
| Character dossier, species and anatomy | Character drafts, portraits, reference sheets, family/development context, visual identity | Background flags enabled; Runpod endpoints checked; historical images completed; individual generation and saved review flows require authenticated smoke tests |
| Wardrobe, heraldry and scene tools | Figure, outfit, banner, scene and storyboard artwork | Shared figure/clothing/artwork handlers inspected; banner repaired and regression-tested with mock provider; live output/alpha/crop review required |
| Atlas (import, editor and map detail) | World/map image, map token, seed suggestions, world plans, terrain/climate | Existing OpenRouter map/token handlers inspected; permission check fixed in seed; map calibration and per-provider raster generation need live visual test |
| Writing Studio | Chapter drafts, continuations, outlines, beats, recaps, reviews, companion | Existing streaming and structured routes inspected; live writing records settled; mode and accounting safeguards improved; live long output and acceptance not verified |
| Natural Forge / Herbalist / Alchemist and language | Structured ingredient and language proposals | Existing editor permissions, schema and shared charging inspected; no live paid call performed |
| Audio Studio | Narration, voice samples, background clips, music, songs, sound effects | Music preview repaired; background flags present; actual sound provider absent; no fresh speech/music generation performed |
| Spark Activity | Queued reviews, artwork and audio results | Queue functions and status schema present; existing records show historical results; actual account's result opening and saving require authenticated browser tests |
| Settings/import and other Spark callers | Shared prices and mode, structured import, other AI modules | Linkage scan identifies missing identifiers/imports in current source; not equivalent to live browser execution |

## Acceptance before claiming full functionality

Use a disposable fictional test world and authenticated editor; repeat with viewer to ensure paid generation is denied. Confirm shared Lite/Thinking mode and quote, then run a single explicitly budgeted sample for each distinct provider/feature family. Verify provider success, result preview, review/apply, saved link, reopen, coin ledger and failure/refund behavior. Reuse existing generated assets for review and save tests wherever possible. Test mobile/desktop and background navigation. Do not spend coins or create bulk jobs to check configuration.

Sound Forge requires the owner to configure ElevenLabs through the server environment and verify a short original effect before claiming it is working. Do not paste provider keys into a chat. Existing MCP paid settings are separate from ordinary website Spark permissions; this audit does not enable additional paid MCP flags.
