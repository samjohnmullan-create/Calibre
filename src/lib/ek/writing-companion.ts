import {z} from "zod";
import {budgetContext} from "./world-context";
export const companionFocus=z.enum(["brainstorm","chapter","character","plot","revision"]);
export const companionTurn=z.object({role:z.enum(["author","spark"]),text:z.string().trim().min(1).max(5000)}).strict();
export type CompanionTurn=z.infer<typeof companionTurn>;
export const companionInput=z.object({projectId:z.string().uuid(),bookId:z.string().uuid(),chapterId:z.string().uuid().optional(),focus:companionFocus,message:z.string().trim().min(1).max(2000),history:z.array(companionTurn).max(8),loreIds:z.array(z.string().uuid()).max(30).refine(a=>new Set(a).size===a.length)}).strict();
export const companionOutput=z.object({reply:z.string().trim().min(1).max(5000),ideas:z.array(z.string().trim().min(1).max(2000)).max(5)}).strict();
export function companionHistory(turns:readonly CompanionTurn[]){return budgetContext([...turns].slice(-8).reverse(),8000).reverse();}
export function companionArchive(projectId:string,bookId:string,turns:readonly CompanionTurn[]){return {version:1,projectId,bookId,turns:turns.slice(-40).map(t=>companionTurn.parse(t))};}
export function selectedIdeaText(idea:string){return z.string().trim().min(1).max(2000).parse(idea);}
