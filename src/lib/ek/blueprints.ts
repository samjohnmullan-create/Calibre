import type { Property } from "./api";
import {INSTRUMENT_FIELDS} from "./instrument-forge";
// Guided field sets per lore type. Values live in canonical lore properties.
export interface BlueprintField { key: string; hint: string; long?: boolean }
export const BLUEPRINTS: Record<string, { title: string; fields: BlueprintField[] }> = {
  magic: { title: "Magic system", fields: [
    { key: "Source", hint: "Where does the power come from?" }, { key: "Cost", hint: "What does using it take from the caster?" },
    { key: "Limitations", hint: "What can it never do?", long: true }, { key: "Schools", hint: "Branches or disciplines" },
    { key: "Who can use it", hint: "Born, trained, chosen…" }, { key: "Taboos", hint: "Forbidden practices" },
    { key: "Spells & abilities", hint: "One per line", long: true },
  ] },
  religion: { title: "Faith", fields: [
    { key: "Tenets", hint: "Core beliefs", long: true }, { key: "Clergy", hint: "Ranks and orders" },
    { key: "Holy symbol", hint: "Sigil or relic" }, { key: "Rituals", hint: "Rites and observances", long: true },
    { key: "Sacred days", hint: "Festivals and fasts" }, { key: "Afterlife", hint: "What awaits the faithful" }, { key: "Heresies", hint: "Splinters and schisms" },
  ] },
  deity: { title: "Deity", fields: [
    { key: "Domain", hint: "What they govern" }, { key: "Symbol", hint: "Holy sign" }, { key: "Aspect", hint: "How they appear" },
    { key: "Commandments", hint: "What they demand", long: true }, { key: "Rivals", hint: "Opposing powers" },
  ] },
  settlement: { title: "Town / city", fields: [
    { key: "Settlement tier", hint: "Hamlet, market town, walled city, metropolis, outpost" }, { key: "Population", hint: "Rough headcount — also sizes the generated town map" },
    { key: "Architectural style", hint: "Building shapes, rooflines and influences used in Atlas" }, { key: "Built from", hint: "Local building materials, such as slate or red sandstone" },
    { key: "Settlement width (km)", hint: "Built-up width, e.g. 1.5. Overrides population and tier on Atlas maps." },
    { key: "Population density (people/km²)", hint: "Optional. Atlas estimates 2,500 people per km² when only population is known." },
    { key: "Strategic position", hint: "River ford, deepwater bay, mountain pass, crossroads" }, { key: "Defensive terrain", hint: "Hilltop, island moat, canyon mouth, open plain" },
    { key: "Connected routes", hint: "Roads, rivers and sea lanes in and out", long: true },
    { key: "Governance", hint: "Mayor, castellan, guild council" }, { key: "Defences", hint: "Walls, gates, garrison, wards" },
    { key: "Districts", hint: "Harbour, temple ward, artisan row, slums", long: true }, { key: "Demographics", hint: "Peoples and classes who live here" },
    { key: "Guilds & trade", hint: "Merchant houses, markets, black market" }, { key: "Law & crime", hint: "Watch, courts, thieves' guilds" },
    { key: "Local cuisine", hint: "What they eat and drink" }, { key: "Notable locations", hint: "Inns, taverns, temples, shops", long: true },
  ] },
  region: { title: "Region", fields: [
    { key: "Topography", hint: "Glacial valleys, ravines, plateaus, wetlands" }, { key: "Elevation", hint: "Lowland basin, highland, peaks to 3,000 m" },
    { key: "Natural boundaries", hint: "Rivers, ridges and coasts that border it", long: true },
    { key: "Climate & weather hazards", hint: "Blizzards, monsoons, sulphur mists, rain shadow" },
    { key: "Travel & passability", hint: "Passes, bogs, guides needed, best season to cross" },
    { key: "Natural resources", hint: "Unmined veins, old timber, wild herbs, peat" },
    { key: "Wildlife & dangers", hint: "Predators, bandits, sinkholes, cursed ground", long: true },
    { key: "Inhabitants", hint: "Nomad clans, rangers, hermits" }, { key: "Natural landmarks", hint: "Peaks, springs, groves, caves within it" },
    { key: "Folklore", hint: "Haunted peaks, lost expeditions, local superstitions", long: true },
  ] },
  kingdom: { title: "Kingdom / realm", fields: [
    { key: "Government", hint: "Feudal monarchy, magocracy, merchant republic" }, { key: "Capital", hint: "Seat of the crown" },
    { key: "Ruling dynasty", hint: "Current sovereign and house" }, { key: "Succession", hint: "Bloodline, election, trial — and any disputes" },
    { key: "Borders & frontiers", hint: "Neighbours, contested borderlands, natural barriers", long: true },
    { key: "Choke points & forts", hint: "Passes and strongholds that guard the realm" }, { key: "Provinces", hint: "Duchies, marches, provincial seats", long: true },
    { key: "Military", hint: "Army, fleet, knightly orders" }, { key: "Currency & taxes", hint: "Coin names, treasury, levies" },
    { key: "Population", hint: "Rough headcount of the realm" }, { key: "Wealth", hint: "Rich in silver, bankrupt, owed to the guilds" },
    { key: "Law & order", hint: "Courts, serfdom, trial by combat" }, { key: "Foreign relations", hint: "Allies, vassals, old enemies", long: true },
  ] },
  continent: { title: "Continent", fields: [
    { key: "Major landforms", hint: "Mountain spines, great rivers, deserts", long: true }, { key: "Climate bands", hint: "Frozen north, temperate heart, tropical south" },
    { key: "Coasts & seas", hint: "Bordering oceans, straits, island chains" }, { key: "Realms", hint: "Nations that share it" }, { key: "Origins", hint: "Myth or geology of how it formed" },
  ] },
  territory: { title: "Territory", fields: [
    { key: "Status", hint: "Held, contested, occupied, lawless" }, { key: "Controlled by", hint: "Current holder" }, { key: "Claimants", hint: "Who else wants it" },
    { key: "Front line", hint: "Where control is disputed on the map" }, { key: "Strategic value", hint: "Why it matters" },
  ] },
  landmark: { title: "Landmark / site", fields: [
    { key: "Site type", hint: "Ruin, monument, grove, dungeon, natural wonder" }, { key: "Setting", hint: "Atop a peak, in a cenote, behind a waterfall" },
    { key: "Access", hint: "Distance from the nearest road or refuge, how to reach it" }, { key: "Visibility", hint: "Seen for leagues, or hidden under canopy" },
    { key: "Origin & builders", hint: "Precursors, a fallen empire, a god's strike" }, { key: "Condition", hint: "Pristine, crumbling, flooded, overgrown" },
    { key: "Aura", hint: "Wild magic, dead magic, whispers, time slips" }, { key: "Guardians & inhabitants", hint: "Golems, spirits, a monster's den" },
    { key: "Hazards & wards", hint: "Traps, glyphs, collapsing halls" }, { key: "Rumoured treasures", hint: "What is said to lie within", long: true },
  ] },
  character: { title: "Character", fields: [
    { key: "Species", hint: "Their people or kind — link a species entry" }, { key: "Age", hint: "Years lived, or how old they look" }, { key: "Title", hint: "How they are known" },
    { key: "Occupation", hint: "Sellsword, archmage, spymaster" }, { key: "Allegiance", hint: "Who commands their loyalty" },
    { key: "Home", hint: "Where they live or were born" }, { key: "Whereabouts", hint: "Where they are now in the story" },
    { key: "Desire", hint: "What drives them", long: true }, { key: "Flaw & fear", hint: "What could undo them" },
    { key: "Secrets", hint: "Hidden lineage, debts, pacts", long: true }, { key: "Signature gear", hint: "Distinctive gear used or carried; link legal ownership in Linked lore" },
    { key: "Mannerisms & speech", hint: "Accent, tics, favourite sayings" },
  ] },
  ruler: { title: "Ruler", fields: [
    { key: "Titles & styles", hint: "How they must be addressed" }, { key: "Realm", hint: "What they rule" }, { key: "Seat", hint: "Throne city or fortress" },
    { key: "Accession", hint: "How and when they took power" }, { key: "Court & council", hint: "Chancellor, spymaster, champion", long: true },
    { key: "Public standing", hint: "Beloved, feared, despised by the barons" }, { key: "Regalia", hint: "Crown, sceptre, seal" },
    { key: "Reign", hint: "Years on the throne" }, { key: "Rivals & pretenders", hint: "Usurpers, exiled kin", long: true },
  ] },
  instrument: { title: "Musical instrument", fields: INSTRUMENT_FIELDS.map(field=>({...field})) },
  artefact: { title: "Artefact", fields: [
    { key: "Form & materials", hint: "Star-iron blade, wyrmbone amulet" }, { key: "Maker & forging", hint: "Who made it, when, at what price", long: true },
    { key: "Powers", hint: "What it grants", long: true }, { key: "Attunement", hint: "Who can wield it" }, { key: "Curse or toll", hint: "What it takes from the bearer" },
    { key: "Sentience", hint: "Voice, will, desires" }, { key: "Current whereabouts", hint: "Treasury, lost, shattered into shards" },
  ] },
  road: { title: "Road / Route", fields: [
    { key: "Route kind", hint: "King's road, cart track, mountain pass, sea lane" }, { key: "Surface & condition", hint: "Paved, rutted, washed out, overgrown" },
    { key: "Built by", hint: "Who made or maintains it" }, { key: "Tolls & checkpoints", hint: "Who charges what, and where" },
    { key: "Waystations & inns", hint: "Places to rest along the way", long: true }, { key: "Hazards", hint: "Bandits, floods, beasts, weather", long: true },
    { key: "Traffic & cargo", hint: "Who travels it and what they carry" }, { key: "Seasonal access", hint: "Snowed in, monsoon mud, open all year" },
    { key: "Legends of the road", hint: "Ghosts, shrines, famous journeys", long: true },
  ] },
  event: { title: "Event", fields: [
    { key: "Event kind", hint: "Battle, siege, treaty, cataclysm, coronation" }, { key: "Location", hint: "Where it happened — link a place" },
    { key: "Sides", hint: "Belligerents, mediators, allies", long: true }, { key: "Causes", hint: "What set it in motion", long: true },
    { key: "Turning point", hint: "The decisive moment" }, { key: "Casualties & losses", hint: "Lives, places, champions" },
    { key: "Aftermath", hint: "Shifted borders, treaties, curses, songs", long: true },
  ] },
  faction: { title: "Faction / House", fields: [
    { key: "Leader", hint: "Current head" }, { key: "Seat", hint: "Seat of power" }, { key: "Motto", hint: "Words or oath" },
    { key: "Goals", hint: "What they want", long: true }, { key: "Ranks", hint: "Internal hierarchy" }, { key: "Resources", hint: "Wealth, soldiers, secrets" },
  ] },
  language: { title: "Language", fields: [
    { key: "Speakers", hint: "Who speaks it" }, { key: "Script", hint: "Alphabet or runes" }, { key: "Sounds", hint: "Phonology notes" },
    { key: "Grammar notes", hint: "Word order, quirks", long: true }, { key: "Lexicon", hint: "word = meaning, one per line", long: true }, { key: "Registers & dialects", hint: "Formal, everyday, regional or ritual speech", long: true },
  ] },
  species: { title: "Species", fields: [
    { key: "Classification", hint: "Elder race, beast-folk, dragonkind, fey…" }, { key: "Homeland", hint: "Where they first arose or live now" },
    { key: "Habitat", hint: "Mountains, deep forest, open sea, the Underdark" }, { key: "Lifespan", hint: "How long they live and how they age" },
    { key: "Population & range", hint: "How many, and how far they spread" }, { key: "Origins", hint: "Creation myth or true history", long: true },
    { key: "Abilities", hint: "Gifts and limits of their kind", long: true }, { key: "Relations with other peoples", hint: "Allies, rivals, prey, protectors", long: true },
    { key: "Notable members", hint: "Heroes, tyrants, legends" },
  ] },
  fauna: { title: "Creature", fields: [
    { key: "Habitat", hint: "Where it lives — link regions and biomes" }, { key: "Lifespan", hint: "How long it lives" },
    { key: "Lair & territory", hint: "Cave hoard, reed nest, range of a hundred leagues" }, { key: "Hunting & feeding", hint: "How it stalks, grazes or lures", long: true },
    { key: "Life cycle", hint: "Eggs, broods, moults, metamorphosis" }, { key: "Weaknesses", hint: "Silver, sunlight, its own true name" },
    { key: "Signs & tracks", hint: "Scorched trees, shed scales, a smell of copper" }, { key: "Legends & sightings", hint: "Famous encounters and tales", long: true },
  ] },
  flora: { title: "Plant", fields: [
    { key: "Appearance", hint: "Colour, scent, size, what makes it recognisable" }, { key: "Habitat", hint: "Where it grows — link regions and biomes" },
    { key: "Uses", hint: "Medicine, dye, poison, food, ritual", long: true }, { key: "Harvest & preparation", hint: "When to pick it, how to brew or dry it" },
    { key: "Dangers", hint: "Thorns, spores, deadly lookalikes" }, { key: "Folklore", hint: "Sayings, superstitions and songs", long: true },
  ] },
  civilisation: { title: "Civilisation", fields: [
    { key: "Homeland", hint: "Where they live — link a region or kingdom" }, { key: "Government", hint: "Clan moot, theocracy, merchant council" },
    { key: "Economy", hint: "Herding, trade, mining, raiding" }, { key: "Language", hint: "Tongues they speak — link a language" },
    { key: "Values", hint: "What they prize above all" }, { key: "Origins", hint: "How they came to be", long: true },
    { key: "Neighbours & rivals", hint: "Who they trade, marry or war with", long: true }, { key: "Notable figures", hint: "Heroes, founders, prophets" }, { key: "Architecture & materials", hint: "Settlement design, construction and decorative traditions", long: true }, { key: "Education & crafts", hint: "Apprenticeship, literacy and skills", long: true }, { key: "Trade & exchange", hint: "Currency, barter, trade routes, imports and exports", long: true }, { key: "Ceremonies & calendar", hint: "Life milestones, festivals and observances", long: true },
  ] },
  world: { title: "World", fields: [
    { key: "Cosmology", hint: "Shape of the world and what lies beyond", long: true }, { key: "Suns & moons", hint: "Lights in the sky and their cycles" },
    { key: "Ages & eras", hint: "The great ages of history" }, { key: "Planes & realms beyond", hint: "Heavens, hells, the spirit world" },
    { key: "Magic in the world", hint: "How magic flows through everything" }, { key: "Peoples", hint: "Who lives here" },
    { key: "Great mysteries", hint: "Questions nobody can answer", long: true },
  ] },
  story: { title: "Story note", fields: [
    { key: "Premise", hint: "What happens, in a sentence or two", long: true }, { key: "Stakes", hint: "What is lost if it goes wrong" },
    { key: "Characters involved", hint: "Who it concerns — link them" }, { key: "Where it happens", hint: "Link places" },
    { key: "Open questions", hint: "What you still need to decide", long: true },
  ] },
  lore: { title: "Lore fragment", fields: [
    { key: "Source", hint: "Who tells it — a book, a song, a witness" }, { key: "Reliability", hint: "Trustworthy, biased, half-remembered" },
    { key: "Who believes it", hint: "Peoples, faiths or factions" }, { key: "Hidden truth", hint: "What really happened (keep it secret)", long: true },
  ] },
  idea: { title: "Idea", fields: [
    { key: "The idea", hint: "Write it down before it fades", long: true }, { key: "Could connect to", hint: "Entries it might touch" }, { key: "Next step", hint: "What to do with it" },
  ] },
};

/** Fields an entry should show: built-in blueprint first, then the world's saved template, deduplicated. */
export function templateFields(type: string, saved: string[] = []): string[] {
  const base = BLUEPRINTS[type]?.fields.map((f) => f.key) ?? [];
  return [...new Set([...base, ...saved.map((s) => s.trim()).filter((s) => s && !s.startsWith("trait:"))])];
}
export function propValue(props: Property[], key: string) { return props.find((p) => p.key === key)?.value ?? ""; }
/** Set one property, adding it if missing and removing it when cleared. Never touches other keys. */
export function setProp(props: Property[], key: string, value: string): Property[] {
  const has = props.some((p) => p.key === key);
  if (!value) return props.filter((p) => p.key !== key);
  return has ? props.map((p) => (p.key === key ? { ...p, value } : p)) : [...props, { key, value }];
}
