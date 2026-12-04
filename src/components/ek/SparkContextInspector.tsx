import {useId,type ReactNode} from "react";
import {SparkIcon} from "./SparkIcon";
export type ContextRow={label:string;value:ReactNode};
type Scope="resolved"|"selected"|"provider";
const scopeLabel:Record<Scope,string>={resolved:"Server-reviewed snapshot",selected:"Selected inputs · validated at generation",provider:"Provider request preview"};
export function SparkContextInspector({scope,description,rows=[],children,open=false,stale=false}:{scope:Scope;description:string;rows?:readonly ContextRow[];children?:ReactNode;open?:boolean;stale?:boolean}){
 const id=useId();
 return <details open={open||undefined} className="min-w-0 rounded-lg border bg-card p-3" aria-label="Spark context inspector">
  <summary className="cursor-pointer text-sm font-medium"><span className="inline-flex items-center gap-2"><SparkIcon className="size-4"/>Spark context inspector</span></summary>
  <div className="mt-3 min-w-0 space-y-3 text-xs" aria-describedby={id}>
   <p className="font-medium">{scopeLabel[scope]}</p>
   <p id={id} className="text-muted-foreground">{description} Inspecting these inputs does not generate an asset or charge coins.</p>
   {stale&&<p role="status" className="rounded border p-2">Inputs have changed. Refresh the review before relying on it.</p>}
   {rows.length>0&&<dl className="grid min-w-0 gap-2 sm:grid-cols-2">{rows.map((row,i)=><div key={i} className="min-w-0 rounded border bg-muted/20 p-2"><dt className="font-medium text-muted-foreground">{row.label}</dt><dd className="mt-1 whitespace-pre-wrap break-words">{row.value}</dd></div>)}</dl>}
   {children}
  </div>
 </details>;
}
