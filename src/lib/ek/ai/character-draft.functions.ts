import { createServerFn } from "@tanstack/react-start";
import type { JSONContent } from "@tiptap/react";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  characterDraftModes, characterRetryTargets, characterDraftTargets, characterStoryText,
  CHARACTER_DRAFT_BRIEF_LIMIT, CHARACTER_DRAFT_IMAGE_LIMIT, type CharacterDraftSubject,
} from "@/lib/ek/character-draft";
import type { CharacterDraftDetails } from "@/lib/ek/character-draft-queue";
import { loreProperties, selectedSpeciesId, setSpeciesLink } from "@/lib/ek/visual-lore";
import { z } from "zod";

const inputSchema = z.object({
  projectId: z.string().uuid(),
  mode: z.enum(characterDraftModes),
  entryId: z.string().uuid().optional(),
  speciesId: z.string().uuid().optional(),
  name: z.string().trim().max(150).default(""),
  brief: z.string().trim().max(CHARACTER_DRAFT_BRIEF_LIMIT).default(""),
  retry: z.object({ id: z.string().uuid(), expectedAt: z.number().int().nonnegative(),
    fieldIds: z.array(z.string().min(1).max(260)).min(1).max(160)
      .refine((ids) => new Set(ids).size === ids.length) }).optional(),
  images: z.array(z.string().max(1_500_000).regex(/^data:image\/jpeg;base64,[a-z0-9+/]+=*$/i)).max(CHARACTER_DRAFT_IMAGE_LIMIT).default([]),
}).refine(({ entryId, mode, brief, retry }) => !!retry || (mode === "create" ? !entryId : !!entryId && (mode !== "revise" || !!brief)));

export const draftCharacter = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => inputSchema.parse(input))
  .handler(async ({ data: input, context }) => {
    const { supabase, userId } = context;
    const allowed = await supabase.rpc("can_edit_project", { _project: input.projectId });
    if (allowed.error || !allowed.data) return { ok: false as const, error: "Only world owners and editors can draft characters." };

    const { characterDraftJobs, readCharacterDraftJobs } = await import("./character-draft-jobs.server");
    const retry = input.retry;
    const previous = retry ? (await readCharacterDraftJobs(userId, input.projectId)).find((job) => job.id === retry.id) : undefined;
    if (retry && (!previous?.review || previous.status !== "ready" || previous.startedAt !== retry.expectedAt)) {
      return { ok: false as const, error: "This draft changed. Refresh and try again." };
    }
    const previousResult = previous?.review;
    const details = previous ? JSON.parse(previous.snapshot) as CharacterDraftDetails : undefined;
    const data = details ? { ...input, ...details, entryId: previous?.entryId || undefined, speciesId: details.speciesId, images: [] } : input;

    const [world, saved] = await Promise.all([
      supabase.from("projects").select("name,description,template").eq("id", data.projectId).maybeSingle(),
      data.entryId
        ? supabase.from("lore_entries").select("name,type,summary,properties,body,body_text,updated_at").eq("project_id", data.projectId).eq("id", data.entryId).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);
    if (world.error || !world.data) return { ok: false as const, error: "Could not read this world." };
    if (saved.error || (data.entryId && (!saved.data || !["character", "ruler"].includes(saved.data.type)))) {
      return { ok: false as const, error: "This character could not be opened." };
    }

    const row = saved.data;
    if (previousResult && previousResult.updatedAt !== (row?.updated_at ?? null)) {
      return { ok: false as const, error: "The character has changed since this draft. Start a fresh draft from the character page." };
    }
    const subject: CharacterDraftSubject = {
      name: row?.name ?? data.name,
      type: row?.type ?? "character",
      summary: row?.summary ?? null,
      properties: loreProperties(row?.properties),
      body: (row?.body as JSONContent | null | undefined) ?? null,
    };
    const speciesId = data.mode === "create" ? data.speciesId : selectedSpeciesId(subject.properties);
    const [species, template, worldLore, events] = await Promise.all([
      speciesId
        ? supabase.from("lore_entries").select("id,name,type,summary,properties").eq("project_id", data.projectId).eq("id", speciesId).eq("type", "species").maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      supabase.from("lore_types").select("fields").eq("project_id", data.projectId).eq("key", subject.type).maybeSingle(),
      supabase.from("lore_entries").select("id,name,type,summary").eq("project_id", data.projectId)
        .eq("is_secret", false).in("type", ["species", "settlement", "region", "kingdom", "civilisation", "faction"])
        .order("name").limit(100),
      supabase.from("lore_entries").select("id,name,summary,start_year,end_year").eq("project_id", data.projectId)
        .eq("is_secret", false).eq("type", "event").order("name").limit(60),
    ]);
    if (species.error || (speciesId && !species.data) || template.error || worldLore.error) {
      return { ok: false as const, error: "Could not load the available lore and character fields. Check the selected species and try again." };
    }
    if (data.mode === "create" && species.data) subject.properties = setSpeciesLink(subject.properties, species.data);
    // Older text-only entries still supply context, even before the rich editor has saved them.
    const contextStory = subject.body ? characterStoryText(subject.body) : row?.body_text ?? "";
    const targets = characterDraftTargets(subject, data.mode, species.data, template.data?.fields ?? [])
      .filter((target) => subject.body || !contextStory.trim() || target.id !== "story");


    const retryTargets = retry && previousResult ? characterRetryTargets(targets, previousResult.suggestions, retry.fieldIds) : [];
    if (retry && (!retryTargets.length || data.mode === "revise")) {
      return { ok: false as const, error: "Choose attributes that are still blank in this draft." };
    }

    if (data.images.length) {
      const { imageSize } = await import("image-size");
      for (const uri of data.images) {
        try {
          const { type, width, height } = imageSize(Buffer.from(uri.slice(uri.indexOf(",") + 1), "base64"));
          if (type !== "jpg" || !width || !height || width > 1024 || height > 1024) throw new Error();
        } catch {
          return { ok: false as const, error: "An image reference could not be read. Remove it and choose the image again." };
        }
      }
    }

    const corpus = (data.brief + " " + subject.name + " " + (subject.summary ?? "") + " " + contextStory).toLowerCase();
    const related = (worldLore.data ?? []).sort((a, b) =>
      Number(corpus.includes(b.name.toLowerCase())) - Number(corpus.includes(a.name.toLowerCase()))
    ).slice(0, 32).map(({ name, type, summary }) => ({ name, type, summary: summary?.slice(0, 240) }));
    const { startChargedReviewJob } = await import("./lore-review-runner.server");
    const worldEvents = (events.data ?? []).slice(0, 30).map((event) => ({ ...event, summary: event.summary?.slice(0, 240) }));
    const settings: CharacterDraftDetails = { mode: data.mode, name: data.name, speciesId: data.mode === "create" ? speciesId : undefined };
    const prepared = {
      version: 1 as const, data: { mode: data.mode, brief: data.brief, images: data.images },
      world: world.data, subject, contextStory, targets, retryTargets, previousResult,
      updatedAt: row?.updated_at ?? null, related, worldEvents,
    };
    const jobInput = {
      projectId: data.projectId, entryId: data.entryId ?? "",
      name: subject.name || "New character", snapshot: JSON.stringify(settings),
    };
    const { executePreparedCharacterDraft } = await import("./character-draft-prepared.server");
    const job = process.env.CALIBRE_DURABLE_CHARACTER_DRAFTS === "1"
      ? await (await import("./durable-character-draft.server")).startDurableCharacterDraft(userId, jobInput, prepared, retry)
      : await startChargedReviewJob(characterDraftJobs(), userId, jobInput, mode => executePreparedCharacterDraft(prepared, mode), retry);
    return job.ok ? { ok: true as const, id: job.job.id } : job;
  });
