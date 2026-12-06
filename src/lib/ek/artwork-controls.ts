import type {ArtworkKind,ArtworkSpec} from "./archetypes";
export const ART_STYLES=[
 {id:"default",label:"Artwork default",direction:""},
 {id:"photo",label:"Photorealistic",direction:"A realistic live-action photograph of the described subject or scene. Physically plausible materials, natural light, surface microtexture, coherent perspective and realistic shadows where appropriate. No illustration, painterly brushwork, animation or CGI finish."},
 {id:"cinematic",label:"Cinematic concept art",direction:"Cinematic concept artwork with carefully composed silhouettes, atmospheric depth, intentional lighting, realistic material detail and restrained colour grading."},
 {id:"oil",label:"Oil painting",direction:"Traditional oil painting with layered pigment, controlled brushwork, luminous glazing and convincing form."},
 {id:"painted",label:"Painted fantasy",direction:"Hand-painted fantasy illustration, expressive but faithful to recorded anatomy, scenery and materials, rich painterly rendering."},
 {id:"watercolour",label:"Watercolour",direction:"Watercolour illustration with translucent washes, subtle pigment blooms and carefully controlled detail."},
 {id:"ink",label:"Ink & line art",direction:"Refined pen-and-ink line art, intentional line weight, cross-hatching and readable silhouettes."},
 {id:"graphic",label:"Graphic illustration",direction:"Designed graphic illustration with clear shapes, coherent palette and intentional composition."},
 {id:"render3d",label:"3D render",direction:"High-quality three-dimensional render with physically coherent geometry, surface materials and purposeful lighting."},
 {id:"custom",label:"Custom medium",direction:"Use the explicitly requested rendering medium and visual style from the creator's direction; do not invent a conflicting default style."},
] as const;
export type ArtStyle=typeof ART_STYLES[number]["id"];
export function isArtStyle(value:unknown):value is ArtStyle{return ART_STYLES.some(s=>s.id===value);}
const DEFAULT_STYLES:Record<ArtworkKind,string>={portrait:"Painted fantasy portrait",creature:"Creature concept art",botanical:"Scientific botanical illustration",relic:"Object concept art",divine:"Devotional painting",architecture:"Painterly architectural concept art",landscape:"Painterly environment concept art",culture:"Painterly cultural concept art",scene:"Classical narrative history painting",emblem:"Crisp metallic or painted emblem",illustration:"Painterly fantasy illustration"};
export function artStyleLabel(style:ArtStyle,kind:ArtworkKind){return style==="default"?DEFAULT_STYLES[kind]:ART_STYLES.find(s=>s.id===style)?.label??DEFAULT_STYLES[kind];}
export function artStyleDirection(style:ArtStyle|undefined){const s=ART_STYLES.find(x=>x.id===style);return s&&s.direction?"OUTPUT MEDIUM: "+s.direction+" The selected art medium governs rendering only. Preserve canon, anatomy, requested framing and any required transparent background; do not copy a reference's conflicting medium.":"";}
export const ART_FORMATS=["default","square","portrait","landscape"] as const;
export type ArtFormat=typeof ART_FORMATS[number];
export function isArtFormat(v:unknown):v is ArtFormat{return ART_FORMATS.some(f=>f===v);}
export function artworkOutputSize(spec:Pick<ArtworkSpec,"size">,format?:ArtFormat):ArtworkSpec["size"]{return format==="square"?"1024x1024":format==="portrait"?"1024x1536":format==="landscape"?"1536x1024":spec.size;}
/** Match the existing adapter's tested size-to-ratio mappings; never advertise unsupported native parameters. */
export function artworkOutputRatio(size:string,model:string,nativeRatio?:string){const recraft=model.startsWith("recraft/");return nativeRatio||(size==="1024x1536"?(recraft?"3:4":"2:3"):size==="1536x1024"?(recraft?"4:3":"3:2"):"1:1");}
export const ART_COMPOSITIONS=["automatic","wide","medium","close","detail"] as const;
export type ArtComposition=typeof ART_COMPOSITIONS[number];
export function compositionDirection(composition:ArtComposition|undefined){switch(composition){case "wide":return "COMPOSITION: Wide establishing view showing the described subject in its wider environment.";case "medium":return "COMPOSITION: Medium view balancing the main subject and its surroundings.";case "close":return "COMPOSITION: Close view emphasising the main subject and immediate surroundings.";case "detail":return "COMPOSITION: Detail view emphasising the most relevant recorded features.";default:return "";}}
export function supportsArtworkComposition(spec:Pick<ArtworkSpec,"kind"|"transparent">){return !spec.transparent&&spec.kind!=="portrait";}
export function artworkDelivery({transparent,cloudModel,photoPortrait,portraitAvailable,hasSpecialReference,background}:{transparent:boolean;cloudModel?:string;photoPortrait:boolean;portraitAvailable:boolean;hasSpecialReference:boolean;background:boolean}){
 const queueSupported=!transparent&&!hasSpecialReference&&(cloudModel==="tencent/hy-image-v3.5-preview"||!cloudModel&&photoPortrait&&portraitAvailable);
 return {queueSupported,queued:queueSupported&&background};
}
