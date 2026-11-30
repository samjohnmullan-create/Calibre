/** Local extractive scan: select verbatim source passages, never invent facts.
 * This is a heuristic English-language relevance filter, not semantic summarisation.
 */
const VISUAL=/\b(?:appear(?:ance|s|ed)?|look(?:s|ed|ing)?|visually|anatom\w*|bod(?:y|ies|ily)|face|facial|cheek\w*|chin|jaw\w*|nose|snout|muzzle|mouth|lip\w*|teeth|fang\w*|tusk\w*|eyes?|iris|irises|pupil\w*|ears?|hair\w*|bald\w*|beard\w*|skin|complexion|fur|scale\w*|feather\w*|chitin|bark|pigment\w*|horn\w*|antler\w*|wing\w*|tail\w*|limb\w*|arms?|legs?|hand\w*|feet|foot|claw\w*|hoof|hooves|tentacle\w*|antenna\w*|height|weight|tall|short|slender|lithe|stocky|muscular|gaunt|broad|stature|build|proportion\w*|scar\w*|tattoo\w*|birthmark\w*|marking\w*|pierc\w*|colour\w*|color\w*|strip\w*|spot\w*|mottl\w*|glow\w*|lumin\w*|silver|golden|amber|violet|crimson|pale|dark|blue|green|red|white|black|brown|grey|gray|copper|bronze|ivory|transluc\w*|iridescen\w*|texture\w*|smooth|rough|wrinkl\w*|age(?:d|ing)?|elder\w*|adult|juvenile|child|infant|wear\w*|wore|worn|cloth\w*|garment\w*|outfit\w*|dress\w*|robe\w*|cloak\w*|armou?r\w*|jewell?\w*|weapon\w*|sword\w*|shield\w*|herald\w*|emblem\w*|symbol\w*|material\w*|metal\w*|stone|wood\w*|leather|silk|architecture|architectural|tower\w*|wall\w*|roof\w*|landscape|terrain|mountain\w*|river\w*|forest\w*|coast\w*|desert\w*|ocean\w*|flower\w*|petal\w*|leaf|leaves|root\w*|shape\w*|pattern\w*|silhouette|dimension\w*|size|length|width|cm|mm|metres?|meters?)\b/i;
export type LoreExtraction={sourceChars:number;retainedChars:number;passagesScanned:number;passagesRetained:number;mode:"full"|"extractive";text:string};
export const MAX_LORE_SCAN_CHARS=1_000_000;
export function extractVisualLore(text:string):LoreExtraction{
 if(text.length>MAX_LORE_SCAN_CHARS)throw new Error("This lore source is too large for the local visual scan. Split it into smaller linked entries.");
 // Split on paragraph/line or sentence endings; retain whole sentences and original wording.
 const passages=text.split(/\n+|(?<=[.!?])\s+/);
 const candidates=passages.map(p=>p.trim()).filter(Boolean);
 const selected=candidates.filter(p=>VISUAL.test(p));
 const distinct=[...new Set(selected)];
 const extracted=distinct.join("\n");
 return {sourceChars:text.length,retainedChars:extracted.length,passagesScanned:candidates.length,passagesRetained:distinct.length,mode:"extractive",text:extracted};
}
export function extractionStats(result:LoreExtraction){const {text,...stats}=result;return stats;}
/** Smaller connected-lore excerpt. Preserve complete matching passages in source order. */
export function boundedVisualLore(text:string,budget:number):LoreExtraction{
 if(text.length<=budget)return {sourceChars:text.length,retainedChars:text.length,passagesScanned:0,passagesRetained:0,mode:"full",text};
 const result=extractVisualLore(text);
 const parts=result.text.split("\n").filter(Boolean);
 let retained:string[]=[];let length=0;
 for(const p of parts){if(length+p.length+(retained.length?1:0)>budget)continue;retained.push(p);length+=p.length+(retained.length>1?1:0);}
 return {...result,text:retained.join("\n"),retainedChars:length,passagesRetained:retained.length};
}
