import {imageSize} from "image-size";
import {visualGuideSchema,type VisualGuide} from "@/lib/ek/visual-guide";
import type {LoadedReference} from "./artwork-reference.server";
export function loadVisualGuide(input:VisualGuide):LoadedReference{
 const value=visualGuideSchema.parse(input);
 const bytes=Buffer.from(value.jpeg,"base64");
 try{const info=imageSize(bytes);if(info.type!=="jpg"||!info.width||!info.height||info.width>1024||info.height>1024||info.width<64||info.height<64)throw new Error();}catch{throw new Error("Upload a valid pose or expression JPEG guide (64–1024 pixels per side).");}
 return {path:"inline-visual-guide",label:value.kind==="pose"?"Creator pose guide":"Creator expression guide",kind:value.kind,image:new Blob([new Uint8Array(bytes)],{type:"image/jpeg"})};
}
