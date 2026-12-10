import {Focus,Map as MapIcon,PenTool,ZoomIn} from "lucide-react";
import {Button} from "@/components/ui/button";
export type SelectionActions={onFocus?:()=>void;onOpenChild?:()=>void;onDetail?:()=>void;onEditOutline?:()=>void};
export function AtlasSelectionActions({onFocus,onOpenChild,onDetail,onEditOutline}:SelectionActions){
 if(!onFocus&&!onOpenChild&&!onDetail&&!onEditOutline)return null;
 return <div role="group" aria-label="Selected map object actions" className="grid grid-cols-2 gap-1.5 border-b px-2 py-2">
 {onFocus&&<Button type="button" variant="outline" size="sm" className="min-h-11 h-auto whitespace-normal" onClick={onFocus}><Focus className="size-4 shrink-0"/>Focus area</Button>}
 {onOpenChild&&<Button type="button" variant="secondary" size="sm" className="min-h-11 h-auto whitespace-normal" onClick={onOpenChild}><MapIcon className="size-4 shrink-0"/>Open detail map</Button>}
 {onDetail&&<Button type="button" variant="spark" size="sm" className="min-h-11 h-auto whitespace-normal" onClick={onDetail}><ZoomIn className="size-4 shrink-0"/>Generate detail map</Button>}
 {onEditOutline&&<Button type="button" variant="outline" size="sm" className="min-h-11 h-auto whitespace-normal" onClick={onEditOutline}><PenTool className="size-4 shrink-0"/>Edit outline</Button>}
 </div>;
}
