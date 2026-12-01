import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { useLoreIndex, useRelationships, type Property } from "@/lib/ek/api";
import { BODY_FORMS, BODY_FORM_KEY, bodyForm, dossierFor, vitals, type EntryShape } from "@/lib/ek/archetypes";
import { BLUEPRINTS, propValue, setProp } from "@/lib/ek/blueprints";
import { CULTURE_SECTIONS, traitValues } from "@/lib/ek/culture";
import { cultureSectionIds, selected, traitGroupsFor } from "@/lib/ek/traits";
import { BIOME_KEYS } from "@/lib/ek/climate";
import { RESOURCES, resourcesOf } from "@/lib/ek/economy";
import { ancestry } from "@/lib/ek/graph";
import { typeDef } from "@/lib/ek/lore-types";
import { cn } from "@/lib/utils";

/** Lore › Category › containing places… › this entry. Containers come from live "located within" relationships. */
export function EntryBreadcrumbs({ projectId, entryId, type, name }: { projectId: string; entryId: string; type: string; name: string }) {
  const { data: rels = [] } = useRelationships(projectId);
  const { data: lore = [] } = useLoreIndex(projectId);
  const T = typeDef(type);
  const chain = ancestry(entryId, rels).map((id) => lore.find((e) => e.id === id)).filter((e): e is NonNullable<typeof e> => !!e).reverse();
  return (
    <nav aria-label="Breadcrumb" className="min-w-0">
      <ol className="flex min-w-0 flex-wrap items-center gap-1 text-sm text-muted-foreground">
        {type === "species" ?
          <li><Link to="/p/$projectId/species" params={{ projectId }} search={{}} className="hover:text-foreground">Species</Link></li> : <>
            <li><Link to="/p/$projectId/lore" params={{ projectId }} className="hover:text-foreground">Lore</Link></li>
            <li aria-hidden><ChevronRight className="h-3.5 w-3.5" /></li>
            <li><Link to="/p/$projectId/lore" params={{ projectId }} search={{ cat: T.category }} className="hover:text-foreground">{T.category}</Link></li>
          </>}
        {chain.map((e) => <li key={e.id} className="contents"><span aria-hidden><ChevronRight className="h-3.5 w-3.5" /></span><Link to="/p/$projectId/lore/$entryId" params={{ projectId, entryId: e.id }} className="max-w-40 truncate hover:text-foreground">{e.name}</Link></li>)}
        <li aria-hidden><ChevronRight className="h-3.5 w-3.5" /></li>
        <li aria-current="page" className="max-w-48 truncate text-foreground">{name || "Untitled"}</li>
      </ol>
    </nav>
  );
}

/** The dossier's at-a-glance strip: only facts that are filled in, in the order that matters for this type. */
export function DossierVitals({ entry, label, years }: { entry: EntryShape; label: string; years?: string | null }) {
  const facts = vitals(entry, label);
  if (!facts.length && !years) return <p className="mt-3 text-sm text-muted-foreground">Fill in the details below and the key facts of this {label.toLowerCase()} appear here.</p>;
  return (
    <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
      {years && <div className="rounded-md border bg-card/70 px-3 py-2"><dt className="text-[11px] uppercase tracking-wide text-muted-foreground">{typeDef(entry.type).category === "History" ? "When" : "Active"}</dt><dd className="mt-0.5 break-words text-sm">{years}</dd></div>}
      {facts.map((f) => <div key={f.key} className="min-w-0 rounded-md border bg-card/70 px-3 py-2"><dt className="truncate text-[11px] uppercase tracking-wide text-muted-foreground">{f.key}</dt><dd className="mt-0.5 break-words text-sm">{f.value}</dd></div>)}
    </dl>
  );
}

/** "What is it?" — the body form that decides attributes and how Spark draws it. */
export function BodyFormPicker({ entry, properties, onChange }: { entry: EntryShape; properties: Property[]; onChange: (p: Property[]) => void }) {
  const chosen = propValue(properties, BODY_FORM_KEY);
  const current = bodyForm({ ...entry, properties: chosen ? properties : entry.properties });
  const forms = BODY_FORMS.filter((f) => !(entry.type === "fauna" && f.id === "Humanoid"));
  return (
    <section aria-label="Body form" className="rounded-xl border bg-card p-5">
      <p className="eyebrow">What is it?</p>
      <h2 className="font-display text-2xl">Body form</h2>
      <p className="mt-1 text-sm text-muted-foreground">Decides the attributes on this page and how Spark draws it — only humanoids get figures and clothing.{!chosen && ` Guessed as ${current} — pick one to confirm.`}</p>
      <div role="radiogroup" aria-label="Body form" className="mt-3 flex flex-wrap gap-1.5">
        {forms.map((f) => { const on = current === f.id; return (
          <button key={f.id} type="button" role="radio" aria-checked={on} title={f.hint} onClick={() => onChange(setProp(properties, BODY_FORM_KEY, f.id))}
            className={cn("rounded-full border px-3 py-1 text-xs transition", on ? "border-primary bg-primary/15 text-foreground" : "text-muted-foreground hover:border-primary", on && !chosen && "border-dashed")}>{f.id}</button>); })}
      </div>
    </section>
  );
}

/** Jump links to the page's sections (in-page scrolling only). */
export function EntrySection({ id, title, children, hidden = false }: { id?: string; title: string; children: ReactNode; hidden?: boolean }) {
  return (
    <details id={id} data-entry-section hidden={hidden} className={cn("group/entry scroll-mt-20 rounded-lg border bg-card",hidden&&"hidden")}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm font-medium hover:bg-accent/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        <span>{title}</span>
        <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open/entry:rotate-90" />
      </summary>
      <div className="min-w-0 border-t p-3 sm:p-4">{children}</div>
    </details>
  );
}

function revealEntrySection(id: string): HTMLElement | null {
  const target = document.getElementById(id);
  const disclosure = target?.closest<HTMLDetailsElement>("details[data-entry-section]");
  if (disclosure) disclosure.open = true;
  return disclosure ?? target;
}

export function SectionNav({ items }: { items: { id: string; label: string }[] }) {
  useEffect(() => {
    function revealHash() {
      const id = window.location.hash.slice(1);
      if (!id) return;
      const target = revealEntrySection(id);
      if (target) requestAnimationFrame(() => target.scrollIntoView({ block: "start" }));
    }
    revealHash();
    window.addEventListener("hashchange", revealHash);
    return () => window.removeEventListener("hashchange", revealHash);
  }, []);

  return (
    <nav aria-label="On this page" className="-mx-5 mt-5 flex gap-1.5 overflow-x-auto px-5 pb-1">
      {items.map(item => <a key={item.id} href={`#${item.id}`} onClick={event => {
        if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) revealEntrySection(item.id)?.scrollIntoView({ block: "start" });
      }} className="shrink-0 rounded-full border px-3 py-1 text-xs text-muted-foreground transition hover:border-primary hover:text-foreground">{item.label}</a>)}
    </nav>
  );
}

/** Every filled-in fact, grouped the way the edit page groups them — for reader mode. */
export function ReaderFacts({ entry, properties, templateKeys, looseKeys }: { entry: EntryShape; properties: Property[]; templateKeys: string[]; looseKeys: string[] }) {
  const shape = { ...entry, properties };
  const groups: { title: string; rows: [string, string][] }[] = [];
  const bp = templateKeys.map((k) => [k, propValue(properties, k)] as [string, string]).filter(([, v]) => v);
  if (bp.length) groups.push({ title: BLUEPRINTS[entry.type]?.title ?? typeDef(entry.type).label, rows: bp });
  const traits = traitGroupsFor(shape).map((g) => [g.label, selected(properties, g.key).join(", ")] as [string, string]).filter(([, v]) => v);
  if (traits.length) groups.push({ title: "Attributes", rows: traits });
  const sections = cultureSectionIds(shape);
  for (const s of CULTURE_SECTIONS.filter((x) => sections.includes(x.id))) {
    const rows = s.fields.map((f) => [f.label, traitValues(properties, f.key).join(", ")] as [string, string]).filter(([, v]) => v);
    if (rows.length) groups.push({ title: s.label, rows });
  }
  // The map colour is a drawing instruction, not a fact for readers.
  if (entry.type === "biome") { const rows = Object.values(BIOME_KEYS).filter((k) => k !== BIOME_KEYS.color).map((k) => [k, propValue(properties, k)] as [string, string]).filter(([, v]) => v); if (rows.length) groups.push({ title: "Biome", rows }); }
  const res = resourcesOf(properties).map((id) => RESOURCES.find((r) => r.id === id)?.label ?? id);
  if (res.length) groups.push({ title: "Trade & resources", rows: [["Goods", res.join(", ")]] });
  const own = looseKeys.map((k) => [k, propValue(properties, k)] as [string, string]).filter(([k, v]) => k && v);
  if (own.length) groups.push({ title: "Other details", rows: own });
  if (!groups.length) return null;
  return (
    <div className="space-y-2">
      {groups.map((g) => <EntrySection key={g.title} title={g.title}>
        <dl className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2">{g.rows.map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-xs text-muted-foreground">{k}</dt><dd className="mt-0.5 whitespace-pre-line break-words text-sm">{v}</dd></div>)}</dl>
      </EntrySection>)}
    </div>
  );
}

export { dossierFor };
