import { useEffect, useState, type ReactNode } from "react";
import { SpeciesQuestionnaire } from "@/components/ek/SpeciesQuestionnaire";
import { SpeciesRaceManager, TraitVisibility } from "@/components/ek/SpeciesRaceManager";
import { EntrySection } from "@/components/ek/WorkspaceSections";
import { SPECIES_TABS, SPECIES_QUESTION_GROUPS, type SpeciesTab } from "@/components/ek/SpeciesTabs";
import type { Property } from "@/lib/ek/api";

export function SpeciesCreator({ tab, properties, onChange, readOnly = false, references, scientificView }: {
  tab: SpeciesTab;
  properties: Property[];
  onChange: (properties: Property[]) => void;
  readOnly?: boolean;
  references: ReactNode;
  scientificView: ReactNode;
}) {
  // Mount on first visit, then retain editors (including local rule drafts and reference work).
  const [visited, setVisited] = useState<SpeciesTab[]>([tab]);
  useEffect(() => { setVisited(old => old.includes(tab) ? old : [...old, tab]); }, [tab]);
  return <section className="min-w-0" aria-label="Species editor">
    {SPECIES_TABS.filter(item => item.id === tab || visited.includes(item.id)).map(item => {
      const ids = SPECIES_QUESTION_GROUPS[item.id];
      return <div key={item.id} hidden={item.id !== tab} className={item.id === tab ? "min-w-0 space-y-3" : "hidden"}>
        {ids && <SpeciesQuestionnaire properties={properties} onChange={onChange} readOnly={readOnly} sectionIds={ids} />}
        {item.id === "biology" && <TraitVisibility properties={properties} onChange={onChange} readOnly={readOnly} />}
        {item.id === "lineages" && <SpeciesRaceManager properties={properties} onChange={onChange} readOnly={readOnly} />}
        {item.id === "visual" && <EntrySection id="species-references" title="Biological reference sheets & library">{references}</EntrySection>}
        {item.id === "anatomy" && <EntrySection id="species-science" title="Scientific illustrations & anatomy plates">{scientificView}</EntrySection>}
      </div>;
    })}
  </section>;
}
