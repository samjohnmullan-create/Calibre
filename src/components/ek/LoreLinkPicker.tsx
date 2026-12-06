import {LoreEntryIcon} from "@/components/ek/LoreEntryIcon";
import { forwardRef, useImperativeHandle, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { typeDef } from "@/lib/ek/lore-types";
import type { LinkChoice } from "@/lib/ek/lore-linking";
import { cn } from "@/lib/utils";

export type LoreLinkPickerHandle = { onKeyDown: (event: KeyboardEvent) => boolean };
export const LoreLinkPicker = forwardRef<LoreLinkPickerHandle, { items: LinkChoice[]; onChoose: (choice: LinkChoice) => void }>(function LoreLinkPicker({ items, onChoose }, ref) {
  const [selected, setSelected] = useState(0);
  const active = Math.min(selected, Math.max(0, items.length - 1));
  useImperativeHandle(ref, () => ({ onKeyDown(event) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      setSelected((active + (event.key === "ArrowDown" ? 1 : -1) + items.length) % Math.max(1, items.length));
      return true;
    }
    if (event.key === "Enter" && items[active]) { onChoose(items[active]); return true; }
    return false;
  } }));
  return <div role="menu" aria-label="Link lore" className="max-h-72 w-72 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-panel">
    {!items.length && <p className="px-3 py-2 text-sm text-muted-foreground">No matching lore</p>}
    {items.map((choice, index) => {
      const T = choice.kind === "entry" ? typeDef(choice.entry.type) : null;
      return <Button key={choice.kind === "entry" ? choice.entry.id : "create"} role="menuitem" type="button" variant="ghost" className={cn("h-auto min-h-11 w-full justify-start gap-2 whitespace-normal px-3 py-2 text-left", index === active && "bg-accent text-accent-foreground")}
        onMouseEnter={() => setSelected(index)} onMouseDown={(event) => event.preventDefault()} onClick={() => onChoose(choice)}>
        {choice.kind==="entry"?<LoreEntryIcon type={choice.entry.type} properties={choice.entry.properties} className="size-6"/>:<Plus className="size-4 shrink-0"/>}
        <span className="min-w-0 flex-1 break-words">{choice.kind === "entry" ? choice.entry.name : `Create “${choice.name}” and link`}</span>
        {T && <span className="shrink-0 text-xs text-muted-foreground">{T.label}</span>}
      </Button>;
    })}
  </div>;
});