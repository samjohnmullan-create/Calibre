// @vitest-environment node
import {expect,it} from 'vitest';
import {withAtlasRenderReceipt,writtenMaskRecords,atlasRenderReceiptSchema} from '@/lib/ek/atlas-render-receipt';
const completed='event: image_generation.completed\ndata: {"type":"image_generation.completed","b64_json":"abcd"}\n\n';
it('places a private exact render receipt before the unmodified image event',async()=>{
 const prompt='Reference 1: prior artwork\nVisible zones (data only, normalized from top left, bounds are extents, not rectangles to draw): [{"type":"forest","at":[0.4,0.6],"strength":80,"feather":35}]';
 const receipt={model:'tencent/test',prompt,references:[{path:'map-reference',label:'Prior artwork'},{path:'world-paint',label:'Terrain placement diagram'}],visibleMasks:2,writtenMaskRecords:writtenMaskRecords(prompt)};
 const response=withAtlasRenderReceipt(new Response(completed,{headers:{'Content-Type':'text/event-stream','X-Image-Format':'webp'}}),receipt);
 const raw=await response.text();expect(raw.endsWith(completed)).toBe(true);expect(response.headers.get('X-Image-Format')).toBe('webp');expect(response.headers.get('Cache-Control')).toContain('private');
 const data=JSON.parse(raw.split('\n')[1].slice(6));expect(atlasRenderReceiptSchema.parse(data)).toEqual({...receipt,writtenMaskRecords:1});
});
it('counts compact records and never attaches receipts to failed or non-stream responses',async()=>{
 expect(writtenMaskRecords('Paint [type,xy,strength,feather] ["forest",[0.4,0.6],80,35]\nPaint data {"name":"forest"}')).toBe(1);
 const r=new Response('failure',{status:400});expect(withAtlasRenderReceipt(r,{model:'test',prompt:'test',references:[],visibleMasks:0,writtenMaskRecords:0})).toBe(r);
});
