import {z} from "zod";
import {parseCell,cellRect,type MapGrid} from "./map-grid";
import type {Pt} from "./geometry";
const point=z.object({x:z.number().min(0).max(1),y:z.number().min(0).max(1),cell:z.string().max(4)}).strict();
export const terrainReadSchema=z.object({lowlandM:z.number().min(0).max(2000),peaks:z.array(point.extend({m:z.number().min(0).max(9000),r:z.number().min(.005).max(.5),name:z.string().max(60)})).max(80),ridges:z.array(z.object({pts:z.array(point).min(2).max(40),m:z.number().min(0).max(9000),w:z.number().min(.005).max(.3)})).max(40),plateaus:z.array(z.object({pts:z.array(point).min(3).max(40),m:z.number().min(0).max(6000)})).max(30),notes:z.string().max(500)}).strict();
export type TerrainRead=z.infer<typeof terrainReadSchema>;
/** Reject contradictory positions instead of teleporting an anchor to a guessed cell centre. */
export function checkedTerrainPoint(grid:MapGrid,p:{x:number;y:number;cell:string}):Pt|null{
 if(!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.y<0||p.x>1||p.y>1)return null;
 const cell=parseCell(grid,p.cell);if(!cell)return null;const r=cellRect(grid,cell),marginX=.12/grid.cols,marginY=.12/grid.rows;
 if(p.x<r.x0-marginX||p.x>r.x1+marginX||p.y<r.y0-marginY||p.y>r.y1+marginY)return null;
 return [p.x,p.y];
}
export function reconcileTerrainRead(raw:TerrainRead,grid:MapGrid){
 const v=terrainReadSchema.parse(raw);let rejected=0;
 const peaks=v.peaks.flatMap(p=>{const at=checkedTerrainPoint(grid,p);if(!at){rejected++;return [];}return [{x:at[0],y:at[1],m:p.m,r:p.r,name:p.name}];});
 const shape=<T extends {pts:TerrainRead["ridges"][number]["pts"]}>(g:T)=>{const pts=g.pts.map(p=>checkedTerrainPoint(grid,p));if(pts.some(p=>!p)){rejected++;return [];}return [{...g,pts:pts as Pt[]}];};
 const ridges=v.ridges.flatMap(shape),plateaus=v.plateaus.flatMap(shape);
 return {model:{lowlandM:v.lowlandM,peaks,ridges,plateaus,notes:v.notes},rejected};
}
