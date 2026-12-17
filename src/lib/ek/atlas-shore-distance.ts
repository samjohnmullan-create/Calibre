/** In-place distance to the nearest zero in thirds of a pixel. Seed only
 * within this image so neither a crop edge nor a stencil is a shoreline. */
export function shoreDistance(d: Uint8Array, width: number, height: number) {
  for(let y=0; y<height; y++) for(let x=0; x<width; x++) {
    const j=y*width+x;
    if(!d[j])continue;
    let v=x?Math.min(255,d[j-1]+3):255;
    if(y)v=Math.min(v,d[j-width]+3,x?d[j-width-1]+4:255,x+1<width?d[j-width+1]+4:255);
    d[j]=v;
  }
  for(let y=height-1; y>=0; y--) for(let x=width-1; x>=0; x--) {
    const j=y*width+x;
    if(!d[j])continue;
    let v=x+1<width?Math.min(d[j],d[j+1]+3):d[j];
    if(y+1<height)v=Math.min(v,d[j+width]+3,x?d[j+width-1]+4:255,x+1<width?d[j+width+1]+4:255);
    d[j]=v;
  }
  return d;
}
