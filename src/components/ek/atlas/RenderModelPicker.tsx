import { renderModels } from "@/lib/ek/atlas-render-model";

type Props = {
  kind: Parameters<typeof renderModels>[0];
  size: string;
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
};

/** An empty value keeps the existing default and sends no override. Never
 * silently substitute a different artist for a choice made at another size. */
export function RenderModelPicker({ kind, size, value, onChange, disabled }: Props) {
  const models = renderModels(kind, size);
  const unavailable = !!value && !models.some(model => model.id === value);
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
      {unavailable && <p className="text-xs text-destructive">Select a compatible model or switch back to the previous size.</p>}
    </div>
  );
}
