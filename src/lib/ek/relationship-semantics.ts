/** Explicit directional relationships introduced by the lore audit.
 * Existing edges remain valid; only newly defined semantics are constrained. */
const persons=["character","ruler"] as const;
const societies=["civilisation","faction","kingdom"] as const;
const speakers=[...persons,...societies,"species"] as const;
const places=["world","continent","kingdom","region","territory","settlement","landmark","biome"] as const;
const believers=[...persons,...societies] as const;
export const TYPED_RELATIONSHIPS:Record<string,{source:readonly string[];target:readonly string[]}>={
 capital_of:{source:["settlement"],target:["kingdom"]},
 leads:{source:persons,target:["faction","civilisation"]},
 speaks:{source:speakers,target:["language"]},
 follows_faith:{source:believers,target:["religion"]},
 practises_magic:{source:believers,target:["magic"]},
 homeland_of:{source:places,target:["civilisation"]},
 seat_of:{source:["settlement","landmark"],target:[...persons,"faction","civilisation"]},
 cultural_origin_of:{source:[...places,"civilisation"],target:["instrument","artefact"]},
 featured_in:{source:persons,target:["story"]},
 set_in:{source:["story"],target:places},
 account_of:{source:["lore"],target:["event","story"]},
 idea_for:{source:["idea"],target:["character","ruler","species","world","continent","kingdom","region","settlement","landmark","road","territory","fauna","flora","biome","civilisation","language","faction","deity","religion","magic","instrument","artefact","event","story","lore","idea"]},
};
