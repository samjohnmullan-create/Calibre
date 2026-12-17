import {expect,it} from 'vitest';
import {zoneBrushRings} from '@/lib/ek/atlas-zone-brush';
import {pointInPolygon,bbox,type Pt} from '@/lib/ek/geometry';
import {renderZoneSchema} from '@/lib/ek/atlas-render-blueprint';
const hit=(rings:Pt[][],p:Pt)=>rings.some(r=>pointInPolygon(p,r));
it('paints a round physical-aspect dot and clips it at the frame edge',()=>{
 const rings=zoneBrushRings([{points:[[.01,.4]],width:.1}],2000,1000);
 expect(rings).toHaveLength(1);const b=bbox(rings[0]);expect(b.x0).toBe(0);expect(b.y1-b.y0).toBeCloseTo(.1);expect(b.x1).toBeCloseTo(.035);
});
it('unions overlapping strokes and preserves disjoint marks without painting the gap',()=>{
 const rings=zoneBrushRings([{points:[[.1,.2],[.4,.2]],width:.06},{points:[[.35,.2],[.5,.3]],width:.06},{points:[[.8,.8]],width:.1}],1000,1000);
 expect(rings).toHaveLength(2);expect(hit(rings,[.25,.2])).toBe(true);expect(hit(rings,[.8,.8])).toBe(true);expect(hit(rings,[.6,.6])).toBe(false);
});
it('preserves the unpainted centre of a closed loop and outputs bounded registered zones',()=>{
 const rings=zoneBrushRings([{points:[[.25,.25],[.75,.25],[.75,.75],[.25,.75],[.25,.25]],width:.06}],1000,1000);
 expect(hit(rings,[.5,.5])).toBe(false);expect(hit(rings,[.5,.25])).toBe(true);
 for(const geometry of rings)expect(renderZoneSchema.safeParse({id:'00000000-0000-4000-8000-000000000001',kind:'trees',geometry,brief:'',density:60,feather:15,locked:false,promote:false}).success).toBe(true);
});
