# Writing Studio 2.0: one-window studio, Director Mode and fair length-based pricing

## Goal
Make the Writing Studio a single, calm workspace for every kind of writer: people who write every word, people who want help, and people who want to direct the story while Spark writes the prose. Spark draws on the world's lore, outlines, earlier chapters and the writer's notes. The writer is never forced into a structure, and Spark never overwrites their text.

## What the writer will see

### 1. One window, every section collapsible
```text
┌──────────┬──────────────────────────────┬────────────┐
│ Chapters │ Chapter header (collapsible) │ Side dock  │
│ (fold to │  title · status · words      │ tabs:      │
│  a thin  │  cast stars · setting · year │  Lore      │
│  strip)  │  outline / beats             │  Ideas     │
│          ├──────────────────────────────┤  Spark     │
│          │ Prose canvas                 │ (fold to   │
│          │                              │  edge)     │
│          ├──────────────────────────────┤            │
│          │ Director bar (optional)      │            │
└──────────┴──────────────────────────────┴────────────┘
```
- The chapter list, chapter header, outline, side dock and Director bar can each be folded away, and the studio remembers this per writer.
- A Focus button folds everything except the prose.
- On phones, the panels become slide-up sheets, so the prose always gets the full width.

### 2. Character stars for each chapter
- One POV star (the existing point-of-view field) plus any number of featured characters.
- Stars show as small tokens in the chapter list, so you can see who appears where across the book.
- Starred characters appear in the Lore tab automatically, and Spark uses them as the cast of the scene.

### 3. Chapter outline and beats
- Each chapter gets an ordered list of beats. A beat is a short line with an optional note, and beats can be reordered.
- The existing chapter summary is kept and shown as the chapter premise. Nothing is lost.
- Spark can suggest a whole-book outline from a premise, or expand a chapter premise into beats. Suggestions appear as drafts you accept, edit or discard.

### 4. Idea Dump
- Quick-capture notes, either for this chapter or for the whole book (unassigned).
- A note can be moved to another chapter, ticked off as used, or sent to Spark ("turn into beats" or "draft as prose").

### 5. Director Mode (Spark writes, you steer)
- An optional bar under the canvas: "What happens next?" plus a length (Short scene about 800 words, Scene about 1,500, Chapter about 2,500, Epic chapter about 4,000) and a style slider from Faithful to Free.
- Free gives Spark the most creative licence: new minor characters, invented details and bold choices, while it stays consistent with the canon it was given. New names Spark invents are listed afterwards as possible new lore entries. They are never added without your review.
- Long chapters are written scene by scene (the beats, or splits Spark picks) so they don't repeat themselves. Text streams in live, and you can stop at any time.
- The result appears in a review panel with Insert at cursor, Append to chapter, Replace selection, Copy or Discard. Nothing is written into the chapter without your say.
- Continue writing: pick up from the last paragraph in the same voice.

### 6. Inline helpers on selected text
Rewrite, Show don't tell, Deepen the senses and Dialogue pass, each with the same review-before-insert flow. The current Atmosphere, Voice and Continuity helpers stay, moved into the Spark tab.

### 7. What Spark reads (context you control)
Spark reads the POV and featured characters, the setting and its climate and biome, events active in that chapter's year, @mentions, the beats, Idea Dump notes for the chapter, and a rolling recap of earlier chapters. A context checklist in the Spark tab lets you untick anything. Secret lore still follows the existing visibility rules.

## Pricing: an estimate up front, the real price after
- Before writing, the button shows an estimate based on the length and mode you chose, for example "≈ 9–14 coins".
- Spark holds the top of the estimate. When it finishes, it charges for the words it actually wrote and refunds the rest straight away. If you stop early, you pay only for what was written. If it fails, you get a full refund.
- The final price is shown on the result ("Used 11 coins, 3 refunded").
- Prices are worked out with the existing break-even rule (worst-case coin value, top-up credit rate, 30% margin, hosting share), so long chapters never lose money. Your unlimited account stays exempt.
- Short helpers (rewrite, beats, ideas) keep simple flat prices.

## Which AI model suits each part
| Task | Lite | Thinking |
|---|---|---|
| Ideas into beats, chapter beats | quick, cheap model (as for tags) | current writing model |
| Whole-book outline | current writing model | strongest reasoning model |
| Prose drafting, Continue, Director | current Lite writing model | best long-form prose model |
| Inline rewrite and sensory passes | current Lite writing model | current Thinking writing model |
| Continuity check, recap | current Lite writing model | strongest reasoning model |
The existing Lite/Thinking switch next to each Spark button controls this. The exact model per task is confirmed against the AI Gateway list during the build.

## Build order
1. Layout: the collapsible one-window studio, Focus mode, phone sheets, remembered panel state.
2. Data: character stars, beats and Idea Dump notes.
3. Outline and beats UI, then Idea Dump UI.
4. Metered pricing: hold, settle and refund, plus the estimate display.
5. Spark writing: beats, outline, Director drafting with streaming and stop, Continue, inline helpers, review panel, context checklist.
6. Update the What's New page and the roadmap.

## Technical details
- Schema (additive only):
  - `chapter_cast` (chapter_id, lore_entry_id, role 'featured', sort_order) with project-member RLS through the chapter's project. The POV stays `chapters.pov_character_id`.
  - `chapter_beats` (chapter_id, project_id, sort_order, text, note, done).
  - `story_ideas` (project_id, manuscript_id, chapter_id nullable, text, used, sort_order).
  - `chapters.recap text`: a cached short summary of the chapter, refreshed on demand, that feeds context for later chapters.
  - Each table gets grants, RLS via `is_project_member`/`can_edit_project`, and `updated_at`.
- Metering: new RPCs `hold_coins(action, max)` returning a hold ID, and `settle_coins(hold_id, actual)` that refunds the difference. Both use the existing `spend_coins` ledger and the unlimited-account bypass. A stale-hold sweep runs on the next call, not on a timer. Estimate and settle maths go in `src/lib/ek/writing-pricing.ts`, with tests for the break-even floor, early stop, failure refund and maximum cap.
- Streaming: a bearer-verified server route `src/routes/api/write-stream.ts` (streams can't cross createServerFn, as with generate-map). It uses the RLS client and settles on finish or abort.
- Context builder: `src/lib/ek/ai/story-context.server.ts`. It reuses the existing lore queries, filters secret lore, caps tokens and treats all lore as data, not instructions.
- `writing.functions.ts` keeps its current modes and drops the "never write the chapter" rule only for the new explicit Director/draft actions.
- Model routing goes through `modelFor` in `spark-modes.ts`, with new tasks `outline`, `beats` and `draft`.
- The panel layout stays presentation-only in the existing write route. Saving stays in the current chapter save path.
- Update AGENTS.md with the new rules for metering and Director drafts.

## Optional ideas
- POV and pacing heatmap across the book.
- Export to Word, Markdown or EPUB.
- Chapter length presets saved per manuscript.
