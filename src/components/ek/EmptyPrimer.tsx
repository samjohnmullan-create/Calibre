import type { LucideIcon } from "lucide-react";
import { BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useFieldGuide } from "@/components/ek/FieldGuide";
import type { GuideChapterId } from "@/lib/ek/guide";
import type { SparkIcon } from "@/components/ek/SparkIcon";
import { cn } from "@/lib/utils";

/** First-visit explainer for an empty section: what it's for, three steps, and the actions to begin. */
export function EmptyPrimer({ icon: Icon, title, intro, points, chapter, children, className }: {
  icon: LucideIcon | typeof SparkIcon; title: string; intro: string; points: [string, string, string]; chapter: GuideChapterId; children?: React.ReactNode; className?: string;
}) {
  const guide = useFieldGuide();
  return (
    <section aria-label={title} className={cn("mt-8 rounded-xl border bg-card/70 p-6 md:p-8", className)}>
      <div className="flex flex-col gap-6 md:flex-row md:items-start">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-primary/15 text-primary"><Icon className="h-6 w-6" /></span>
        <div className="min-w-0 flex-1">
          <h2 className="text-2xl md:text-3xl">{title}</h2>
          <p className="mt-2 max-w-prose text-muted-foreground">{intro}</p>
          <p className="eyebrow mt-6">How it works</p>
          <ol className="mt-3 grid gap-3 md:grid-cols-3">
            {points.map((p, i) => (
              <li key={p} className="flex gap-3 rounded-lg border bg-background/40 p-3 text-sm">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full border border-primary/50 font-display text-xs text-primary">{i + 1}</span>
                <span>{p}</span>
              </li>
            ))}
          </ol>
          <div className="mt-6 flex flex-wrap gap-2">
            {children}
            <Button variant="ghost" onClick={() => guide.open(chapter)}><BookOpen />Read the guide</Button>
          </div>
        </div>
      </div>
    </section>
  );
}
