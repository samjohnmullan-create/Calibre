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

/** Edit the original parsed row in place; preserve unparsed text and other rows. */
export function editLexeme(properties:Property[],index:number,value:Lexeme|null,expected:Lexeme):Property[]{
 const raw=loreFact(properties,"Lexicon"),lines=raw.split(/\r?\n/),row=readLexicon(properties).find(w=>w.index===index);
 if(!row||row.word!==expected.word||row.meaning!==expected.meaning)throw Error("This dictionary row changed. Reopen it.");
 if(value===null)lines.splice(index,1);
 else{
  const next=lexemeSchema.parse(value);
  if(readLexicon(properties).some(w=>w.index!==index&&normalizeWord(w.word)===normalizeWord(next.word)))throw Error("Already recorded: "+next.word);
  lines[index]=next.word+" = "+next.meaning;
 }
 const next=lines.join(raw.includes("\r\n")?"\r\n":"\n");
 if(next.length>100000)throw Error("Dictionary too large.");
 return setLoreFact(properties,"Lexicon",next);
}
export function unparsedLexiconLines(properties:unknown){
 const known=new Set(readLexicon(properties).map(r=>r.index));
 return loreFact(properties,"Lexicon").split(/\r?\n/).filter((line,i)=>line.trim()&&!known.has(i));
}
