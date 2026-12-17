import {afterEach,expect,it} from 'vitest';
import {cleanup,render,screen} from '@testing-library/react';
import {byRenderId,changedRenderInputs,renderBasis} from '@/lib/ek/atlas-render-review';
import {DetailRenderOverlay} from '@/components/ek/atlas/DetailRenderOverlay';
import type {Pt} from '@/lib/ek/geometry';
afterEach(cleanup);
it('does not invalidate an artwork because rows or object properties were returned in another order',()=>{
 const a={id:'a',geometry:[[0,0],[1,0],[1,1]],style:{color:'green',width:1}};
 const b={id:'b',geometry:[[0,0]],style:{color:'blue',width:2}};
 const before=renderBasis({placements:byRenderId([a,b]),frame:{x:1,y:2},settings:{size:'1024x1024'}});
 const after=renderBasis({settings:{size:'1024x1024'},frame:{y:2,x:1},placements:byRenderId([{...b,style:{width:2,color:'blue'}},a])});
 expect(after).toBe(before);expect(changedRenderInputs(before,after)).toEqual([]);
});
it('still invalidates actual changes to coordinates, masks, frame, instructions or protected zones',()=>{
 const before=renderBasis({frame:{image:'one',rect:[0,0,1,1]},paint:{signature:'a'},instructions:{zones:[{locked:true}]},placements:{geometry:[[0,0],[1,0]]}});
 const after=renderBasis({frame:{image:'two',rect:[0,0,1,1]},paint:{signature:'b'},instructions:{zones:[{locked:false}]},placements:{geometry:[[1,0],[0,0]]}});
 expect(changedRenderInputs(before,after)).toEqual(expect.arrayContaining(['Map frame or artwork','Terrain masks','Instructions or protected zones','Lore and placements']));
});
it('shows a transparent registered guide clipped to the generated image frame, not a second opaque base image',()=>{
 const island:Pt[]=[[-.2,.2],[.8,.2],[.8,.8],[-.2,.8]];
 const ui=render(<DetailRenderOverlay snapshot={{plan:{landmasses:[island],lakes:[],rivers:[]},anchors:[],zones:[{code:'Z1',geometry:[[.1,.1],[.3,.1],[.3,.3]]}],paint:null}} opacity={.45}/>);
 const overlay=screen.getByLabelText('Registered input mask overlay');
 expect(overlay.style.opacity).toBe('0.45');
 expect(ui.container.querySelector('img')).toBeNull();
 expect(ui.container.querySelectorAll('polyline').length).toBeGreaterThan(1);
 expect(screen.getByText('Z1')).toBeTruthy();
 expect(ui.container.querySelector('polyline')?.getAttribute('fill')).toBe('none');
});
