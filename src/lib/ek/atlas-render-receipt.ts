import {z} from 'zod';
/** Private, opt-in response to the authorised map render request. The
 * provider's actual prompt and ordered reference labels, not an estimate. */
export const atlasRenderReceiptSchema=z.object({model:z.string().max(200),prompt:z.string().max(100000),references:z.array(z.object({label:z.string().max(250),path:z.string().max(100)})).max(8),visibleMasks:z.number().int().min(0).max(1600),writtenMaskRecords:z.number().int().min(0).max(1600)});
export type AtlasRenderReceipt=z.infer<typeof atlasRenderReceiptSchema>;
export function writtenMaskRecords(prompt:string){
 const full=prompt.match(/^Visible zones [^\n]*?: (\[.*\])$/m)?.[1];
 if(full){try{const rows=JSON.parse(full);if(Array.isArray(rows))return rows.length;}catch{/* compact fallback */}}
 return prompt.split('\n').filter(line=>line.startsWith('Paint [type,xy,strength,feather] ')).length;
}
export function withAtlasRenderReceipt(response:Response,receipt:AtlasRenderReceipt){
 if(!response.body||!response.ok||!response.headers.get('Content-Type')?.includes('text/event-stream'))return response;
 const checked=atlasRenderReceiptSchema.safeParse(receipt);if(!checked.success)return response;
 const event=new TextEncoder().encode('event: atlas.render_receipt\ndata: '+JSON.stringify(checked.data)+'\n\n');
 const body=response.body.pipeThrough(new TransformStream<Uint8Array,Uint8Array>({start(controller){controller.enqueue(event);},transform(chunk,controller){controller.enqueue(chunk);}}));
 const headers=new Headers(response.headers);headers.delete('Content-Length');headers.set('Cache-Control','private, no-store, no-transform');
 return new Response(body,{status:response.status,headers});
}
