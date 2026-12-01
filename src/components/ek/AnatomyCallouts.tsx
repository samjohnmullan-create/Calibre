import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MAX_ANATOMY_CALLOUTS, MAX_ANATOMY_LABEL, type AnatomyCallout, type ScientificSection } from "@/lib/ek/species-scientific-plate";

export function AnatomyCallouts({ src, alt, callouts, sections = [], onChange }: {
  src: string;
  alt: string;
  callouts: AnatomyCallout[];
  sections?: ScientificSection[];
  onChange?: (next: AnatomyCallout[]) => void;
}) {
  const [fact, setFact] = useState("");
  const [label, setLabel] = useState("");
  const [moving, setMoving] = useState<number>();
  const facts = sections.flatMap(section => section.facts);
  const canAdd = callouts.length < MAX_ANATOMY_CALLOUTS;
  const positioning = !!onChange && (moving !== undefined || (canAdd && !!label.trim()));

  function place(x: number, y: number) {
    if (!onChange || !positioning) return;
    if (moving !== undefined) {
      onChange(callouts.map((item, index) => index === moving ? { ...item, x, y } : item));
      setMoving(undefined);
    } else {
      onChange([...callouts, { x, y, label: label.trim() }]);
      setLabel("");
      setFact("");
    }
  }

  return <div className="space-y-3">
    {onChange && <div className="space-y-2 rounded-md border p-2">
      {moving !== undefined ? <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm">Tap the new location for marker {moving + 1}.</p>
        <Button type="button" size="sm" variant="ghost" onClick={() => setMoving(undefined)}>Cancel move</Button>
      </div> : canAdd ? <>
        {!!facts.length && <label className="block text-xs font-medium">Label from lore
          <select className="mt-1 w-full rounded-md border bg-background p-2 text-sm" value={fact} onChange={event => {
            setFact(event.target.value);
            const item = facts.find(value => value.label === event.target.value);
            setLabel(item ? [item.label, item.value || item.notes].filter(Boolean).join(" · ").slice(0, MAX_ANATOMY_LABEL) : "");
          }}>
            <option value="">Choose a fact or type your own label</option>
            {facts.map(item => <option key={item.label} value={item.label}>{item.label}</option>)}
          </select>
        </label>}
        <Input aria-label="New marker label" placeholder="New marker label" value={label} maxLength={MAX_ANATOMY_LABEL} onChange={event => setLabel(event.target.value)} />
        <p className="text-xs text-muted-foreground">Enter a label, then tap the image to place its number.</p>
      </> : <p className="text-xs text-muted-foreground">Up to {MAX_ANATOMY_CALLOUTS} markers per illustration.</p>}
    </div>}
    <div className="text-center">
      <div className="relative inline-block max-w-full align-top">
        <img src={src} alt={alt} className="block h-auto max-h-[48dvh] w-auto max-w-full" />
        {positioning && <button type="button" className="absolute inset-0 h-full w-full cursor-crosshair rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          aria-label={moving === undefined ? "Place marker" : "Place marker " + (moving + 1)}
          onClick={event => {
            const bounds = event.currentTarget.getBoundingClientRect();
            if (!bounds.width || !bounds.height) return;
            if (event.detail === 0) {
              place(moving === undefined ? 0.5 : callouts[moving]?.x ?? 0.5, moving === undefined ? 0.5 : callouts[moving]?.y ?? 0.5);
              return;
            }
            place(Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)), Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height)));
          }}
          onKeyDown={event => {
            const directions: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
            const direction = directions[event.key];
            if (moving === undefined || !direction || !onChange) return;
            event.preventDefault();
            onChange(callouts.map((item, index) => index === moving ? {
              ...item, x: Math.max(0, Math.min(1, item.x + direction[0] * .02)), y: Math.max(0, Math.min(1, item.y + direction[1] * .02)),
            } : item));
          }} />}
        {callouts.map((item, index) => <span key={index} aria-hidden
          className="pointer-events-none absolute grid size-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-white bg-emerald-950 text-[10px] font-bold leading-none text-white"
          style={{ left: item.x * 100 + "%", top: item.y * 100 + "%" }}>{index + 1}</span>)}
      </div>
    </div>
    {callouts.length > 0 && <ol className="m-0 list-none space-y-1.5 p-0" aria-label="Anatomy legend">
      {callouts.map((item, index) => <li key={index} className="flex min-w-0 flex-wrap items-center gap-1.5 text-sm">
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-emerald-950 text-xs font-bold text-white">{index + 1}</span>
        {onChange ? <>
          <Input className="min-w-0 flex-1" aria-label={"Marker " + (index + 1) + " label"} maxLength={MAX_ANATOMY_LABEL} value={item.label}
            onChange={event => onChange(callouts.map((value, position) => position === index ? { ...value, label: event.target.value } : value))} />
          <Button type="button" size="sm" variant="ghost" aria-label={"Move marker " + (index + 1)} onClick={() => setMoving(index)}>Move</Button>
          <Button type="button" size="sm" variant="ghost" aria-label={"Remove marker " + (index + 1)} onClick={() => {
            setMoving(undefined);
            onChange(callouts.filter((_, position) => position !== index));
          }}>Remove</Button>
        </> : <span className="min-w-0 flex-1 break-words">{item.label}</span>}
      </li>)}
    </ol>}
  </div>;
}
