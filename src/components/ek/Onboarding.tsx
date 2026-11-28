import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { BookOpen, Dices, Rocket, Globe, ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Brand } from "@/components/ek/Brand";
import { ThemeGrid, FeatureToggles } from "@/components/ek/ThemePicker";
import { INTENTS, applyPrefs, prefsForIntent, type Intent, type Prefs } from "@/lib/ek/theme";
import { useSavePrefs } from "@/lib/ek/prefs";
import { cn } from "@/lib/utils";

const ICONS: Record<Intent, typeof BookOpen> = { writer: BookOpen, gm: Dices, scifi: Rocket, world: Globe };

export function Onboarding() {
  const [draft, setDraft] = useState<Prefs | null>(null);
  const [custom, setCustom] = useState(false);
  const save = useSavePrefs();
  function pick(i: Intent) { const p = prefsForIntent(i); setDraft(p); applyPrefs(p); }
  function update(p: Prefs) { setDraft(p); applyPrefs(p); }
  return (
    <div className="min-h-screen bg-background">
      <header className="mx-auto max-w-5xl px-5 py-5"><Link to="/projects" aria-label="Forge & Ink home" className="inline-block"><Brand /></Link></header>
      <main className="mx-auto max-w-5xl px-5 pb-20 pt-4">
        <p className="eyebrow">Welcome</p>
        <h1 className="mt-1 text-4xl md:text-5xl">What brings you to Forge & Ink?</h1>
        <p className="mt-2 max-w-xl text-muted-foreground">We'll shape your workspace around it. You can change the theme and switch features on or off at any time.</p>
        <div className="mt-8 grid gap-3 sm:grid-cols-2">
          {INTENTS.map((i) => { const Icon = ICONS[i.id]; const on = draft?.intent === i.id; return (
            <Button variant="outline" key={i.id} type="button" onClick={() => pick(i.id)} aria-pressed={on}
              className={cn("flex h-auto items-start gap-4 whitespace-normal rounded-lg bg-card p-5 text-left transition", on ? "border-primary ring-2 ring-primary" : "hover:border-primary/50")}>
              <Icon className={cn("mt-1 h-6 w-6 shrink-0", on ? "text-primary" : "text-muted-foreground")} />
              <span><span className="block font-display text-2xl">{i.label}</span><span className="mt-1 block text-sm text-muted-foreground">{i.blurb}</span></span>
            </Button>); })}
        </div>
        {draft && (
          <div className="mt-8 flex flex-col items-start gap-5">
            <section className="w-full space-y-3"><h2 className="text-xl">Choose your sections</h2><p className="text-sm text-muted-foreground">Lore is always included. You can change these choices later in Settings & export without deleting any work.</p><FeatureToggles value={draft.features} onChange={(features) => update({ ...draft, features })} /></section>
            <Button variant="link" className="px-0" onClick={() => setCustom((c) => !c)}>{custom ? "Hide customisation" : "Customise theme & features"}</Button>
            {custom && (<>
              <ThemeGrid value={draft.theme} onPick={(theme) => update({ ...draft, theme })} />
            </>)}
            <Button size="lg" disabled={save.isPending} onClick={() => save.mutate(draft, { onError: () => toast.error("Couldn't save your choice") })}>
              Start creating<ArrowRight />
            </Button>
          </div>
        )}
      </main>
    </div>
  );
}
