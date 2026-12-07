/** Canonical and historical species link keys. Shared without importing editors. */
export const SPECIES_LINK_KEY = "_species_entry_id";
export const LEGACY_DEEP_SPECIES_KEY = "_deep_dive_species";

/** PostgREST's contains() treats JS arrays as PostgreSQL arrays. JSONB needs a JSON string. */
export function speciesMemberContainment(entryId:string):string {
  return JSON.stringify([{key:SPECIES_LINK_KEY,value:entryId}]);
}
