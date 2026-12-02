import { Button } from "@/components/ui/button";
import type { PortraitInputReview as Review } from "@/lib/ek/portrait-input-review";

export function PortraitInputReview({ review, stale, loading, error, disabled, onReview }: {
  review?: Review; stale: boolean; loading: boolean; error: string; disabled: boolean; onReview: () => void;
}) {
  return <section aria-label="Portrait inputs" className="min-w-0 space-y-3 rounded-md border p-3">
    <Button type="button" variant="outline" size="sm" className="w-full"
      disabled={disabled || loading} onClick={onReview}>
      {loading ? "Checking inputs…" : review ? "Refresh review inputs" : "Review inputs"}
    </Button>
    {error && <p role="alert" className="break-words text-xs text-destructive">{error}</p>}
    {review && <>
      {stale && <p role="status" className="text-xs text-muted-foreground">Settings changed. Refresh to see the updated inputs.</p>}
      <dl className="space-y-2 break-words text-xs">
        <div><dt className="font-medium">Model</dt><dd>{review.model} · {review.delivery}{review.output && ` · ${review.output}`}</dd></div>
        <div><dt className="font-medium">Outfit</dt><dd className="max-h-28 overflow-y-auto whitespace-pre-wrap">{review.outfit}</dd></div>
        <div><dt className="font-medium">Pose and framing</dt><dd>{review.composition}</dd></div>
      </dl>
      <details className="text-xs">
        <summary className="cursor-pointer font-medium">Saved appearance ({review.appearance.length})</summary>
        <FactList facts={review.appearance} empty="No saved appearance fields." />
      </details>
      <details className="text-xs">
        <summary className="cursor-pointer font-medium">Inherited traits ({review.inherited.length}){review.species ? ` · ${review.species}` : ""}</summary>
        <FactList facts={review.inherited} empty="No inherited defaults in this portrait." />
      </details>
      <div className="space-y-1 text-xs">
        <p className="font-medium">References ({review.references.length})</p>
        {review.references.length ? <ol className="list-decimal space-y-1 break-words pl-4">
          {review.references.map((reference, index) => <li key={index}>{reference.label} · {reference.role}</li>)}
        </ol> : <p className="text-muted-foreground">No reference images attached.</p>}
      </div>
      <details className="text-xs">
        <summary className="cursor-pointer font-medium">Compiled prompt</summary>
        <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded bg-muted p-2">{review.prompt}</pre>
      </details>
    </>}
  </section>;
}

function FactList({ facts, empty }: { facts: Review["appearance"]; empty: string }) {
  if (!facts.length) return <p className="mt-1 text-muted-foreground">{empty}</p>;
  return <dl className="mt-1 max-h-48 space-y-1 overflow-y-auto break-words">
    {facts.map((fact, index) => <div key={index}><dt className="inline font-medium">{fact.key}</dt>{" · "}<dd className="inline">{fact.value}</dd></div>)}
  </dl>;
}
