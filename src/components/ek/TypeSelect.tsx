import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BUILTIN_TYPES, LORE_CATEGORIES } from "@/lib/ek/lore-types";

export function TypeSelect({ value, onChange, custom = [], className, only }: { value: string; onChange: (v: string) => void; custom?: { key: string; label: string }[]; className?: string; only?: (k: string) => boolean }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label="Entry type" className={className}><SelectValue /></SelectTrigger>
      <SelectContent>
        {LORE_CATEGORIES.map((c) => {
          const items = BUILTIN_TYPES.filter((t) => t.category === c && (!only || only(t.key)));
          if (!items.length) return null;
          return <SelectGroup key={c}><SelectLabel>{c}</SelectLabel>{items.map((t) => <SelectItem key={t.key} value={t.key}>{t.label}</SelectItem>)}</SelectGroup>;
        })}
        {custom.length > 0 && <SelectGroup><SelectLabel>Custom</SelectLabel>{custom.map((t) => <SelectItem key={t.key} value={t.key}>{t.label}</SelectItem>)}</SelectGroup>}
      </SelectContent>
    </Select>
  );
}
