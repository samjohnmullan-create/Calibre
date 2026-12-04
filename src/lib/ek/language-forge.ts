import {z} from "zod";
import {loreFact,setLoreFact} from "./visual-lore";
import type {Property} from "./api";
export const lexemeSchema=z.object({word:z.string().trim().min(1).max(100).regex(/^[^=\r\n]+$/u),meaning:z.string().trim().min(1).max(400).regex(/^[^\r\n]+$/u)}).strict();
export type Lexeme=z.infer<typeof lexemeSchema>;
export const lexiconSuggestions=z.object({words:z.array(lexemeSchema).max(12)}).strict();
export const normalizeWord=(s:string)=>s.normalize("NFKC").trim().toLowerCase();
export function readLexicon(properties:unknown){
 return loreFact(properties,"Lexicon").split(/\r?\n/).flatMap((line,index)=>{const at=line.indexOf("=");if(at<1)return [];const r=lexemeSchema.safeParse({word:line.slice(0,at),meaning:line.slice(at+1)});return r.success?[{...r.data,index}]:[];});
}
export function appendLexicon(properties:Property[],words:readonly Lexeme[]):Property[]{
 const raw=loreFact(properties,"Lexicon"),seen=new Set(readLexicon(properties).map(w=>normalizeWord(w.word)));
 const additions:string[]=[];
 for(const word of words){const w=lexemeSchema.parse(word),key=normalizeWord(w.word);if(seen.has(key))throw new Error("Already recorded: "+w.word);seen.add(key);additions.push(w.word+" = "+w.meaning);}
 if(!additions.length)return properties;
 const next=raw+(raw&&!raw.endsWith("\n")?"\n":"")+additions.join("\n");
 if(next.length>100000)throw new Error("Dictionary too large.");
 return setLoreFact(properties,"Lexicon",next);
}
export function lookupGlossary(properties:unknown,query:string){const terms=normalizeWord(query).split(/\s+/).filter(Boolean);return readLexicon(properties).filter(w=>terms.every(t=>normalizeWord(w.word+" "+w.meaning).includes(t)));}
export function literalGloss(properties:unknown,phrase:string){const words=readLexicon(properties);return (phrase.match(/[^\s]+/gu)??[]).slice(0,80).map(token=>({token,matches:words.filter(w=>normalizeWord(w.word)===normalizeWord(token)).map(w=>w.meaning)}));}
