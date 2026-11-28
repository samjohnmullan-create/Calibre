import { describe, it, expect } from 'vitest';
import { libraryMarker } from '@/lib/ek/marker-library';
import { canEditMarker, duplicateMarker, markerScale, movedMarker } from '@/lib/ek/marker-editing';
import { hitTestAll } from '@/components/ek/atlas/features';
import type { Layer } from '@/lib/ek/api';
const entry = { id: 'wolf', project_id: 'world', name: 'Wolf', type: 'fauna', summary: null, tags: [], properties: [] };
const f = libraryMarker(entry, 'world', 'map', 'nature', [0.2, 0.3], 0);
const layer = { id: 'nature', visible: true, locked: false } as Layer;
describe('per-placement marker editing', () => {
  it('retains normalised coordinates and grab offset', () => { const p = movedMarker([0.2, 0.3], [0.21, 0.31], [0.41, 0.61]); expect(p[0]).toBeCloseTo(0.4); expect(p[1]).toBeCloseTo(0.6); });
  it('clamps movement to image bounds', () => { expect(movedMarker([0.2, 0.3], [0, 0], [-1, 2])).toEqual([0, 1]); });
  it('duplicates the placement, not lore or artwork', () => { const copy = duplicateMarker({ ...f, style: { marker_scale: 2, icon: 'forest' } }, 1000, 1000, 1, 4); expect(copy.id).not.toBe(f.id); expect(copy.lore_entry_id).toBe('wolf'); expect(copy.geometry).toEqual([[0.224, 0.324]]); expect(copy.style).toEqual({ marker_scale: 2, icon: 'forest' }); });
  it('changes size on one placement only', () => { const copy = { ...f, style: { marker_scale: 2 } }; expect(markerScale(copy)).toBe(2); expect(markerScale(f)).toBe(1); });
  it('bounds invalid or excessive sizes', () => { expect(markerScale({ ...f, style: { marker_scale: 20 } })).toBe(4); expect(markerScale({ ...f, style: { marker_scale: 0 } })).toBe(0.5); expect(markerScale({ ...f, style: { marker_scale: NaN } })).toBe(1); });
  it('rejects locked markers', () => { expect(canEditMarker(f, [{ ...layer, locked: true }], true)).toBe(false); });
  it('rejects hidden markers', () => { expect(canEditMarker(f, [{ ...layer, visible: false }], true)).toBe(false); });
  it('rejects viewers', () => { expect(canEditMarker(f, [layer], false)).toBe(false); expect(canEditMarker(f, [layer], true)).toBe(true); });
  it('hit tests resized artwork at different zoom levels', () => { const large = { ...f, style: { marker_scale: 4 } }; expect(hitTestAll([large], [0.25, 0.3], 1000, 1000, 1)).toEqual([large]); expect(hitTestAll([large], [0.25, 0.3], 1000, 1000, 2)).toEqual([]); });
});