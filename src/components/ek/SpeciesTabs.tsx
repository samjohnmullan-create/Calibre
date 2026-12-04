import { cn } from "@/lib/utils";

export const SPECIES_TABS = [
  { id: "overview", label: "Overview", description: "Classification, origins and the species story" },
  { id: "biology", label: "Biology & genetics", description: "Reproduction, lifecycle, inherited variation and character traits" },
  { id: "anatomy", label: "Anatomy & cadaver", description: "Body structure, coverings, scientific plates and specimens" },
  { id: "ecology", label: "Ecology", description: "Habitats, climate, predators and ecological relationships" },
  { id: "lineages", label: "Races & subspecies", description: "Inherited differences and permitted group overrides" },
  { id: "physiology", label: "Physiology", description: "Metabolism, survival, vulnerabilities and natural abilities" },
  { id: "visual", label: "Visual laboratory", description: "Cover artwork, references, generation context and saved images" },
  { id: "connected", label: "Connected lore", description: "Behaviour, culture, relationships and appearances" },
] as const;
export type SpeciesTab = typeof SPECIES_TABS[number]["id"];

// Each questionnaire section belongs to exactly one workspace; stored property keys are unchanged.
export const SPECIES_QUESTION_GROUPS: Partial<Record<SpeciesTab, readonly string[]>> = {
  overview: ["classification"],
  biology: ["reproduction", "lifecycle"],
  anatomy: ["anatomy", "reproductive-anatomy", "covering", "face"],
  ecology: ["ecology"],
  physiology: ["physiology", "abilities"],
  connected: ["psychology", "culture"],
};

export const SPECIES_SECTION_TABS: Record<string, SpeciesTab> = {
  "species-editor": "overview", "species-inheritance": "biology", "body-form": "anatomy",
  "species-science": "anatomy", "specimen-catalogue": "anatomy", "ecology-forge": "ecology",
  "cultural-dossier": "connected", "connections": "connected", "appears": "connected",
  "story": "overview", "details": "overview", "attributes": "overview", "entry-tags": "overview",
  "own-fields": "overview", "active-period": "connected", "revisions": "connected",
  "deep-dive": "connected", "cover-artwork": "visual", "species-references": "visual",
  "generation-intelligence": "visual", "map-token": "visual", "gallery": "visual",
  "music-forge": "visual", "sound-forge": "visual", "heraldry": "visual",
  "figure-wardrobe": "visual", "smart-wardrobe": "visual",
};

export function speciesToolTab(section: "references" | "science"): SpeciesTab {
  return section === "references" ? "visual" : "anatomy";
}

export function SpeciesTabs({ value, onChange }: { value: SpeciesTab; onChange: (tab: SpeciesTab) => void }) {
  const current = SPECIES_TABS.find(tab => tab.id === value) ?? SPECIES_TABS[0];
  return <div className="mt-4 space-y-2">
    <label className="block text-xs font-medium text-muted-foreground lg:hidden">Species workspace
      <select aria-label="Species workspace" value={current.id} onChange={event => {
        const tab = SPECIES_TABS.find(item => item.id === event.target.value);
        if (tab) onChange(tab.id);
      }} className="mt-1 min-h-12 w-full rounded-lg border bg-card px-3 text-sm text-foreground">
        {SPECIES_TABS.map(tab => <option key={tab.id} value={tab.id}>{tab.label}</option>)}
      </select>
    </label>
    <nav aria-label="Species workspace" className="hidden gap-1.5 lg:grid lg:grid-cols-4 2xl:grid-cols-8">
      {SPECIES_TABS.map(tab => <button key={tab.id} type="button" aria-pressed={current.id === tab.id}
        onClick={() => onChange(tab.id)} className={cn("min-h-12 min-w-0 break-words rounded-lg border px-2 py-2 text-center text-xs font-medium transition sm:text-sm", current.id === tab.id ? "border-primary bg-primary/10 text-primary" : "bg-card text-muted-foreground hover:border-primary/50 hover:text-foreground")}>{tab.label}</button>)}
    </nav>
    <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1 rounded-lg border bg-card/60 px-3 py-2">
      <h2 className="font-display text-lg">{current.label}</h2>
      <p className="text-xs text-muted-foreground">{current.description}</p>
    </div>
  </div>;
}
