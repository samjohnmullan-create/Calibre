/** Public roadmap copy. Edit here only; stages are directions, never release dates or "live" claims. */
export type RoadmapTag = "experience" | "sharing" | "community" | "lore" | "studios";
export const ROADMAP_TAGS: { key: RoadmapTag | "all"; label: string }[] = [
  { key: "all", label: "Everything" }, { key: "experience", label: "Experience" }, { key: "sharing", label: "Sharing" },
  { key: "community", label: "Community" }, { key: "lore", label: "Connected lore" }, { key: "studios", label: "Creation studios" },
];
export type RoadmapItem = { title: string; text: string; tag: RoadmapTag; link?: string };
export type RoadmapEra = { step: string; status: string; title: string; intro: string; items: RoadmapItem[] };
export const ROADMAP_UPDATED = "27 November 2026";
export const ROADMAP: RoadmapEra[] = [
  { step: "01", status: "Prioritised first", title: "The Foundation", intro: "Make creating feel effortless from the very first spark.", items: [
    { title: "Smarter first steps", text: "Guided world setup, helpful templates and quicker creation.", tag: "experience" },
    { title: "Mobile & editor polish", text: "A cleaner experience for lore, maps and manuscripts.", tag: "experience" },
    { title: "An adaptable writing desk", text: "Keep refining collapsible chapters, cast, outlines and ideas, with lore-aware prose drafts the writer directs and reviews.", tag: "studios" },
    { title: "The First Flame", text: "The first 50 eligible founders earn a numbered badge.", tag: "community", link: "/#founding-50" },
    { title: "Explore a demo world", text: "See real maps, characters and lore before signing up.", tag: "experience" },
    { title: "Roadmap & suggestions", text: "See the plan and help guide what comes next.", tag: "community" },
  ] },
  { step: "02", status: "Coming next", title: "Open Worlds", intro: "Give every creator a world worth sharing.", items: [
    { title: "Lore Share", text: "Publish individual entries while keeping private lore private.", tag: "sharing" },
    { title: "World Portals", text: "Beautiful, explorable public spaces for your creations.", tag: "sharing" },
    { title: "Creator discovery", text: "Find worlds by genre, theme and imagination.", tag: "community" },
    { title: "Better connections", text: "Follow the threads between characters, places and stories.", tag: "lore" },
    { title: "Public sharing controls", text: "Choose what readers can discover and what stays secret.", tag: "sharing" },
  ] },
  { step: "03", status: "On the horizon", title: "Creator's Guild", intro: "Build, celebrate and learn alongside other creators.", items: [
    { title: "Hall of Legends", text: "Earn collectible achievements for meaningful milestones.", tag: "community" },
    { title: "Guilds & challenges", text: "Join prompts, challenges and creator circles.", tag: "community" },
    { title: "Herbalist & Alchemist", text: "Invent plants, ingredients and potions linked to your lore.", tag: "studios" },
    { title: "Cadaver & Bestiary", text: "Explore fictional anatomy, creatures and ecosystems.", tag: "studios" },
    { title: "Civilisations & magic", text: "Shape cultures, beliefs, factions and world rules.", tag: "studios" },
  ] },
  { step: "04", status: "Future vision", title: "Living Universe", intro: "Let your worlds remember, evolve and reveal their secrets.", items: [
    { title: "Time Lens", text: "Explore your setting across different eras and histories.", tag: "lore" },
    { title: "Canon Keeper", text: "Find contradictions before they become plot holes.", tag: "lore" },
    { title: "Web of Consequences", text: "Trace how events affect people and places.", tag: "lore" },
    { title: "Secrets & rumours", text: "Build conflicting beliefs and hidden truths.", tag: "lore" },
    { title: "Multiverse & planes", text: "Connect worlds, alternate histories and dimensions.", tag: "lore" },
  ] },
];
