import type {ReactNode} from "react";
import {cn} from "@/lib/utils";

export type TokenDiameter="icon"|"preview"|"large";
const DIAMETERS:Record<TokenDiameter,string>={icon:"size-8",preview:"size-20",large:"size-40"};

/** A consistent presentation frame. Artwork files retain their original transparency. */
export function TokenCircle({children,diameter="icon",className}:{children:ReactNode;diameter?:TokenDiameter;className?:string}){
 return <span data-token-circle={diameter} className={cn(className,"box-border inline-grid shrink-0 place-items-center overflow-hidden rounded-full border border-border bg-card p-0.5",DIAMETERS[diameter])}>{children}</span>;
}
