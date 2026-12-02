import { Button } from "@/components/ui/button";
import { memoryAvailability, suggestSceneMemories, type CharacterMemory, type MemoryEvent } from "@/lib/ek/character-memories";

export function SceneMemoryPicker({ memories, when, events, projectId, scene, selected, onChange }: {
  memories: CharacterMemory[];
  when: Parameters<typeof memoryAvailability>[1];
  events: MemoryEvent[];
  projectId: string;
  scene: Parameters<typeof suggestSceneMemories>[4];
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  const suggestions = suggestSceneMemories(memories, when, events, projectId, scene, selected);
  return <details className="space-y-2 rounded border p-2">
    <summary className="cursor-pointer text-xs font-medium">
      Past events &amp; memories · {selected.length} selected{suggestions.length > 0 && ` · ${suggestions.length} suggested`}
    </summary>
    {suggestions.length > 0 && <section aria-label="Suggested memories for this scene" className="space-y-2 rounded border p-2">
      <h4 className="text-xs font-medium">Suggested for this scene</h4>
      {suggestions.map(({ memory, reason }) => <div key={memory.id} className="flex flex-wrap items-start justify-between gap-2 text-xs">
        <div className="min-w-0 flex-1 basis-36">
          <p className="font-medium">{memory.title}</p>
          <p className="mt-0.5 text-muted-foreground">{reason}</p>
          {memory.effect && <p className="mt-0.5 text-muted-foreground">Lasting effect · {memory.effect}</p>}
        </div>
        <Button type="button" size="sm" variant="outline" aria-label={"Use " + memory.title} disabled={selected.length >= 10}
          onClick={() => onChange([...selected, memory.id])}>Use memory</Button>
      </div>)}
    </section>}
    {memories.length ? memories.map((memory) => {
      const available = memoryAvailability(memory, when, events, projectId);
      const checked = selected.includes(memory.id);
      return <label key={memory.id} className="flex gap-2 text-xs">
        <input type="checkbox" checked={checked} disabled={!checked && (!available.ok || selected.length >= 10)}
          onChange={(event) => onChange(event.target.checked ? [...selected, memory.id] : selected.filter((id) => id !== memory.id))} />
        <span>{memory.title}{available.ok ? "" : " · " + available.reason}</span>
      </label>;
    }) : <p className="text-xs text-muted-foreground">Add memories in the character dossier first.</p>}
    {selected.length > 0 && <Button type="button" variant="ghost" size="sm" onClick={() => onChange([])}>Clear selected memories</Button>}
  </details>;
}
