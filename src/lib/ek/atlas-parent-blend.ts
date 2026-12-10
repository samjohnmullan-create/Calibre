const clamp=(n:number,a=0,b=1)=>Math.max(a,Math.min(b,n));
export function childEdgeAlpha(x:number,y:number,feather=.12){const d=Math.min(x,y,1-x,1-y),v=clamp(d/Math.max(.01,feather));return v*v*(3-2*v);}
/** Estimate a restrained colour shift using matched edge pixels only.
 * Reject large mismatches (e.g. coastline displacement) rather than
 * blending ocean colour into a land patch. */
export function edgeToneCorrection(parent:Uint8ClampedArray,child:Uint8ClampedArray,width:number,height:number):[number,number,number]{
 if(parent.length!==child.length||parent.length!==width*height*4||width<2||height<2)return [0,0,0];
 const delta:number[][]=[[],[],[]];
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const d=Math.min((x+.5)/width,(y+.5)/height,1-(x+.5)/width,1-(y+.5)/height);if(d>.15||d<.025)continue;
  const i=(y*width+x)*4;if(parent[i+3]<250||child[i+3]<250)continue;
  const diff=[0,1,2].map(c=>parent[i+c]-child[i+c]);
  if(diff.some(n=>Math.abs(n)>65))continue;
  diff.forEach((v,c)=>delta[c].push(v));
 }
 if(delta[0].length<12)return [0,0,0];
 return delta.map(a=>{a.sort((x,y)=>x-y);return clamp(a[Math.floor(a.length/2)],-25,25);}) as [number,number,number];
}
