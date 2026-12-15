import { useState, type ReactNode } from 'react';
import {AtlasSelectionActions,type SelectionActions} from './AtlasSelectionActions';
import { Copy, Move, Scaling, Layers, BookOpen, Trash2, X, Image, Check, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { Feature, Layer } from '@/lib/ek/api';
import { markerScale, MIN_MARKER_SCALE, MAX_MARKER_SCALE } from '@/lib/ek/marker-editing';
import { archetype } from '@/lib/ek/lenses';

export function MarkerToolbar({ details, feature, name, editable, busy, moving, layers, onPreview, onResize, onCancel, onDuplicate, onLayer, onInspect, onArtwork, onDelete, onClose,onFocus,onOpenChild,onDetail }: {
  details?: ReactNode; feature: Feature; name: string; editable: boolean; busy: boolean; moving: boolean; layers: Layer[];
  onPreview: (scale: number) => void; onResize: (scale: number) => void; onCancel: () => void;
  onDuplicate?: () => void; onLayer: (id: string) => void; onInspect: () => void; onArtwork?: () => void; onDelete: () => void; onClose: () => void;
} & SelectionActions) {
  const [panel, setPanel] = useState<'size' | 'layer' | null>(null);
  const [size, setSize] = useState(markerScale(feature));
  const [more,setMore]=useState(false);
  const action = (label: string, Icon: typeof Move, fn: () => void, disabled = false) => <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0" title={label} aria-label={label} disabled={busy || disabled} onClick={fn}><Icon className="h-4 w-4" /></Button>;
  return <div role="region" aria-label="Marker editing" className="absolute inset-x-2 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 mx-auto max-h-[min(64dvh,calc(100dvh-8rem))] max-w-sm overflow-y-auto overscroll-contain rounded-md border bg-popover p-2 shadow-panel md:bottom-24">
    <div className="flex items-center gap-2"><span className="min-w-0 flex-1 truncate text-xs font-semibold">{name || 'Marker'}</span><span role="status" className="text-xs text-muted-foreground">{busy ? 'Saving…' : moving ? 'Moving' : editable ? 'Selected' : 'Read only'}</span>{action('Deselect marker', X, onClose)}</div>
    {!moving&&!panel&&!busy&&!more&&details}
    {!moving&&!panel&&!busy&&<AtlasSelectionActions onFocus={onFocus} onOpenChild={onOpenChild} onDetail={editable?onDetail:undefined}/>}
    <div className="flex items-center gap-2"><Button variant="outline" size="sm" className="min-h-11 flex-1" disabled={busy||moving} onClick={onInspect}><BookOpen className="size-4"/>Inspect marker</Button>{editable&&<Button variant="ghost" size="sm" className="min-h-11" aria-expanded={more} disabled={busy||moving} onClick={()=>{setMore(v=>!v);setPanel(null);onCancel();}}>Marker options</Button>}</div>
    {editable&&!moving&&<p className="mt-1 text-xs text-muted-foreground">Drag the selected pin to move it.</p>}
    {editable&&more&&!moving&&<div className="flex flex-wrap gap-1 border-t mt-2 pt-1">{action('Resize marker',Scaling,()=>{setSize(markerScale(feature));setPanel(panel==='size'?null:'size');})}{onDuplicate&&action('Duplicate marker',Copy,onDuplicate)}{action('Change marker layer',Layers,()=>setPanel(panel==='layer'?null:'layer'))}{action('Delete marker',Trash2,onDelete)}</div>}
    {moving && <Button variant="outline" className="h-11 w-full" onClick={onCancel}>Cancel move</Button>}
    {panel === 'size' && editable && <div className="space-y-3 border-t pt-3">
      <Slider aria-label="Marker size" className="h-11" disabled={busy} value={[size]} min={MIN_MARKER_SCALE} max={MAX_MARKER_SCALE} step={0.05} onValueChange={([v]) => { setSize(v); onPreview(v); }} />
      <div className="flex items-center justify-between"><span className="text-xs">{Math.round(size * 100)}%</span>{action('Reset size', RotateCcw, () => { setSize(1); onResize(1); setPanel(null); })}{action('Cancel resize', X, () => { onCancel(); setPanel(null); })}{action('Save size', Check, () => { onResize(size); setPanel(null); })}</div>
    </div>}
    {panel === 'layer' && editable && <Select value={feature.layer_id ?? ''} disabled={busy} onValueChange={id => { onLayer(id); setPanel(null); }}><SelectTrigger aria-label="Marker layer" className="h-11"><SelectValue placeholder="Choose layer" /></SelectTrigger><SelectContent>{layers.filter(l => l.visible && !l.locked && archetype(l.category).tools.includes('marker')).map(l => <SelectItem value={l.id} key={l.id}>{l.name}</SelectItem>)}</SelectContent></Select>}
  </div>;
}