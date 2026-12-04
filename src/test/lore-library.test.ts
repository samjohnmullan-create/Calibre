import {describe,it,expect} from "vitest";
import {filterLoreLibrary,pageOf,DEFAULT_LORE_FILTERS} from "@/lib/ek/lore-library";
const row=(id:string,name:string,type="character",props:unknown=[])=>({id,name,type,summary:"",tags:[],properties:props,is_favorite:false,is_secret:false,updated_at:"2026-01-01"});
describe("lore library filtering and bounded card rendering",()=>{
 it("filters by canon, secret and favourites without changing the source list",()=>{const a=[row("a","A"),{...row("b","B","character",[{key:"_canon_status",value:"draft"}]),is_secret:true,is_favorite:true}];expect(filterLoreLibrary(a,{...DEFAULT_LORE_FILTERS,canon:"draft",secret:"secret",favourite:true},t=>t).map(e=>e.id)).toEqual(["b"]);expect(a).toHaveLength(2);});
 it("supports multiple words, tags and stable name ordering",()=>{const a=[row("b","Zebra"),{...row("a","Ancient castle","place"),tags:["stone"]}];expect(filterLoreLibrary(a,{...DEFAULT_LORE_FILTERS,query:"castle stone"},t=>t)[0].id).toBe("a");expect(filterLoreLibrary(a,{...DEFAULT_LORE_FILTERS,sort:"name"},t=>t)[0].id).toBe("a");});
 it("bounds rendered cards and clamps a stale page after filtering",()=>{const a=Array.from({length:100},(_,i)=>i);expect(pageOf(a,0).items).toHaveLength(24);expect(pageOf(a,999).items).toHaveLength(4);expect(pageOf([],4)).toMatchObject({page:0,start:0,end:0,count:1});});
});
