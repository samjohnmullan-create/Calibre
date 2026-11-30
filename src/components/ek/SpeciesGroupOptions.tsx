import { SPECIES_GROUP_KINDS, type RaceProfile } from "@/lib/ek/species-races";

export function SpeciesGroupOptions({ profiles }: { profiles: RaceProfile[] }) {
  return <>{SPECIES_GROUP_KINDS.map(kind => {
    const matches = profiles.filter(profile => (profile.kind ?? "lineage") === kind.value)
      .sort((a, b) => a.name.localeCompare(b.name));
    return matches.length > 0 && <optgroup key={kind.value} label={kind.plural}>
      {matches.map(profile => <option key={profile.id} value={profile.id}>{profile.name}</option>)}
    </optgroup>;
  })}</>;
}
