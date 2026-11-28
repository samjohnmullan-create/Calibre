import { useState } from "react";
import { Check, Moon, Palette, Sun } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { FEATURES, THEMES, DEFAULT_PREFS, toggleFeature, type Prefs, type ThemeId } from "@/lib/ek/theme";
import { usePrefs, useSavePrefs } from "@/lib/ek/prefs";
import { cn } from "@/lib/utils";

export function ThemeGrid({ value, onPick }: { value: ThemeId; onPick: (t: ThemeId) => void }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {THEMES.map((t) => (
        <Button key={t.id} type="button" variant="outline" onClick={() => onPick(t.id)} aria-pressed={value === t.id}
          className={cn("relative block h-auto min-w-0 whitespace-normal rounded-lg bg-card p-3 text-left transition", value === t.id ? "border-primary ring-2 ring-primary" : "hover:border-primary/50")}>
          <div className="flex h-10 overflow-hidden rounded-md">
            {t.swatches.map((c) => <span key={c} className="flex-1" style={{ background: c }} />)}
          </div>
          <span className="mt-2 block font-medium leading-snug">{t.name}</span>
          <span className="mt-1 block text-[10px] uppercase text-muted-foreground">{t.feel}</span>
          <p className="text-xs text-muted-foreground">{t.audience}</p>
          <p className="mt-1 text-[11px] text-muted-foreground">{t.fonts}</p>
          {value === t.id && <Check className="absolute right-2 top-2 h-4 w-4 rounded-full bg-primary p-0.5 text-primary-foreground" />}
        </Button>
      ))}
    </div>
  );
}

export function FeatureToggles({ value, onChange, disabled = false }: { value: Prefs["features"]; onChange: (f: Prefs["features"]) => void; disabled?: boolean }) {
  return (
    <div className="grid gap-1 sm:grid-cols-2">
      {FEATURES.map((f) => (
        <label key={f.id} className="flex cursor-pointer items-center justify-between gap-3 rounded-md border bg-card px-3 py-2.5">
          <span><span className="block text-sm font-medium">{f.label}</span><span className="block text-xs text-muted-foreground">{f.hint}</span></span>
          <Switch disabled={disabled} checked={value[f.id]} onCheckedChange={(on) => onChange(toggleFeature(value, f.id, on))} aria-label={f.label} />
        </label>
      ))}
    </div>
  );
}

export function ThemePickerButton({ className, label = "Theme & features" }: { className?: string; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="ghost" aria-label={label} onClick={() => setOpen(true)} className={className}><Palette className="h-4 w-4" /><span className="hidden sm:inline">{label}</span></Button>
      <ThemePickerDialog open={open} onOpenChange={setOpen} />
    </>
  );
}

export function ThemePickerDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { data } = usePrefs();
  const save = useSavePrefs();
  const prefs: Prefs = data ?? DEFAULT_PREFS;
  const set = (p: Partial<Prefs>) => save.mutate({ ...prefs, ...p }, { onError: () => toast.error("Couldn't save your preferences") });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-2xl">Theme & features</DialogTitle>
          <DialogDescription>Changes apply instantly and follow you to every device.</DialogDescription>
        </DialogHeader>
        <div className="flex items-center justify-between">
          <p className="eyebrow">Theme</p>
          <div className="flex gap-1 rounded-md border p-0.5">
            <Button size="sm" variant={prefs.mode === "light" ? "secondary" : "ghost"} onClick={() => set({ mode: "light" })}><Sun />Light</Button>
            <Button size="sm" variant={prefs.mode === "dark" ? "secondary" : "ghost"} onClick={() => set({ mode: "dark" })}><Moon />Dark</Button>
          </div>
        </div>
        <ThemeGrid value={prefs.theme} onPick={(theme) => set({ theme })} />
        <p className="eyebrow mt-2">Features</p>
        <FeatureToggles value={prefs.features} onChange={(features) => set({ features })} />
      </DialogContent>
    </Dialog>
  );
}
