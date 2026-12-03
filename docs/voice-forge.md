# Batch 002: Voice Forge
Start with reusable provider/model/voice profiles and bounded MP3 auditions. OpenRouter speech endpoint uses existing key and Spark write charge/refund path. Allowlisted Grok and Voxtral starter voices; other voice catalogs, custom voice creation, emotional controls, pronunciation application, private persistent audio storage and narration remain pending. Voice design notes are metadata only. No sample generation performed during development. Validate real provider responses, costs and authenticated UI before expanding. Release only after GitHub checks; verify production alias.

Added all 30 documented Voxtral 2 preset variants, human-readable labels, and optional literal pronunciation substitutions. Speech text is validated before coin reservation; max 300 characters after substitution. No real audio request performed. Docs: https://docs.mistral.ai/studio/audio/text-to-speech/voices and https://openrouter.ai/blog/tutorials/text-to-speech/.

Added optional spoken replies using server-loaded saved character voice profiles, explicitly charged short segments and free in-session replay. Persistent audio storage remains pending review of access policies and storage limits.


Private audio library: explicit saves to a proposed private `character-audio` bucket, account/project/character paths, authenticated blob downloads and delete action. SQL is review-only in docs/character-audio-storage.sql, not applied. Before enabling production: verify live bucket/policies, test owner/editor/viewer and cross-project denial, assess storage quota and orphan-file cleanup when characters/worlds are deleted. Existing artwork policy is not reused. No cloud storage is active until SQL is reviewed and applied.


Model comparison release: exact chat model selection with provider-reported model and elapsed time, and a separate comparison of the latest question. Live speech discovery filters 22 candidate IDs against OpenRouter's published speech catalog; new voices checked server-side before paid requests, existing presets preserved. Audio remains MP3-only, so unsupported formats fail visibly. Cloud audio controls remain hidden pending storage verification. Existing write coin action retained; per-model pricing and actual provider testing remain pending.


Narration Studio: selected manuscript text (mentions rendered as names) or pasted passage, up to 2,000 characters. Dedicated narrator preset or saved character voice, per-segment billing and playback, downloadable MP3. Common server-only synthesis path. No manuscript edits or cloud storage; full chapter jobs and multi-speaker automatic assignment remain pending.


Scene script: deterministic double-quote detection, explicit speech attribution suggestions, author-approved assignments, narrator and saved character voices, ordered per-segment audio generation. No automatic AI speaker guesses, no manuscript changes. Clips remain session-local and separate MP3s; full audiobook assembly and durable queue pending.


Scene queue: bounded sequential batches of 12 missing clips, total Spark charge shown by existing SparkButton, stop between calls, retain completed clips, resume from remaining parts. Complete scene playback uses a single audio element in script order. Browser-session only; no durable background processing or merged file export yet.


Audio Director: per-line supported Voxtral emotional variants. Server resolves delivery against the saved speaker profile; unsupported delivery is rejected before synthesis/charging. No generic acting prompts, whispers, shouting, or arbitrary pitch controls until provider support is verified. Scene edits invalidate local clips; download before editing.


Combined scene export: browser-local decoding of completed clips and ordered mono PCM WAV assembly, optional inter-clip silence, limits of 10 minutes/120 clips. No provider or cloud requests, individual MP3s retained. Device/browser compatibility needs manual testing. No music or effects mixing yet.


Local Audio Mixing Studio: assemble the scene first, then import one clip per ambience, effects and music layer, adjust gain and start offset, optionally loop, render locally with peak protection and download a mixed WAV. No upload, generation or cloud storage. Ten-minute scene and 15 MB per imported track limits; no timeline editing or AI sound generation yet.


Sound Forge foundation: reusable saved sound briefs on non-character lore entries, explicit name/summary prompt composition, bounded experimental ElevenLabs SFX v3 adapter (1–10 seconds, MP3, existing Spark write action). Requires server-only ELEVENLABS_API_KEY; no key configured or generation tested in this change. Music brief only, cloud audio disabled, manual MP3 import to mixer. Review costs and provider compatibility before broader use. References: https://elevenlabs.io/docs/api-reference/text-to-sound-effects/convert ; https://openrouter.ai/bytedance-seed/seed-audio-1-5 ; https://openrouter.ai/google/lyria-3-clip-preview.


Instrument Forge: registered a built-in musical instrument lore type (Objects), guided canonical instrument fields, and a reviewed sound audition prompt built from selected acoustic properties, excluding raw lore/secret fields. Existing Sound Forge effects adapter can audition timbre when configured. OpenRouter Lyria 3 Clip ($0.04/30s) is a candidate for full motifs, but streamed audio decoding and payload limits must be verified before enabling paid music requests.


Music Forge: fixed required instrument deep-dive packs. Added saved genre/mood/tempo and selected instrument references, reviewable prompt and experimental Lyria 3 Clip streaming MP3 adapter via OpenRouter. Output capped below server response limit. Provider MP3 and no-voice request compatibility unverified; no paid requests performed. Long tracks, audio references and cloud storage remain pending.


Shared world audio library replaces the proposed character-only bucket design. Private user-owned copies grouped by project, MP3/WAV, 32 MB/file, authenticated download and explicit delete. Uploads require current editor access; previously saved copies are treated as personal exports and remain account-owned after project membership changes. Library filter/pagination and direct mixer selection. All controls remain hidden unless WORLD_AUDIO_ENABLED=true; review-only SQL in docs/world-audio-storage.sql has not been applied. Test actual upload/read/list/delete, role isolation, storage quotas and account-level cleanup before enabling. No existing storage policies modified.
