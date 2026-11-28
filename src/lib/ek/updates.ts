/** Public "What's new" log, newest first. Add an entry when a user-visible change ships. */
export type Update = { date: string; title: string; items: string[] };

export const UPDATES: Update[] = [
  { date: "27 November 2026", title: "Deeper sheets for every kind of lore", items: [
    "Characters and rulers gain foldable boxes for measurements and vitals (height, weight, apparent age, voice, scars), skills and capabilities, standing and means, and background and daily life. Every stat is descriptive, so write 185 cm or simply a head taller than most.",
    "Every other lore type has its own boxes too: size, threat and taming for creatures; botany and preparation for plants; people, defences, trade and justice for towns; crown, military, treasury and frontiers for realms; form, enchantments, bond and provenance for artefacts; plus boxes for magic, faiths, deities, factions, languages, events, places, worlds, stories and ideas.",
    "One box is ready on each sheet; add the others from the Add a box row. Fold a box and it stays folded on every entry, and hiding one keeps what you wrote.",
    "Characters still inherit typical facts such as height from a linked species until you write their own, and everything you add is available to Spark in the Writing Studio.",
  ] },
  { date: "27 November 2026", title: "A writing desk for authors and story directors", items: [
    "Fold the chapter list, details, outline and side desk away independently, or enter Focus mode. On phones, chapters, lore and ideas open in sheets.",
    "Star a chapter's featured characters alongside its point of view, build ordered scene beats and capture chapter ideas or unassigned book notes.",
    "Direct Spark with your story idea and creative freedom, or continue from your last paragraph. Both modes use the same lore, cast, notes and earlier-chapter context.",
    "Long prose shows an estimate and maximum coin hold before writing; unused coins return after settlement. Thinking and service costs are included. Stop any time and review the draft before inserting it.",
    "Review book outlines, scene beats, prose edits and continuity checks without overwriting your manuscript or adding unreviewed lore.",
  ] },
  { date: "27 November 2026", title: "Choose your Spark, keep your world's identity", items: [
    "Lite and Thinking choices sit beside Spark buttons, with the coin price shown before you generate. Your choice is remembered, and both modes receive the same lore, instructions and reference artwork. Seedream covers, portraits and landscape vistas remain 8 coins in either mode.",
    "Pages show a loading state while your world arrives, rather than flashing zero lore or zero maps. Failed loads offer a retry, and welcome-coin checks no longer hold up navigation.",
    "Slice a territory into Region 1 and Region 2, then name or link each piece while the original country or continent keeps its identity. Borders can be solid, dashed or dotted.",
    "Select a linked continent or country to ask Spark for reviewable state and region borders based on its lore, without cutting up the parent outline.",
    "More detailed coastline tracing for new Spark maps, and lighter page loading: only your chosen material theme's fonts are downloaded.",
    "New members start in dark Basalt & Magma. Welcome and First Flame emails match the forge, thank you for your support and invite your feedback by reply.",
  ] },
  { date: "26 November 2026", title: "Maps that know where things are", items: [
    "A lettered and numbered grid for every map: say “sector D4” at the table, see a place's square in its details and on its lore page, and see which squares of the wider map a zoomed-in map covers.",
    "Spark now reads continents by sight instead of by size, and can divide one landmass between continents that share it without touching the coastline. Countries and regions are trimmed to the land they sit on.",
    "Re-check continent links proposes corrections on maps that were matched wrongly, and Outline missing land traces coast that was missed.",
    "Biomes can be any kind of land you invent: give one a map colour and climate, or let Spark write the missing details from its lore for you to review.",
    "A live sky over your maps — clouds from afar, birds up close, and rain, snow, fog or ash by each region's climate. Switch it off any time from Grid and sky.",
  ] },
  { date: "18 November 2026", title: "Every lore page is its own", items: [
    "Lore pages are now type-specific dossiers with their own key facts, attributes and a clean reading view.",
    "Spark artwork matches what an entry is — dragons and beasts get creature art in a natural pose, never clothing; places, relics, events and more each get their own style.",
    "Smarter tags with world counts and suggestions; tap a tag to see everything that shares it.",
    "See where each entry appears: maps, chapters, history and mentions.",
    "Import world from the Worlds page now takes Word, Markdown and text documents.",
  ] },
  { date: "18 November 2026", title: "Faster pages and Word imports", items: [
    "Import Word (.docx) documents into lore notes and Smart Import.",
    "The sign-in page no longer jumps while the logo loads.",
    "World cards load their artwork more efficiently.",
  ] },
  { date: "17 November 2026", title: "Open to everyone", items: [
    "No invite code needed — sign up and get 50 welcome coins.",
    "AI assistants such as ChatGPT and Claude can read your worlds (read-only), including lore, maps, timelines and books.",
    "Sign in with Google, Apple or email.",
  ] },
  { date: "16 November 2026", title: "Learn as you go", items: [
    "A Field Guide drawer, a getting-started checklist and helpful tips on empty pages.",
    "Smart Import shows its coin price before running, based on document length.",
  ] },
  { date: "15 November 2026", title: "Roads, imports and setup", items: [
    "Roads are now lore entries with stops, distances and travel times.",
    "Import and export whole worlds as backups or Markdown.",
    "Choose which sections your project uses and turn them on later.",
  ] },
  { date: "14 November 2026", title: "Collaboration and secrets", items: [
    "Invite editors and viewers to your world.",
    "Hide lore and map markers from viewers; click map pins to read lore in place.",
    "Each lore type now has its own specific fields.",
  ] },
];
