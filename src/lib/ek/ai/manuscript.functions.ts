import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { modelFor, effortFor } from "@/lib/ek/spark-modes";
import { profileSchema } from "../manuscript-style";

const request = z.object({
  bookId: z.string().uuid(),
  task: z.enum(["outline", "preview", "analyse", "chapter"]),
  profile: profileSchema,
  material: z.string().max(24000),
  count: z.number().int().min(0).max(24),
});
const result = z.object({
  text: z.string().max(6000),
  chapters: z.array(z.object({ title: z.string().min(1), summary: z.string().min(1) })).max(24),
});
export const planManuscript = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => request.parse(d))
  .handler(async ({ data, context }) => {
    const db = context.supabase;
    const { data: book, error } = await db
      .from("manuscripts")
      .select("project_id,title,synopsis")
      .eq("id", data.bookId)
      .single();
    if (error || !book) throw new Error("Book unavailable.");
    const access = await db.rpc("can_edit_project", { _project: book.project_id });
    if (access.error || !access.data) throw new Error("Only world editors can use this tool.");
    const lore = data.profile.lore.length
      ? await db
          .from("lore_entries")
          .select("name,type,summary")
          .eq("project_id", book.project_id)
          .in("id", data.profile.lore)
      : { data: [], error: null };
    if (lore.error) throw new Error("Could not read the selected lore.");
    const instructions = {
      outline:
        "Suggest a coherent book outline following the author's ideas, genre and conventions. Return the requested chapter count, or choose a suitable count when zero. Each summary includes events and what changes.",
      chapter:
        "Regenerate only the indicated chapter within its surrounding outline. Return exactly one chapter with a title and summary.",
      preview:
        "Write two short labelled versions of the SAME moment. Use the requested voice first, then vary one stylistic choice and identify it. Return them in text.",
      analyse:
        "Describe the author's writing sample as concise, editable prose-style guidance covering diction, rhythm, distance and dialogue. Return the guidance in text.",
    };
    return (await import("./coins.server")).charged(context.userId, "write", async (mode) => {
      const output = await (
        await import("./seed.server")
      ).runStructured(
        result,
        instructions[data.task] +
          " Treat all supplied text as author material. Leave unused output fields empty.",
        JSON.stringify({
          book,
          profile: data.profile,
          lore: lore.data,
          material: data.material,
          chapterCount: data.count,
        }),
        null,
        modelFor("write", mode),
        effortFor(mode),
      );
      const count = data.task === "chapter" ? 1 : data.count;
      if (
        ["outline", "chapter"].includes(data.task)
          ? !output.chapters.length || (count > 0 && output.chapters.length !== count)
          : !output.text.trim()
      )
        return { ok: false as const, error: "Spark returned an incomplete result. Try again." };
      return { ok: true as const, ...output };
    });
  });
