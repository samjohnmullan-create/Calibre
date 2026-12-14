import type {WorldPlan} from "../world-plan";
import {biomeArtworkEdgeOverlay} from "../atlas-biome-blend";

/** Native-resolution preview; use the original luminance/detail rather than
 * blurring the map. Exact land/lake clips protect the water. */
export async function blendSavedBiomeArtwork(image:HTMLImageElement,plan:WorldPlan){
 const width=image.naturalWidth,height=image.naturalHeight;
 if(!plan.landmasses?.length||!plan.biomes.length||width<64||height<32||width>8192||height>4096||width*height>17000000||Math.abs(width/height-2)>.02)throw Error("A reviewed full-world artwork with biome zones is required.");
 const small=document.createElement("canvas");small.width=1024;small.height=512;
 const s=small.getContext("2d");if(!s)throw Error("Biome edge preview unavailable.");
 s.drawImage(image,0,0,small.width,small.height);
 const {rgba,changed}=biomeArtworkEdgeOverlay(plan,s.getImageData(0,0,small.width,small.height).data,small.width,small.height);
 if(!changed)return null;
 const data=s.createImageData(small.width,small.height);data.data.set(rgba);s.putImageData(data,0,0);
 const canvas=document.createElement("canvas");canvas.width=width;canvas.height=height;
 const c=canvas.getContext("2d");if(!c)throw Error("Biome edge preview unavailable.");
 c.drawImage(image,0,0);
 c.save();c.beginPath();
 for(const ring of [...plan.landmasses,...plan.lakes.map(l=>l.pts)]){ring.forEach(([x,y],i)=>i?c.lineTo(x*width,y*height):c.moveTo(x*width,y*height));c.closePath();}
 c.clip("evenodd");
 c.globalCompositeOperation="color";if(c.globalCompositeOperation!=="color")throw Error("This browser does not support colour-only refinement.");
 c.drawImage(small,0,0,width,height);c.restore();
 const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,"image/png"));
 if(!blob)throw Error("Could not create the refined artwork preview.");
 return blob;
}
