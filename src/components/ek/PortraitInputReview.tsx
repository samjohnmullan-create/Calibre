import {SparkContextInspector} from "@/components/ek/SparkContextInspector";
import { Button } from "@/components/ui/button";
import type { PortraitInputReview as Review, VisualProfileReview } from "@/lib/ek/portrait-input-review";
import { Lock, AlertTriangle } from "lucide-react";

export function VisualProfileDetails({ profile }: { profile: VisualProfileReview }) {
  return <div className="min-w-0 space-y-3 text-xs">
    <div className="grid grid-cols-2 gap-2">
      {[
        ["Authored facts", profile.appearance.length],
        ["Inherited traits", profile.inherited.length],
        ["DNA locks", profile.lockedTraits.length],
        ["Active markings", profile.markings.length],
      ].map(([label, value]) => <div key={label} className="min-w-0 rounded border bg-muted/20 p-2"><p className="text-muted-foreground">{label}</p><p className="text-lg font-medium">{value}</p></div>)}
    </div>
    {profile.species && <p>Linked species: <strong>{profile.species}</strong>{profile.lineage && " · " + profile.lineage}</p>}
    {!!profile.lockConflicts.length && <div role="status" className="space-y-2 rounded-md border border-primary/40 bg-primary/5 p-3">
      <p className="flex items-center gap-2 font-medium"><AlertTriangle className="size-4 shrink-0" /> Locked DNA differs from current lore</p>
      <p>The locked snapshots take precedence for these visual traits. Update or unlock them in Visual DNA if that is no longer intended.</p>
      {profile.lockConflicts.map(f => <div key={f.key} className="break-words"><strong>{f.key}</strong><p>Locked: {f.locked}</p><p className="text-muted-foreground">Current lore: {f.current || "Not recorded"}</p></div>)}
    </div>}
    <FactSection title="Authored facts" facts={profile.appearance} empty="No descriptive facts in this profile." />
    <FactSection title="Inherited traits" facts={profile.inherited} empty="No resolved inherited defaults in this profile." />
    <FactSection title="Locked visual DNA" facts={profile.lockedTraits} empty="No visual DNA locks." locked />
    {!!profile.excludedTraits.length && <details>
      <summary className="cursor-pointer py-2 font-medium">Excluded inherited traits ({profile.excludedTraits.length})</summary>
      <p className="break-words text-muted-foreground">{profile.excludedTraits.join(", ")}</p>
    </details>}
    {!!profile.markings.length && <details>
      <summary className="cursor-pointer py-2 font-medium">Active anatomical markings ({profile.markings.length})</summary>
      <ul className="space-y-1 break-words">{profile.markings.map((m,i) => <li key={i}>{[m.type,m.side,m.region,m.location].filter(Boolean).join(" · ")}{m.locked ? " · Locked" : ""}</li>)}</ul>
    </details>}
    <details>
      <summary className="cursor-pointer py-2 font-medium">Written lore coverage</summary>
      {profile.loreCoverage.map(c => <p key={c.label} className="mt-1 break-words">{c.label}: {c.includedChars.toLocaleString()} of {c.sourceChars.toLocaleString()} characters included{c.extracted ? " · Visual extraction" : " · Full text"}</p>)}
      {profile.loreCoverage.some(c=>c.extracted) && <p className="mt-2 text-muted-foreground">Long text was filtered by visual keywords. Relevant descriptions may be missed.</p>}
    </details>
  </div>;
}

export function PortraitInputReview({ review, stale, loading, error, disabled, onReview }: {
  review?: Review; stale: boolean; loading: boolean; error: string; disabled: boolean; onReview: () => void;
}) {
  return <section aria-label="Artwork inputs" className="min-w-0 space-y-3 rounded-md border p-3">
    <SparkContextInspector open scope={review?"resolved":"selected"} stale={!!review&&stale} description="Review the saved lore, reference images and generation settings. The server resolves the actual artwork inputs when you request a review." rows={review?[{label:"Subject",value:review.subject},{label:"Model",value:review.model+" · "+review.delivery},{label:"Art style",value:review.style??"Artwork default"},{label:"References",value:String(review.references.length)},{label:"Destination",value:"Review artwork before saving to lore"}]:[]}>
    <Button type="button" variant="outline" size="sm" className="min-h-11 w-full"
      disabled={disabled || loading} onClick={onReview}>
      {loading ? "Checking inputs…" : review ? "Refresh input review" : "Review inputs · Free"}
    </Button>
    {error && <p role="alert" className="break-words text-xs text-destructive">{error}</p>}
    {review && <>

      <dl className="space-y-2 break-words text-xs">
        <div><dt className="font-medium">Subject</dt><dd>{review.subject}</dd></div>
        <div><dt className="font-medium">Model</dt><dd>{review.model} · {review.delivery}{review.output && ` · ${review.output}`}</dd></div>
        {review.style&&<div><dt className="font-medium">Art style</dt><dd>{review.style}</dd></div>}
        <div><dt className="font-medium">Outfit</dt><dd className="max-h-28 overflow-y-auto whitespace-pre-wrap">{review.outfit}</dd></div>
        <div><dt className="font-medium">Pose and framing</dt><dd>{review.composition}</dd></div>
        {review.direction && <div><dt className="font-medium">Temporary creative direction</dt><dd className="whitespace-pre-wrap">{review.direction}</dd></div>}
      </dl>
      {review.promptBudget&&<div className="rounded border p-2 text-xs space-y-1"><p className="font-medium">{review.promptBudget.mode==="compact"?"Compact provider brief":"Full provider brief"}</p><p>{review.promptBudget.originalBytes.toLocaleString()} → {review.promptBudget.sentBytes.toLocaleString()} bytes{review.promptBudget.budgetBytes?` · app target ${review.promptBudget.budgetBytes.toLocaleString()}`:""}</p>{review.promptBudget.mode==="compact"&&<p className="text-muted-foreground">{review.promptBudget.omittedRecords} optional fact/passage records did not fit. Duplicate profile text and lower-priority context may also be removed. The profile counts below describe source context; the compiled prompt shows exactly what the provider receives.</p>}</div>}
      <VisualProfileDetails profile={review} />
      <div className="space-y-2 text-xs">
        <p className="font-medium">Resolved reference images ({review.references.length})</p>
        {review.references.length ? <ol className="space-y-1 break-words">
          {review.references.map((reference, index) => <li key={index} className="rounded border p-2"><span className="font-medium">{index+1}. {reference.label}</span><p className="text-muted-foreground">{reference.role}</p></li>)}
        </ol> : <p className="text-muted-foreground">No reference images attached.</p>}
      </div>
      <details className="text-xs">
        <summary className="cursor-pointer py-2 font-medium">Connected world lore ({review.connectedLore.length})</summary>
        {review.connectedLore.length ? <ul className="space-y-2">{review.connectedLore.map((item,i)=><li key={i} className="break-words"><strong>{item.name}</strong> · {item.type}<p>{item.relationships.join(", ")}</p><p className="text-muted-foreground">{item.retainedChars.toLocaleString()} / {item.sourceChars.toLocaleString()} body characters included</p>{item.eligibleFacts!==undefined&&<p className="text-muted-foreground">{item.includedFacts??0} / {item.eligibleFacts} eligible saved fields in source context{item.omittedFacts?` · ${item.omittedFacts} omitted by budget`:""}</p>}</li>)}</ul> : <p className="text-muted-foreground">No additional connected entries in this request.</p>}
      </details>
      <details className="text-xs">
        <summary className="cursor-pointer py-2 font-medium">Compiled prompt</summary>
        <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded bg-muted p-2">{review.prompt}</pre>
      </details>
      <p className="text-xs text-muted-foreground">This is a preview of the resolved inputs at review time. Changes to lore, artwork or model availability can change a later generation. Image models may not follow every detail.</p>
    </>}
    </SparkContextInspector>
  </section>;
}

function FactSection({ title, facts, empty, locked = false }: { title: string; facts: Review["appearance"]; empty: string; locked?: boolean }) {
  return <details className="min-w-0">
    <summary className="cursor-pointer py-2 font-medium">{title} ({facts.length})</summary>
    {facts.length ? <dl className="mt-1 space-y-1 break-words">
      {facts.map((fact, index) => <div key={index} className="rounded border p-2"><dt className="flex items-center gap-1 font-medium">{locked && <Lock className="size-3 shrink-0" />}{fact.key}</dt><dd className="mt-0.5 text-muted-foreground">{fact.value}</dd></div>)}
    </dl> : <p className="mt-1 text-muted-foreground">{empty}</p>}
  </details>;
}
