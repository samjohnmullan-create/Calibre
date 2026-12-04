import {
  User, Crown, MapPin, Castle, Mountain, Landmark, Users, Shield, Sparkles, Leaf, Bug,
  Gem, Music, Swords, ScrollText, BookOpen, Lightbulb, Globe, Church, Flame, Languages, PawPrint, Sprout, Route, type LucideIcon,
} from "lucide-react";

export interface LoreTypeDef {
  key: string; label: string; category: string; icon: LucideIcon;
  props?: string[]; geographic?: boolean;
}

export const LORE_CATEGORIES = [
  "People", "Places", "Civilisations", "Organisations", "Religion", "Magic",
  "Ecology", "Objects", "History", "Stories", "Other",
] as const;

export const BUILTIN_TYPES: LoreTypeDef[] = [
  { key: "character", label: "Character", category: "People", icon: User, props: ["Species", "Age", "Title", "Motivation"] },
  { key: "ruler", label: "Ruler", category: "People", icon: Crown, props: ["Title", "Reign"] },
  { key: "species", label: "Species", category: "Ecology", icon: Bug, props: ["Classification", "Diet", "Lifespan", "Habitat"] },
  { key: "world", label: "World", category: "Places", icon: Globe, geographic: true },
  { key: "continent", label: "Continent", category: "Places", icon: Mountain, geographic: true },
  { key: "kingdom", label: "Kingdom / Country", category: "Places", icon: Crown, geographic: true, props: ["Government", "Capital", "Population", "Exports", "Imports", "Wealth"] },
  { key: "region", label: "Region", category: "Places", icon: MapPin, geographic: true, props: ["Climate", "Terrain", "Natural resources"] },
  { key: "settlement", label: "Town / City", category: "Places", icon: Castle, geographic: true, props: ["Population", "Settlement type", "Current status", "Exports", "Imports", "Wealth"] },
  { key: "landmark", label: "Landmark", category: "Places", icon: Landmark, geographic: true },
  { key: "road", label: "Road / Route", category: "Places", icon: Route, geographic: true },
  { key: "territory", label: "Territory", category: "Places", icon: Shield, geographic: true, props: ["Status"] },
  { key: "fauna", label: "Fauna / Creature", category: "Ecology", icon: PawPrint, props: ["Habitat", "Lifespan"] },
  { key: "flora", label: "Flora / Plant", category: "Ecology", icon: Sprout, props: ["Habitat", "Appearance"] },
  { key: "biome", label: "Biome", category: "Ecology", icon: Leaf, geographic: true, props: ["Climate", "Flora", "Resources"] },
  { key: "civilisation", label: "Civilisation / Culture", category: "Civilisations", icon: Users, props: ["Government", "Economy", "Language", "Values"] },
  { key: "language", label: "Language", category: "Civilisations", icon: Languages },
  { key: "faction", label: "Faction / House", category: "Organisations", icon: Shield, props: ["Leader", "Seat", "Goals", "Trade monopoly"] },
  { key: "deity", label: "Deity", category: "Religion", icon: Flame, props: ["Domain", "Symbol"] },
  { key: "religion", label: "Religion", category: "Religion", icon: Church, props: ["Tenets", "Clergy"] },
  { key: "magic", label: "Magic system", category: "Magic", icon: Sparkles, props: ["Source", "Cost", "Limitations"] },
  { key: "instrument", label: "Musical instrument", category: "Objects", icon: Music, props: ["Instrument family", "Timbre & dynamics", "Cultural origin"] },
  { key: "artefact", label: "Artefact", category: "Objects", icon: Gem, props: ["Owner", "Powers"] },
  { key: "event", label: "Event", category: "History", icon: Swords },
  { key: "story", label: "Story note", category: "Stories", icon: BookOpen },
  { key: "lore", label: "Lore", category: "Other", icon: ScrollText },
  { key: "idea", label: "Idea", category: "Other", icon: Lightbulb },
];

export function typeDef(key: string, custom: { key: string; label: string; category: string }[] = []): LoreTypeDef {
  return (
    BUILTIN_TYPES.find((t) => t.key === key) ??
    (custom.find((c) => c.key === key) && { ...custom.find((c) => c.key === key)!, icon: ScrollText }) ??
    { key, label: key, category: "Other", icon: ScrollText }
  );
}

export interface RelTypeDef { key: string; label: string; inverse: string }
export const REL_TYPES: RelTypeDef[] = [
  { key: "rules", label: "rules", inverse: "ruled by" },
  { key: "resides_in", label: "resides in", inverse: "home of" },
  { key: "born_in", label: "born in", inverse: "birthplace of" },
  { key: "member_of", label: "member of", inverse: "has member" },
  { key: "located_within", label: "located within", inverse: "contains" },
  { key: "capital_of", label: "capital of", inverse: "has capital" },
  { key: "leads", label: "leads", inverse: "led by" },
  { key: "speaks", label: "speaks", inverse: "spoken by" },
  { key: "follows_faith", label: "follows faith", inverse: "followed by" },
  { key: "practises_magic", label: "practises magic", inverse: "practised by" },
  { key: "homeland_of", label: "homeland of", inverse: "has homeland" },
  { key: "seat_of", label: "seat of", inverse: "has seat" },
  { key: "cultural_origin_of", label: "cultural origin of", inverse: "originated in" },
  { key: "featured_in", label: "featured in", inverse: "features" },
  { key: "set_in", label: "set in", inverse: "setting of" },
  { key: "account_of", label: "account of", inverse: "described in" },
  { key: "idea_for", label: "idea for", inverse: "has idea" },
  { key: "claims", label: "claims", inverse: "claimed by" },
  { key: "controls", label: "controls", inverse: "controlled by" },
  { key: "allied_with", label: "allied with", inverse: "allied with" },
  { key: "enemy_of", label: "enemy of", inverse: "enemy of" },
  { key: "parent_of", label: "parent of", inverse: "child of" },
  { key: "married_to", label: "married to", inverse: "married to" },
  { key: "sibling_of", label: "sibling of", inverse: "sibling of" },
  { key: "half_sibling_of", label: "half-sibling of", inverse: "half-sibling of" },
  { key: "adoptive_parent_of", label: "adoptive parent of", inverse: "adopted child of" },
  { key: "guardian_of", label: "guardian of", inverse: "ward of" },
  { key: "betrothed_to", label: "betrothed to", inverse: "betrothed to" },
  { key: "lover_of", label: "lover of", inverse: "lover of" },
  { key: "formerly_married_to", label: "formerly married to", inverse: "formerly married to" },
  { key: "descended_from", label: "descended from", inverse: "ancestor of" },
  { key: "friend_of", label: "friend of", inverse: "friend of" },
  { key: "rival_of", label: "rival of", inverse: "rival of" },
  { key: "mentor_of", label: "mentor of", inverse: "student of" },
  { key: "serves", label: "serves", inverse: "served by" },
  { key: "sworn_to", label: "sworn to", inverse: "holds the oath of" },
  { key: "employs", label: "employs", inverse: "employed by" },
  { key: "created", label: "created", inverse: "created by" },
  { key: "commissioned", label: "commissioned", inverse: "commissioned by" },
  { key: "crafted_in", label: "crafted in", inverse: "place of manufacture of" },
  { key: "architectural_tradition_of", label: "follows architectural tradition of", inverse: "architectural tradition used by" },
  { key: "seeks", label: "seeks", inverse: "sought by" },
  { key: "knows_secret_of", label: "knows a secret of", inverse: "secret known by" },
  { key: "participated_in", label: "participated in", inverse: "involved" },
  { key: "occurred_at", label: "occurred at", inverse: "site of" },
  { key: "worships", label: "worships", inverse: "worshipped by" },
  { key: "has_sacred_site", label: "has sacred site", inverse: "sacred to" },
  { key: "has_sacred_text", label: "has sacred text", inverse: "sacred text of" },
  { key: "has_myth", label: "has myth", inverse: "myth associated with" },
  { key: "branched_from", label: "branched from", inverse: "has offshoot" },
  { key: "patron_of", label: "patron of", inverse: "patron is" },
  { key: "feeds_on", label: "feeds on", inverse: "food for" },
  { key: "pollinates", label: "pollinates", inverse: "pollinated by" },
  { key: "disperses_seeds_of", label: "disperses seeds of", inverse: "seeds dispersed by" },
  { key: "competes_with", label: "competes with", inverse: "competes with" },
  { key: "symbiotic_with", label: "symbiotic with", inverse: "symbiotic with" },
  { key: "owns", label: "owns", inverse: "owned by" },
  { key: "inhabits", label: "inhabits", inverse: "inhabited by" },
  { key: "trades_with", label: "trades with", inverse: "trades with" },
  { key: "connects", label: "connects", inverse: "reached by" },
  { key: "supplies", label: "supplies", inverse: "supplied by" },
];
export function relLabel(key: string, incoming: boolean) {
  const d = REL_TYPES.find((r) => r.key === key);
  if (!d) return incoming ? `← ${key.replace(/_/g, " ")}` : key.replace(/_/g, " ");
  return incoming ? d.inverse : d.label;
}

export const MAP_SCALES = [
  { key: "world", label: "World atlas" }, { key: "continent", label: "Continent" },
  { key: "kingdom", label: "Kingdom / Country" }, { key: "region", label: "Region" },
  { key: "province", label: "Province" }, { key: "settlement", label: "Town / City" },
  { key: "district", label: "District" }, { key: "building", label: "Building / Site" },
  { key: "other", label: "Other" },
];

export const REALM_KINDS = ["universe", "plane", "celestial body", "world", "realm"];
