import {atlasLayers,type LayerReview,type LayerReviewStatus} from "@/lib/ek/atlas-layer-model";
const labels:Record<LayerReviewStatus,string>={matches:"Matches approved basis",edited:"Edited since approval",review:"Review dependencies",missing:"Missing",untracked:"Not tracked yet",unverified:"No approved basis",derived:"Computed from inputs"};
export function AtlasLayerReadiness({review,loading,error}:{review:{legacy:boolean;rows:LayerReview[]}|null;loading:boolean;error:boolean}){
 return <details className="rounded-lg border p-3">
  <summary className="cursor-pointer text-sm font-medium">Geographic layer dependencies</summary>
  <div className="mt-3 space-y-2 text-xs">
   {loading?<p role="status">Reading the current physical layers…</p>:error?<p role="alert">Layer status unavailable. Retry the saved terrain reads; no data has been modified.</p>:!review?<p className="text-muted-foreground">No accepted land/ocean plan on this artwork. Existing imported maps can still use the ordinary terrain tools.</p>:<>
    <p className="text-muted-foreground">{review.legacy?"Comparison with the original saved world plan (legacy basis).":"Comparison with the initial accepted physical layer revisions."} This is a review aid, not a regeneration or deletion action. Climate is calculated on demand. Other overlay categories are not version-tracked yet.</p>
    {review.rows.map(row=><div key={row.id} className="rounded border p-2 space-y-1">
     <div className="flex items-start justify-between gap-2"><strong>{atlasLayers[row.id].label}</strong><span className={row.status==="review"?"text-destructive text-right":"text-muted-foreground text-right"}>{labels[row.status]}</span></div>
     <p className="text-muted-foreground">{atlasLayers[row.id].description}</p>
     {row.changedInputs.length>0&&<p>Review after changes to {row.changedInputs.map(dep=>atlasLayers[dep].label.toLowerCase()).join(", ")}.</p>}
    </div>)}
   </>}
  </div>
 </details>;
}
