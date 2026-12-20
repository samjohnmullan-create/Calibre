/** Group adjacent visible tiles into a single canvas to avoid fractional
 * seams when the map and the vector overlay share a CSS transform. */
export function visibleTileBounds(w:number,h:number,view:{x:number;y:number;k:number},width:number,height:number){
 const {x,y,k}=view;
 if(![w,h,x,y,k,width,height].every(Number.isFinite)||Math.min(w,h,k,width,height)<=0)return null;
 const step=512;
 const start=(p:number)=>Math.max(0,(Math.floor(-p/k/step)-1)*step);
 const end=(p:number,n:number,limit:number)=>Math.min(limit,(Math.ceil((n-p)/k/step)+1)*step);
 const left=start(x),top=start(y),right=end(x,width,w),bottom=end(y,height,h);
 const tw=right-left,th=bottom-top;
 if(tw<=0||th<=0||tw*th>Math.min(w*h*.75,6000000)||Math.max(tw,th)>8192)return null;
 return {left,top,width:tw,height:th};
}
