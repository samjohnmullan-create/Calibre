import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { sparkCatalogue, sparkReadiness, sparkImageTrial, sparkRunpodTrial, sparkModelLibrary, sparkModelLibraryAction } from "@/lib/ek/ai/spark-admin.functions";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Copy } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { pricesQuery, useIsAdmin } from "@/lib/ek/beta";
import { Brand } from "@/components/ek/Brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import {sparkCatalogueChecks,type SparkDependencyCheck} from "@/lib/ek/spark-readiness";

export const Route = createFileRoute("/_authenticated/admin")({
  staticData: { sitemap: false },
  head: () => ({ meta: [
    { title: "Beta admin — Calibre" }, { name: "description", content: "Manage Calibre beta invites, coins and prices." },
    { property: "og:title", content: "Beta admin — Calibre" }, { property: "og:description", content: "Manage Calibre beta invites, coins and prices." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: AdminPage,
});

function AdminPage() {
  const { data: isAdmin, isLoading } = useIsAdmin();
  const qc = useQueryClient();
  const invites = useQuery({ queryKey: ["admin", "invites"], enabled: !!isAdmin, queryFn: async () => (await supabase.from("invite_codes").select("*").order("created_at", { ascending: false }).limit(300)).data ?? [] });
  const feedback = useQuery({ queryKey: ["admin", "feedback"], enabled: !!isAdmin, queryFn: async () => (await supabase.from("beta_feedback").select("*").order("created_at", { ascending: false }).limit(200)).data ?? [] });
  const { data: prices } = useQuery(pricesQuery);
  const [count, setCount] = useState(5); const [note, setNote] = useState("");
  const [email, setEmail] = useState(""); const [amount, setAmount] = useState(100);

  if (isLoading) return null;
  if (!isAdmin) return <div className="grid min-h-screen place-items-center text-muted-foreground">This page is only for the beta admin.</div>;

  async function create() {
    const { data, error } = await supabase.rpc("admin_create_invites", { _count: count, _note: note });
    if (error) return toast.error(error.message);
    await navigator.clipboard?.writeText((data ?? []).join("\n")).catch(() => {});
    toast.success(`${data?.length ?? 0} codes created and copied`); setNote(""); invites.refetch();
  }
  async function grant() {
    const { data, error } = await supabase.rpc("admin_grant_coins", { _email: email, _amount: amount });
    if (error) return toast.error(error.message);
    toast.success(`Granted. New balance: ${data}`); setEmail(""); qc.invalidateQueries({ queryKey: ["coins"] });
  }
  async function setPrice(action: string, coins: number) {
    const { error } = await supabase.from("coin_prices").update({ coins }).eq("action", action);
    if (error) return toast.error(error.message);
    toast.success("Price saved"); qc.invalidateQueries({ queryKey: ["coins", "prices"] });
  }
  async function revoke(code: string) { await supabase.rpc("admin_revoke_invite", { _code: code }); invites.refetch(); }

  const rows = invites.data ?? [];
  return (
    <div className="min-h-screen bg-background">
      <header className="mx-auto flex max-w-4xl items-center justify-between px-5 py-5"><Link to="/projects" aria-label="Calibre home"><Brand /></Link><Link to="/projects" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />Your worlds</Link></header>
      <main className="mx-auto max-w-4xl space-y-8 px-5 pb-20">
        <h1 className="text-3xl font-semibold">Calibre administration</h1>
        <SparkModelManager />
        <SparkControlCentre />
        <section className="rounded-xl border bg-card p-5">
          <h2 className="text-lg font-semibold">Create invite codes</h2>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <div className="space-y-1"><Label htmlFor="n">How many</Label><Input id="n" type="number" min={1} max={100} value={count} onChange={(e) => setCount(Number(e.target.value))} className="w-24" /></div>
            <div className="min-w-48 flex-1 space-y-1"><Label htmlFor="note">Who for (optional)</Label><Input id="note" value={note} onChange={(e) => setNote(e.target.value)} /></div>
            <Button onClick={create}>Create</Button>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">{rows.filter((r) => !r.used_by && !r.revoked).length} unused · {rows.filter((r) => r.used_by).length} used</p>
          <ul className="mt-3 max-h-80 divide-y overflow-auto rounded-md border text-sm">
            {rows.map((r) => (
              <li key={r.code} className="flex items-center justify-between gap-2 px-3 py-2">
                <span className="font-mono">{r.code}<span className="ml-2 font-sans text-muted-foreground">{r.note}</span></span>
                <span className="flex items-center gap-1">
                  {r.used_by ? <span className="text-muted-foreground">Used {r.used_at ? new Date(r.used_at).toLocaleDateString() : ""}</span> : r.revoked ? <span className="text-muted-foreground">Revoked</span> : <>
                    <Button size="icon" variant="ghost" aria-label="Copy code" onClick={() => navigator.clipboard?.writeText(r.code)}><Copy className="h-4 w-4" /></Button>
                    <Button size="sm" variant="ghost" onClick={() => revoke(r.code)}>Revoke</Button></>}
                </span>
              </li>
            ))}
          </ul>
        </section>
        <section className="rounded-xl border bg-card p-5">
          <h2 className="text-lg font-semibold">Gift coins</h2>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <div className="min-w-48 flex-1 space-y-1"><Label htmlFor="em">Member email</Label><Input id="em" type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
            <div className="space-y-1"><Label htmlFor="amt">Coins</Label><Input id="amt" type="number" min={1} value={amount} onChange={(e) => setAmount(Number(e.target.value))} className="w-28" /></div>
            <Button onClick={grant} disabled={!email || amount < 1}>Gift</Button>
          </div>
        </section>
        <section className="rounded-xl border bg-card p-5">
          <h2 className="text-lg font-semibold">Member feedback</h2>
          <p className="mt-1 text-xs text-muted-foreground">{feedback.data?.length ?? 0} notes from the suggestions box</p>
          <ul className="mt-3 max-h-96 divide-y overflow-auto rounded-md border text-sm">
            {(feedback.data ?? []).map((f) => (
              <li key={f.id} className="space-y-1 px-3 py-2">
                <p className="whitespace-pre-wrap">{f.message}</p>
                <p className="text-xs text-muted-foreground">{f.page_url} · {new Date(f.created_at).toLocaleString()}</p>
              </li>
            ))}
            {feedback.data?.length === 0 && <li className="px-3 py-4 text-muted-foreground">No feedback yet.</li>}
          </ul>
        </section>
        <section className="rounded-xl border bg-card p-5">
          <h2 className="text-lg font-semibold">Coin prices</h2>
          <ul className="mt-3 space-y-2">
            {prices?.map((p) => <PriceRow key={p.action} label={p.label} coins={p.coins} onSave={(c) => setPrice(p.action, c)} />)}
          </ul>
        </section>
      </main>
    </div>
  );
}

function PriceRow({ label, coins, onSave }: { label: string; coins: number; onSave: (c: number) => void }) {
  const [v, setV] = useState(coins);
  return (
    <li className="flex items-center justify-between gap-3 text-sm"><span>{label}</span>
      <span className="flex items-center gap-2"><Input type="number" min={0} value={v} onChange={(e) => setV(Number(e.target.value))} className="w-24" aria-label={`${label} price`} /><Button size="sm" variant="outline" disabled={v === coins || v < 0} onClick={() => onSave(v)}>Save</Button></span>
    </li>
  );
}

function SparkControlCentre() {
  const load = useServerFn(sparkCatalogue),readinessFn=useServerFn(sparkReadiness);
  const [diagnosticsOpen,setDiagnosticsOpen]=useState(false);
  const readiness=useQuery({queryKey:["admin","spark-readiness"],enabled:diagnosticsOpen,queryFn:()=>readinessFn(),staleTime:60000,retry:false});
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("all");
  const catalogue = useQuery({ queryKey: ["admin", "spark-catalogue"], queryFn: () => load(), staleTime: 60_000, retry: false });
  const models = (catalogue.data?.models ?? []).filter(m => (m.id + " " + m.name).toLowerCase().includes(search.toLowerCase()) && (kind === "all" || (kind === "vision" ? m.input.includes("image") : m.output.includes(kind))));
  const price = (v: string) => v !== "" && Number.isFinite(Number(v)) && Number(v) >= 0 ? "$" + (Number(v) * 1000000).toLocaleString("en-US", { maximumFractionDigits: 4 }) : "—";
  return <section className="space-y-4 rounded-xl border bg-card p-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-semibold">Spark Control Centre</h2><p className="text-sm text-muted-foreground">Primary provider: OpenRouter</p></div><Button onClick={() => catalogue.refetch()} disabled={catalogue.isFetching}>{catalogue.isFetching ? "Checking…" : "Refresh models"}</Button></div>
    {catalogue.data?.connected && <p role="status" className="text-sm">OpenRouter connected · {catalogue.data.models.length} models found</p>}
    {catalogue.data?.error && catalogue.data.connected && <p role="status" className="text-sm text-muted-foreground">{catalogue.data.error}</p>}
    {catalogue.isError && <p role="alert" className="text-sm text-destructive">Connection check failed. Please retry.</p>}
    <details className="rounded-lg border p-3 space-y-3" open={diagnosticsOpen} onToggle={e=>setDiagnosticsOpen(e.currentTarget.open)}><summary className="cursor-pointer font-medium">Spark system readiness · free diagnostics</summary><p className="text-xs text-muted-foreground">Checks configuration, database reads, private storage, model catalogue and worker health. This is not a paid end-to-end generation test and never changes models, prices or world data.</p>{diagnosticsOpen&&<>{readiness.isPending?<p className="text-sm">Checking Spark dependencies…</p>:readiness.isError?<p role="alert" className="text-sm text-destructive">System checks unavailable. Retry below.</p>:<><div className="space-y-1">{[...(readiness.data?.checks??[]),...sparkCatalogueChecks(catalogue.data,readiness.data?.defaultImage)].map((c:SparkDependencyCheck)=><div className="rounded border p-2 text-xs break-words" key={c.id}><div className="flex items-start justify-between gap-2"><b>{c.label}</b><span className={c.state==="warning"?"text-amber-600":c.state==="unknown"?"text-muted-foreground":"text-primary"}>{c.state==="pass"?"Check passed":c.state==="warning"?"Needs attention":"Unverified"}</span></div><p className="mt-1 text-muted-foreground">{c.detail}</p></div>)}</div>{readiness.data?.checkedAt&&<p className="text-xs text-muted-foreground">Checked {new Date(readiness.data.checkedAt).toLocaleString()}</p>}</>}<Button size="sm" variant="outline" disabled={readiness.isFetching||catalogue.isFetching} onClick={()=>void Promise.allSettled([readiness.refetch(),catalogue.refetch()])}>Refresh free diagnostics</Button></>}</details>
    <div className="flex flex-wrap gap-2"><Input className="min-w-40 flex-1" placeholder="Search models or providers" aria-label="Search models" value={search} onChange={e => setSearch(e.target.value)} /><select className="rounded-md border bg-background px-3 text-sm" aria-label="Model capability" value={kind} onChange={e => setKind(e.target.value)}><option value="all">All models</option><option value="text">Text</option><option value="vision">Vision input</option><option value="image">Image output</option></select></div>
    <p className="text-xs text-muted-foreground">Catalogue pricing in USD per million tokens, where available. Image and other fees may differ. Browsing models does not change active Spark settings.</p>
    <div className="max-h-96 divide-y overflow-auto">{models.slice(0, 100).map(m => <div key={m.id} className="space-y-1 py-3"><p className="break-words text-sm font-medium">{m.name}</p><p className="break-all font-mono text-xs text-muted-foreground">{m.id}</p><p className="text-xs">Input {price(m.prompt)} · Output {price(m.completion)} · {m.output.join(", ")}</p></div>)}</div>
    <ImageLab
      models={(catalogue.data?.models ?? []).filter(model => model.dedicatedImage)}
      runpodConfigured={catalogue.data?.runpodConfigured}
      loading={catalogue.isPending}
      imageError={catalogue.data?.imageError || (catalogue.isError ? "Model availability could not be checked. Tap Refresh models." : "")}
    />
    {models.length > 100 && <p className="text-xs text-muted-foreground">Showing first 100 matches. Narrow your search to see others.</p>}
  </section>;
}

const runpodLabModels = [
  { id: "runpod:sdxl", name: "Runpod · SDXL", description: "Stable Diffusion XL 1.0", waitMinutes: 12, characterControls: false },
  { id: "runpod:flux-schnell", name: "Runpod · FLUX.1 Schnell", description: "Black Forest Labs · FLUX.1 Schnell", waitMinutes: 22, characterControls: false },
  { id: "runpod:realvisxl", name: "Runpod · RealVisXL V5", description: "Realistic character art", waitMinutes: 32, characterControls: true },
  { id: "runpod:illustrious-xl", name: "Runpod · Illustrious XL", description: "Illustrated character art", waitMinutes: 32, characterControls: true },
  { id: "runpod:cyberrealistic-xl", name: "Runpod · CyberRealistic XL 5.7", description: "Photorealistic portraits and editorial lighting", waitMinutes: 32, characterControls: true },
  { id: "runpod:nightvision-xl", name: "Runpod · NightVision XL 0.9", description: "Low-light portraits and interiors", waitMinutes: 32, characterControls: true },
  { id: "runpod:albedobase-xl", name: "Runpod · AlbedoBase XL 1.2", description: "Fantasy costumes, characters and props", waitMinutes: 32, characterControls: true },
  { id: "runpod:proteus-xl", name: "Runpod · Proteus 0.4", description: "Detailed scenes and cinematic fantasy", waitMinutes: 32, characterControls: true },
  { id: "runpod:animagine-xl", name: "Runpod · Animagine XL 3.1", description: "Anime and stylised character art", waitMinutes: 32, characterControls: true },
] as const;

function ImageLab({ models, runpodConfigured, loading, imageError }: {
  models: { id: string; name: string }[];
  runpodConfigured?: boolean;
  loading: boolean;
  imageError: string;
}) {
  const run=useServerFn(sparkImageTrial);
  const runRunpod = useServerFn(sparkRunpodTrial);
  const [selection, setSelected] = useState<string[]>([]);
  const choices = [
    ...runpodLabModels.map(model => ({ ...model, enabled: runpodConfigured === true })),
    ...models.map(model => ({ ...model, description: "OpenRouter · " + model.id, enabled: true })),
  ];
  const selected = selection.filter(id => choices.some(model => model.id === id && model.enabled));
  const [prompt,setPrompt]=useState("");
  const [ratio,setRatio]=useState<"1:1"|"2:3"|"3:2">("1:1");
  const [pose, setPose] = useState<"none" | "neutral" | "action">("none");
  const [transparent, setTransparent] = useState(false);
  const [portraitPreset, setPortraitPreset] = useState<"off" | "studio" | "cinematic" | "natural" | "documentary" | "editorial" | "low-key">("off");
  const portraitActive = selected.includes("runpod:realvisxl") && pose === "none" && portraitPreset !== "off";
  const withCharacterControls = runpodLabModels.some(model => model.characterControls && selected.includes(model.id));
  const [busy,setBusy]=useState(false);
  const [confirmed,setConfirmed]=useState(false);
  const [results,setResults]=useState<{model:string;image:string;error:string;cost:number|null;ms:number}[]>([]);
  async function generateRunpod(model: typeof runpodLabModels[number]) {
    const useTransparency = model.characterControls && transparent;
    let trial = await runRunpod({ data: {
      action: "start", model: model.id, prompt, ratio, confirmed: true,
      pose: model.characterControls ? pose : "none", transparent: useTransparency,
      ...(model.id === "runpod:realvisxl" && pose === "none" && portraitPreset !== "off" ? { portraitPreset } : {}),
    } });
    const deadline = Date.now() + model.waitMinutes * 60 * 1000;
    while (trial.status === "pending" && Date.now() < deadline) {
      const jobId = trial.jobId;
      await new Promise(resolve => setTimeout(resolve, 3000));
      try {
        trial = await runRunpod({ data: { action: "status", model: model.id, jobId, transparent: useTransparency } });
      } catch {
        trial = { status: "pending", jobId };
      }
    }
    if (trial.status === "pending") {
      return { image: "", error: "Runpod is still processing job " + trial.jobId + ". Check endpoint activity before retrying." };
    }
    return trial.status === "complete" ? { image: trial.image, error: "" } : { image: "", error: trial.error };
  }

  async function compare(){
    if(busy||!confirmed||!prompt.trim()||!selected.length)return;
    setBusy(true);setConfirmed(false);setResults([]);
    try{for(const model of selected){
      const start=Date.now();
      try {
        const runpodChoice = runpodLabModels.find(choice => choice.id === model);
        const result = runpodChoice
          ? { ...await generateRunpod(runpodChoice), cost: null, ms: Date.now() - start }
          : await run({ data: { model, prompt, ratio, confirmed: true } });
        setResults(old => [...old, { model, ...result }]);
      }
      catch{setResults(old=>[...old,{model,image:"",error:"Request failed. Check provider activity before retrying.",cost:null,ms:Date.now()-start}]);}
    }}finally{setBusy(false);}
  }
  return <div className="space-y-4 border-t pt-5">
    <h3 className="text-lg font-semibold">Spark Image Lab</h3>
    <p className="text-sm text-muted-foreground">Compare up to three image models with the same prompt. A new Runpod checkpoint may need several minutes to load.</p>
    {loading && <p role="status" className="text-sm text-muted-foreground">Checking image providers…</p>}
    {runpodConfigured === false && <p role="status" className="text-sm text-muted-foreground">To enable Runpod, add <code>RUNPOD_API_KEY</code> to the Calibre Node.js app in cPanel and restart it.</p>}
    {imageError && <p role="status" className="text-sm text-muted-foreground">{imageError}</p>}
    {!loading && !imageError && models.length === 0 && <p className="text-sm text-muted-foreground">OpenRouter returned no text-to-image models.</p>}
    <fieldset disabled={busy} className="space-y-3">
      <Label htmlFor="lab-prompt">Shared prompt</Label><textarea id="lab-prompt" className="min-h-28 w-full rounded-md border bg-background p-3 text-sm" maxLength={3000} value={prompt} onChange={e=>{setPrompt(e.target.value);setConfirmed(false);}} placeholder="An ancient fortress carved into a mountain..." />
      <Label htmlFor="lab-ratio">Aspect ratio</Label><select id="lab-ratio" className="ml-2 rounded-md border bg-background p-2" value={ratio} onChange={e=>{setRatio(e.target.value as typeof ratio);setConfirmed(false);}}><option value="1:1">Square</option><option value="2:3">Portrait</option><option value="3:2">Landscape</option></select>
      <p className="text-sm font-medium">Choose models ({selected.length}/3)</p>
      <div className="max-h-56 space-y-2 overflow-auto rounded-md border p-3">
        {choices.map(model => (
          <label key={model.id} className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={selected.includes(model.id)}
              disabled={!model.enabled || (!selected.includes(model.id) && selected.length >= 3)}
              onChange={event => {
                const checked = event.target.checked;
                setSelected(checked ? [...selected, model.id] : selected.filter(id => id !== model.id));
                setConfirmed(false);
              }}
            />
            <span className="break-words">
              {model.name}
              <span className="block text-xs text-muted-foreground">{model.description}</span>
            </span>
          </label>
        ))}
      </div>
      {withCharacterControls && (
        <div className="space-y-2 rounded-md border p-3">
          <Label htmlFor="lab-pose">Character pose</Label>
          <select id="lab-pose" className="ml-2 rounded-md border bg-background p-2 text-sm" value={pose} onChange={event => {
            setPose(event.target.value as typeof pose);
            setConfirmed(false);
          }}>
            <option value="none">Prompt only</option>
            <option value="neutral">Front-facing stance</option>
            <option value="action">Action stance</option>
          </select>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={transparent} onChange={event => {
              setTransparent(event.target.checked);
              setConfirmed(false);
            }} />
            Export transparent WebP
          </label>
          <p className="text-xs text-muted-foreground">These settings apply to the selected Runpod character models.</p>
        </div>
      )}
      {selected.includes("runpod:realvisxl") && pose === "none" && (
        <div className="space-y-2 rounded-md border p-3">
          <Label htmlFor="lab-portrait">Photography preset (RealVisXL)</Label>
          <select id="lab-portrait" className="w-full rounded-md border bg-background p-2 text-sm" value={portraitPreset} onChange={event => {
            const preset = event.target.value as typeof portraitPreset;
            setPortraitPreset(preset);
            if (preset !== "off") setRatio("2:3");
            setConfirmed(false);
          }}>
            <option value="off">Off — shared prompt only</option>
            <option value="studio">Studio portrait</option>
            <option value="cinematic">Cinematic portrait</option>
            <option value="natural">Natural portrait</option>
            <option value="documentary">Documentary portrait</option>
            <option value="editorial">Editorial portrait</option>
            <option value="low-key">Low-key portrait</option>
          </select>
          <p className="text-xs text-muted-foreground">{portraitActive ? "Spark adds a model-specific photography prompt and generation settings to your subject description. Other selected models still use the shared prompt." : "Select a preset to automatically enhance your portrait prompt. Choosing a preset defaults to portrait aspect ratio."}</p>
        </div>
      )}
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>I accept the provider charges for these trials. Actual prices vary by model.</label>
      <Button disabled={busy||!confirmed||!selected.length||!prompt.trim()} onClick={compare}>{busy?"Generating…":"Generate comparison"}</Button>
    </fieldset>
    <p role="status" className="text-sm">{busy?"Completed "+results.length+" of "+selected.length:results.length ? (results.every(result => !result.image) ? "No images generated" : "Comparison finished") : ""}</p>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{results.map(r=><div key={r.model} className="space-y-2 rounded-lg border p-3"><p className="break-all text-xs font-medium">{choices.find(model => model.id === r.model)?.name ?? r.model}</p>{r.image&&<img src={r.image} alt={"Trial generated by "+r.model} className="w-full rounded-md" referrerPolicy="no-referrer"/>}{r.image.startsWith("data:image/webp;base64,") && <a className="text-sm underline" href={r.image} download="calibre-character.webp">Download WebP</a>}{r.error&&<p className="text-sm text-destructive">{r.error}</p>}<p className="text-xs">{(r.ms/1000).toFixed(1)} s · {r.cost===null?"Cost unavailable":"US$"+r.cost.toFixed(4)}</p></div>)}</div>
    {results.length>0&&<p className="text-sm">Reported total: US${results.reduce((n,r)=>n+(r.cost??0),0).toFixed(4)}{results.some(r=>r.cost===null)?" (excludes unknown costs)":""}. Previews are temporary; signed URLs may expire within 24 hours.</p>}
  </div>;
}

function SparkModelManager(){
  const load=useServerFn(sparkModelLibrary);
  const action=useServerFn(sparkModelLibraryAction);
  const qc=useQueryClient();
  const library=useQuery({queryKey:["admin","spark-library"],queryFn:()=>load(),retry:false});
  const [label,setLabel]=useState("");
  const [source,setSource]=useState("");
  const [family,setFamily]=useState<"sdxl"|"flux"|"qwen">("sdxl");
  const [notes,setNotes]=useState("");
  const [busy,setBusy]=useState(false);
  async function update(data:Parameters<typeof action>[0]["data"]){
    setBusy(true);
    try{await action({data});await library.refetch();await qc.invalidateQueries({queryKey:["spark-image-jobs"]});toast.success("Library updated");return true;}
    catch(e){toast.error(e instanceof Error?e.message:"Could not update library");return false;}
    finally{setBusy(false);}
  }
  return <section className="space-y-4 rounded-xl border bg-card p-5">
    <div><h2 className="text-xl font-semibold">Spark Model Manager</h2><p className="text-sm text-muted-foreground">Manage curated LoRAs and submit new model pages for compatibility, licensing and runtime review.</p></div>
    {library.isPending && <p>Loading library…</p>}
    {library.isError && <p className="text-destructive">Library unavailable. <Button variant="outline" onClick={()=>library.refetch()}>Retry</Button></p>}
    <div className="space-y-2">{library.data?.loras.map(l=><SparkLoraSetting key={l.id+":"+l.enabled+":"+l.strength} item={l} busy={busy} save={(enabled,strength)=>void update({action:"settings",id:l.id,enabled,strength})}/>)}</div>
    <form className="space-y-3 border-t pt-4" onSubmit={async e=>{e.preventDefault();if(await update({action:"submit",label,source_url:source,family,notes})){setLabel("");setSource("");setNotes("");}}}>
      <h3 className="font-semibold">Submit a new LoRA for review</h3>
      <Label htmlFor="lora-name">Name</Label><Input id="lora-name" required maxLength={120} value={label} onChange={e=>setLabel(e.target.value)}/>
      <Label htmlFor="lora-source">Public model page URL</Label><Input id="lora-source" type="url" required maxLength={1000} placeholder="https://huggingface.co/…" value={source} onChange={e=>setSource(e.target.value)}/>
      <Label htmlFor="lora-family">Architecture</Label><select id="lora-family" className="w-full rounded-md border bg-background p-2" value={family} onChange={e=>setFamily(e.target.value as typeof family)}><option value="sdxl">SDXL</option><option value="flux">FLUX (specify version below)</option><option value="qwen">Qwen (specify version below)</option></select>
      <Label htmlFor="lora-notes">Version, licence, trigger words and intended use</Label><Input id="lora-notes" maxLength={1000} value={notes} onChange={e=>setNotes(e.target.value)}/>
      <Button type="submit" disabled={busy}>Submit for review</Button>
      <p className="text-xs text-muted-foreground">Requests are saved, not automatically installed. New weights need to be verified before generation.</p>
    </form>
    <h3 className="font-semibold">Pending review</h3>
    {library.data?.candidates.map(c=><div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-2 text-sm"><div className="min-w-0"><p>{c.label} · {c.family}</p><p className="break-all text-xs text-muted-foreground">{c.source_url}</p><p className="text-xs">{c.notes}</p></div><Button variant="outline" size="sm" disabled={busy} onClick={()=>void update({action:"remove",id:c.id})}>Remove request</Button></div>)}
  </section>
}
function SparkLoraSetting({item,busy,save}:{item:{label:string;family:string;license:string;source:string;enabled:boolean;strength:number};busy:boolean;save:(enabled:boolean,strength:number)=>void}){
  const [enabled,setEnabled]=useState(item.enabled),[strength,setStrength]=useState(item.strength);
  return <div className="space-y-2 rounded border p-3 text-sm"><div className="flex flex-wrap justify-between gap-2"><strong>{item.label}</strong><span className="text-xs uppercase">{item.family}</span></div><p className="text-xs text-muted-foreground">{item.license} · <a href={item.source} target="_blank" rel="noreferrer">Source</a></p><label className="flex gap-2"><input type="checkbox" checked={enabled} onChange={e=>setEnabled(e.target.checked)}/>Enabled</label><label>Default strength {Math.round(strength*100)}%<input className="block w-full" type="range" min={0.1} max={1} step={0.05} value={strength} onChange={e=>setStrength(Number(e.target.value))}/></label><Button size="sm" variant="outline" disabled={busy||(enabled===item.enabled&&strength===item.strength)} onClick={()=>save(enabled,strength)}>Save</Button></div>
}
