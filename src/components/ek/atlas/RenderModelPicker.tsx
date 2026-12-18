import { renderModels, renderRequestSize, type RenderQuality } from "@/lib/ek/atlas-render-model";

import { ATLAS_FINAL_GPT } from "@/lib/ek/atlas-final-artwork";

type Props = {
  kind: Parameters<typeof renderModels>[0];
  size: string;
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
  quality?: RenderQuality;
  onQualityChange?: (quality: RenderQuality) => void;
};

/** An empty value keeps the existing default and sends no override. Never
 * silently substitute a different artist for a choice made at another size. */
export function RenderModelPicker({ kind, size, value, onChange, disabled, quality, onQualityChange }: Props) {
  const models = renderModels(kind, size);
  const unavailable = !!value && !models.some(model => model.id === value);
  const active = value || models[0]?.id;
  return (
    <div className="min-w-0 space-y-1">
      <label className="block text-sm font-medium">
        Render model
        <select
          aria-label="Render model"
          className="mt-1 block h-11 w-full min-w-0 rounded-md border bg-background px-2 text-sm font-normal"
          value={value || models[0]?.id}
          onChange={e => onChange(e.target.value)}
          disabled={disabled}
        >
          {unavailable && <option disabled value={value}>Choose a model for this size</option>}
          {models.map(model => <option key={model.id} value={model.id}>{model.label}</option>)}
        </select>
      </label>
      {active === ATLAS_FINAL_GPT && quality && onQualityChange && <label className="block text-sm font-medium">GPT render quality<select aria-label="GPT render quality" className="mt-1 block h-11 w-full rounded-md border bg-background px-2 text-sm font-normal" value={quality} disabled={disabled} onChange={e=>onQualityChange(e.target.value as RenderQuality)}><option value="draft">Draft · faster preview</option><option value="balanced">Balanced · high quality</option><option value="ultra">Ultra · maximum quality</option></select><span className="block text-xs font-normal text-muted-foreground mt-1">{renderRequestSize(active,size,quality).replace("x"," × ")} · {quality==="draft"?"medium":quality==="balanced"?"high":"maximum"} quality</span></label>}
      {unavailable && <p className="text-xs text-destructive">Select a compatible model or switch back to the previous size.</p>}
    </div>
  );
}
