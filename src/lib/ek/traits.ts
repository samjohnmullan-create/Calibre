import type { Property } from "./api";
import { isCreature, isSapient, type EntryShape } from "./archetypes";
// Checkbox trait groups per lore type. Values are comma lists in canonical lore properties,
// so maps, search and Spark read the same facts. Harvest groups feed the map economy.
// `tags` groups turn chosen options into suggested tags (minus the everyday `plain` ones).
export interface TraitGroup { key: string; label: string; hint: string; options: string[]; economy?: boolean; tags?: boolean; plain?: string[] }

export const TRAIT_GROUPS: Record<string, TraitGroup[]> = {
  fauna: [
    { key: "Diet", label: "Diet", hint: "What it eats", options: ["Herbivore", "Carnivore", "Omnivore", "Insectivore", "Scavenger", "Filter feeder", "Lithivore (eats stone)", "Manaivore (feeds on magic)"] },
    { key: "Size", label: "Size", hint: "Compared with a person", tags: true, plain: ["Small", "Human-sized", "Large"], options: ["Tiny", "Small", "Human-sized", "Large", "Huge", "Colossal"] },
    { key: "Covering", label: "Hide & covering", hint: "What its body is clad in", options: ["Scales", "Fur", "Feathers", "Chitin", "Thick hide", "Bare skin", "Slime", "Bark", "Stone", "Ethereal"] },
    { key: "Limbs", label: "Limbs & wings", hint: "How its body is built", options: ["Four legs", "Two legs", "Six legs", "Many legs", "Wings", "Fins", "Tentacles", "Legless", "Many heads"] },
    { key: "Natural weapons", label: "Natural weapons", hint: "What it fights with", options: ["Claws", "Fangs", "Horns", "Talons", "Tusks", "Tail spikes", "Venomous sting", "Crushing coils", "Barbed tongue"] },
    { key: "Breath & element", label: "Breath & element", hint: "Elemental power, if any", tags: true, plain: ["None"], options: ["None", "Fire", "Frost", "Lightning", "Acid", "Poison gas", "Shadow", "Radiant", "Storm"] },
    { key: "Senses", label: "Senses", hint: "How it finds prey", options: ["Keen sight", "Darkvision", "Scent tracking", "Tremorsense", "Echolocation", "Blindsight", "Senses magic", "Heat sight"] },
    { key: "Temperament", label: "Temperament & threat", hint: "How it meets travellers", tags: true, plain: ["Docile", "Skittish", "Curious"], options: ["Docile", "Skittish", "Curious", "Territorial", "Aggressive", "Apex predator", "Pack hunter", "Ambush hunter"] },
    { key: "Intelligence", label: "Intelligence", hint: "How it thinks", tags: true, plain: ["Animal"], options: ["Animal", "Cunning", "Sapient", "Ancient & wise"] },
    { key: "Habits", label: "Habits", hint: "When and how it lives", options: ["Diurnal", "Nocturnal", "Crepuscular", "Hibernates", "Migratory", "Solitary", "Herd / flock", "Burrowing", "Arboreal"] },
    { key: "Movement", label: "Movement", hint: "Where it can go", tags: true, plain: ["Walks"], options: ["Walks", "Flies", "Swims", "Amphibious", "Climbs", "Burrows", "Glides"] },
    { key: "Biology", label: "Biology", hint: "Body and defences", options: ["Warm-blooded", "Cold-blooded", "Venomous", "Poisonous to eat", "Armoured hide", "Camouflaged", "Bioluminescent", "Regenerates"] },
    { key: "Domestication", label: "Domestication & use", hint: "Its place among people", options: ["Wild", "Tamed", "Domesticated", "Livestock", "Mount", "Pack animal", "Companion", "War beast", "Hunted for sport"] },
    { key: "Magic", label: "Magic", hint: "Arcane nature", tags: true, plain: ["Mundane"], options: ["Mundane", "Magically attuned", "Magic-resistant", "Summoned", "Spirit-touched", "Shapeshifter"] },
    { key: "Rarity", label: "Rarity", hint: "How often it is seen", tags: true, plain: ["Common", "Uncommon"], options: ["Common", "Uncommon", "Rare", "Legendary", "Endangered", "Extinct"] },
    { key: "Harvested resources", label: "Map resource categories", hint: "Trade categories shown on the map’s Economy view. Detailed component properties belong in Harvestable materials.", economy: true, options: ["Pelts", "Game meat", "Leather", "Scales", "Bone", "Ivory", "Feathers", "Venom", "Milk", "Wool", "Silk", "Fish"] },
    { key: "Habitat", label: "Habitat", hint: "Where it naturally lives — feeds map filters", options: ["Forest", "Mountains", "Wetlands", "River / lake", "Ocean", "Coastal", "Desert", "Tundra", "Plains", "Underground", "Caves", "Urban", "Farmland", "Sky"] },
  ],
  flora: [
    { key: "Growth form", label: "Growth form", hint: "What it looks like", tags: true, options: ["Herb", "Grass", "Flower", "Shrub", "Tree", "Great tree", "Vine", "Fungus", "Moss / lichen", "Aquatic", "Cactus / succulent", "Carnivorous plant"] },
    { key: "Effects", label: "Properties & effects", hint: "What it does to people", tags: true, options: ["Edible", "Medicinal", "Toxic", "Deadly", "Hallucinogenic", "Sedative", "Stimulant", "Paralysing", "Antidote", "Aphrodisiac", "Flammable"] },
    { key: "Lifecycle", label: "Lifecycle & season", hint: "When it grows", options: ["Annual", "Perennial", "Evergreen", "Deciduous", "Spring bloom", "Summer bloom", "Autumn harvest", "Winter bloom", "Blooms once a century", "Blooms at night"] },
    { key: "Growing conditions", label: "Growing conditions", hint: "Where it thrives", options: ["Full sun", "Shade", "Wetland", "Arid", "Alpine", "Coastal", "Underground", "Frost-hardy", "Needs magic-rich soil"] },
    { key: "Magic", label: "Magic", hint: "Arcane nature", tags: true, plain: ["Mundane"], options: ["Mundane", "Magical reagent", "Glows", "Sentient", "Moves", "Wards against spirits", "Grows from graves"] },
    { key: "Cultivation", label: "Cultivation", hint: "Its place among people", options: ["Wild only", "Foraged", "Cultivated", "Staple crop", "Sacred", "Forbidden", "Invasive"] },
    { key: "Rarity", label: "Rarity", hint: "How often it is found", tags: true, plain: ["Common", "Uncommon"], options: ["Common", "Uncommon", "Rare", "Legendary", "Endangered", "Extinct"] },
    { key: "Harvested goods", label: "Harvested goods", hint: "Shown on the map's Economy view where it grows", economy: true, options: ["Timber", "Grain", "Herbs", "Berries", "Fruit", "Spices", "Resin", "Dyes", "Fibre", "Grapes", "Tea / leaves", "Oil"] },
    { key: "Habitat", label: "Habitat", hint: "Where it naturally grows — feeds map filters", options: ["Forest", "Mountains", "Wetlands", "River / lake", "Ocean", "Coastal", "Desert", "Tundra", "Plains", "Underground", "Caves", "Gardens", "Farmland"] },
  ],
  artefact: [
    { key: "Item kind", label: "Item kind", hint: "What it is", tags: true, options: ["Weapon", "Armour", "Shield", "Ring", "Amulet", "Crown / regalia", "Staff / wand", "Tome / scroll", "Orb", "Vessel", "Instrument", "Key", "Mask", "Tool", "Banner"] },
    { key: "Attunement", label: "Attunement", hint: "Who can wield it", options: ["Anyone", "Requires attunement", "Bonded to a bloodline", "Chooses its bearer", "Only the worthy", "Cursed to its bearer"] },
    { key: "Rarity", label: "Rarity", hint: "How many like it exist", tags: true, plain: ["Common", "Uncommon"], options: ["Common", "Uncommon", "Rare", "Very rare", "Legendary", "Unique", "Lost"] },
    { key: "Materials", label: "Materials", hint: "What it is made of", options: ["Steel", "Star-iron", "Silver", "Gold", "Bronze", "Bone", "Wood", "Crystal", "Obsidian", "Dragonscale", "Leather", "Glass", "Living matter"] },
    { key: "Enchantment", label: "Enchantment", hint: "Its magic", tags: true, plain: ["Mundane"], options: ["Mundane", "Blessed", "Cursed", "Sentient", "Bound spirit", "Elemental", "Blood-bound", "Wild magic"] },
    { key: "Condition", label: "Condition", hint: "State it is in now", options: ["Pristine", "Worn", "Damaged", "Shattered", "Reforged", "Incomplete", "Corrupted"] },
  ],
  deity: [
    { key: "Divine rank", label: "Divine rank", hint: "Standing among the powers", tags: true, options: ["Primordial", "Greater god", "Lesser god", "Demigod", "Saint / ascended", "Spirit", "Dead god"] },
    { key: "Domain", label: "Domain", hint: "What they govern", tags: true, options: ["War", "Harvest", "Sea", "Death", "Life", "Knowledge", "Trickery", "Storms", "Sun", "Moon", "Forge", "Love", "Nature", "Fate", "Travel"] },
    { key: "Disposition", label: "Disposition", hint: "How they treat mortals", tags: true, options: ["Benevolent", "Stern", "Capricious", "Indifferent", "Wrathful", "Malevolent"] },
    { key: "Manifestation", label: "Manifestation", hint: "How they appear — shapes the Spark avatar", options: ["Humanoid avatar", "Beast form", "Celestial light", "Elemental force", "Faceless", "Many forms", "Never seen"] },
    { key: "Worship", label: "Worship", hint: "How they are revered", options: ["State religion", "Temple cult", "Mystery cult", "Folk faith", "Forbidden", "Forgotten"] },
  ],
  magic: [
    { key: "Source", label: "Source", hint: "Where the power comes from", options: ["Inborn gift", "Study & formulae", "Divine favour", "Pact with a power", "Nature & spirits", "Artefacts & focuses", "The land itself", "Bloodline"] },
    { key: "Cost", label: "Cost", hint: "What casting takes", options: ["Fatigue", "Lifespan", "Memories", "Rare components", "Blood", "Sanity", "A favour owed", "Nothing visible"] },
    { key: "Hardness", label: "Hardness", hint: "How strict its rules are", options: ["Soft & mysterious", "Partly defined", "Rule-bound", "Hard & systematic"] },
    { key: "Prevalence", label: "Prevalence", hint: "How common practitioners are", tags: true, plain: ["Uncommon", "Common"], options: ["Unknown", "Rare", "Uncommon", "Common", "Universal"] },
    { key: "Practitioners", label: "Practitioners", hint: "Who wields it", options: ["Born mages", "Trained scholars", "Priests", "Witches", "Bards", "Warlocks", "Druids", "Anyone with a focus"] },
    { key: "Manifestations", label: "Manifestations", hint: "What it looks like when cast", tags: true, options: ["Light", "Fire", "Runes", "Song", "Shadow", "Weather", "Healing", "Summoning", "Illusion", "Transmutation", "Necromancy"] },
  ],
  religion: [
    { key: "Structure", label: "Structure", hint: "What they believe in", tags: true, options: ["Monotheistic", "Pantheon", "Dualistic", "Animist", "Ancestor worship", "Philosophy", "Mystery cult"] },
    { key: "Organisation", label: "Organisation", hint: "How the faithful gather", options: ["Central church", "Many temples", "Wandering preachers", "Secret cells", "Household rites", "Monasteries"] },
    { key: "Standing", label: "Standing", hint: "Its place in society", tags: true, plain: ["Majority", "Minority"], options: ["State faith", "Majority", "Minority", "Persecuted", "Outlawed", "Dying", "Revival"] },
    { key: "Practices", label: "Practices", hint: "What worship looks like", options: ["Prayer", "Sacrifice", "Pilgrimage", "Fasting", "Meditation", "Ecstatic dance", "Oracles", "Martyrdom", "Feasts"] },
  ],
  faction: [
    { key: "Faction kind", label: "Kind of group", hint: "What sort of faction", tags: true, options: ["Noble house", "Guild", "Religious order", "Knightly order", "Cult", "Criminal syndicate", "Mercenary company", "Secret society", "Rebel movement", "Trading company", "Academy", "Tribe / clan"] },
    { key: "Reach", label: "Reach", hint: "How far its power runs", options: ["Local", "Regional", "Kingdom-wide", "Continental", "Worldwide", "Otherworldly"] },
    { key: "Methods", label: "Methods", hint: "How it gets its way", options: ["Diplomacy", "Trade", "Force", "Espionage", "Faith", "Magic", "Blackmail", "Charity", "Law"] },
    { key: "Faction standing", label: "Standing", hint: "Its fortunes now", tags: true, plain: ["Dominant"], options: ["Rising", "Dominant", "Declining", "Hidden", "Outlawed", "Destroyed"] },
  ],
  settlement: [
    { key: "Character", label: "Character", hint: "How it feels to walk its streets", tags: true, options: ["Bustling", "Sleepy", "Fortified", "Prosperous", "Decaying", "Lawless", "Holy", "Scholarly", "Industrious", "Cosmopolitan"] },
    { key: "Built from", label: "Built from", hint: "Its materials — shapes the Spark vignette", options: ["Timber", "Stone", "Brick", "Marble", "Living trees", "Carved cliffs", "Ice", "Bone", "Stilts over water", "Floating", "Underground"] },
  ],
  event: [
    { key: "Scale", label: "Scale", hint: "How far it was felt", tags: true, plain: ["Local", "Personal"], options: ["Personal", "Local", "Regional", "Kingdom-wide", "World-shaking"] },
    { key: "Outcome", label: "Outcome", hint: "How it ended", options: ["Victory", "Defeat", "Stalemate", "Pyrrhic victory", "Treaty", "Catastrophe", "Unresolved"] },
    { key: "Remembered as", label: "Remembered as", hint: "How people speak of it now", tags: true, options: ["Celebrated", "Mourned", "Forbidden", "Forgotten", "Disputed", "Mythologised"] },
  ],
  language: [
    { key: "Status", label: "Status", hint: "Who still uses it", tags: true, plain: ["Living"], options: ["Living", "Trade tongue", "Sacred", "Scholarly", "Dying", "Dead", "Secret"] },
    { key: "Tone", label: "Tone", hint: "How it sounds to outsiders", options: ["Melodic", "Guttural", "Clipped", "Tonal", "Clicking", "Whispered", "Harsh", "Lilting"] },
    { key: "Spoken by", label: "Spoken by", hint: "Which classes use it", options: ["Common folk", "Nobility", "Clergy", "Scholars", "Merchants", "Soldiers", "Spirits"] },
  ],
  story: [
    { key: "Note kind", label: "Kind of note", hint: "What this note is", tags: true, options: ["Plot thread", "Scene idea", "Character arc", "Mystery", "Hook", "Twist", "Theme", "Open question"] },
    { key: "Story status", label: "Status", hint: "Where it stands", options: ["Idea", "Planned", "Drafted", "Resolved", "Abandoned"] },
  ],
  lore: [
    { key: "Lore status", label: "Status in the world", hint: "How true it is", tags: true, plain: ["Canon"], options: ["Canon", "Rumour", "Myth", "Propaganda", "Disputed", "Forbidden knowledge"] },
  ],
  idea: [
    { key: "Idea status", label: "Status", hint: "What happens next", options: ["Spark", "Exploring", "Adopted", "Parked", "Rejected"] },
  ],
};

/** Body-only groups for creature characters and rulers — personality stays in their own blueprint. */
const ANATOMY = ["Size", "Covering", "Limbs", "Natural weapons", "Breath & element", "Senses", "Movement", "Biology", "Magic"];

/** The checkbox groups this entry shows: creature-bodied species and civilisations share fauna traits, creature people get anatomy only. */
export function traitGroupsFor(entry: Pick<EntryShape, "name" | "type" | "summary" | "properties">): TraitGroup[] {
  if (entry.type === "species" && isCreature(entry)) return TRAIT_GROUPS.fauna;
  if (["character", "ruler"].includes(entry.type) && isCreature(entry)) return TRAIT_GROUPS.fauna.filter((g) => ANATOMY.includes(g.key));
  if (entry.type === "civilisation" && isCreature(entry)) return TRAIT_GROUPS.fauna.filter((g) => [...ANATOMY, "Diet"].includes(g.key));
  return TRAIT_GROUPS[entry.type] ?? [];
}
/** Culture sections a species, people or person shows: all for humanoids, society/magic/advancement for sapient creature peoples. */
export function cultureSectionIds(entry: Pick<EntryShape, "name" | "type" | "summary" | "properties">): string[] {
  const all = ["appearance", "hair", "eyes", "body", "skin", "diet", "society", "magic", "advancement"];
  if (!["species", "civilisation", "character"].includes(entry.type)) return [];
  if (!isCreature(entry)) return all;
  const props = Array.isArray(entry.properties) ? (entry.properties as Property[]) : [];
  return entry.type !== "character" && (entry.type === "civilisation" || isSapient(props)) ? ["society", "magic", "advancement"] : [];
}

const CUSTOM = "trait:";
/** Saved world-template entries for custom checkbox options: `trait:<group>:<option>`. */
export const isTraitTemplate = (s: string) => s.startsWith(CUSTOM);
export const traitTemplate = (group: string, option: string) => `${CUSTOM}${group}:${option.trim()}`;
export function savedOptions(saved: string[], group: string): string[] {
  const p = `${CUSTOM}${group}:`;
  return saved.filter((s) => s.startsWith(p)).map((s) => s.slice(p.length)).filter(Boolean);
}

export const traitKeys = (entry: Pick<EntryShape, "name" | "type" | "summary" | "properties">) => traitGroupsFor(entry).map((g) => g.key);

const split = (v: string) => v.split(",").map((s) => s.trim()).filter(Boolean);
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export function selected(props: Property[], group: string): string[] {
  return split(props.find((p) => same(p.key, group))?.value ?? "");
}

/** Toggle one option in a group, keeping other values and properties untouched. Empty groups are removed. */
export function toggleTrait(props: Property[], group: string, option: string): Property[] {
  const cur = selected(props, group);
  const next = cur.some((c) => same(c, option)) ? cur.filter((c) => !same(c, option)) : [...cur, option.trim()];
  const i = props.findIndex((p) => same(p.key, group));
  if (!next.length) return props.filter((_, j) => j !== i);
  const prop = { key: group, value: next.join(", ") };
  return i >= 0 ? props.map((p, j) => (j === i ? prop : p)) : [...props, prop];
}

/** Options to render: presets, then world-saved custom ones, then anything already on the entry. */
export function groupOptions(g: TraitGroup, props: Property[], saved: string[]): string[] {
  const out: string[] = [];
  for (const o of [...g.options, ...savedOptions(saved, g.key), ...selected(props, g.key)]) if (!out.some((x) => same(x, o))) out.push(o);
  return out;
}
