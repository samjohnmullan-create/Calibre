import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { MAX_PROCEDURAL_CONTINENTS } from "@/lib/ek/procedural-coastlines";
import { suggestedContinentCount } from "@/lib/ek/atlas-silhouette-lore";

export function AtlasContinentCount({
  mainland,
  value,
  ready,
  onChange,
}: {
  mainland: number;
  value: number;
  ready: boolean;
  onChange: (value: number | null) => void;
}) {
  const suggestion = suggestedContinentCount(mainland);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label htmlFor="continent-count">Major continents</Label>
        <div className="inline-flex items-center gap-1">
          <Button
            type="button"
            variant="outline"
            className="size-11"
            aria-label="One fewer continent"
            disabled={value <= 1}
            onClick={() => onChange(value - 1)}
          >
            <Minus />
          </Button>
          <select
            id="continent-count"
            aria-describedby="continent-hint"
            className="h-11 rounded-md border bg-background px-3 text-base font-medium tabular-nums"
            value={value}
            onChange={(e) => onChange(Number(e.target.value))}
          >
            {Array.from({ length: MAX_PROCEDURAL_CONTINENTS }, (_, i) => (
              <option key={i} value={i + 1}>
                {i + 1}
              </option>
            ))}
          </select>
          <Button
            type="button"
            variant="outline"
            className="size-11"
            aria-label="One more continent"
            disabled={value >= MAX_PROCEDURAL_CONTINENTS}
            onClick={() => onChange(value + 1)}
          >
            <Plus />
          </Button>
        </div>
      </div>
      <div id="continent-hint" className="text-sm text-muted-foreground" aria-live="polite">
        {ready && (
          <p>
            <strong className="text-foreground">Suggested {suggestion}</strong>
            {mainland > MAX_PROCEDURAL_CONTINENTS
              ? ` · Atlas supports up to ${MAX_PROCEDURAL_CONTINENTS} of the ${mainland} linked mainlands.`
              : mainland
                ? " · Based on linked continent lore."
                : " · Start here or choose your own count."}
          </p>
        )}
        <p className="text-xs">Poles and island chains are counted separately.</p>
      </div>
      {ready && value !== suggestion && (
        <Button type="button" variant="outline" className="min-h-11" onClick={() => onChange(null)}>
          Use suggested count ({suggestion})
        </Button>
      )}
    </div>
  );
}
