import {describe,it,expect,vi} from "vitest";
import {render,screen,fireEvent} from "@testing-library/react";
import {parseMapView,artworkShadingVisible,paintedWaterVisible,unchartedVisible,UNCHARTED_COLOUR} from "@/lib/ek/map-view";
import {ArtworkDisplayOptions,UnchartedBackground} from "@/components/ek/atlas/ViewOptions";
describe("Atlas artwork-only display",()=>{
 it("hides water guides over completed artwork by default and retains them when drafting",()=>{
  const prefs=parseMapView(undefined);
  expect(paintedWaterVisible(prefs,true,false)).toBe(true);
  expect(paintedWaterVisible(prefs,true,true)).toBe(false);
  expect(paintedWaterVisible(prefs,false,false)).toBe(false);
  expect(paintedWaterVisible(parseMapView({paintedWater:true}),false,true)).toBe(true);
  expect(paintedWaterVisible(parseMapView({paintedWater:false}),true,false)).toBe(false);
 });
 it("marks only unillustrated world backgrounds uncharted, not accepted artwork or children",()=>{
  const prefs=parseMapView({});
  expect(unchartedVisible(prefs,true,false)).toBe(true);
  expect(unchartedVisible(prefs,true,true)).toBe(false);
  expect(unchartedVisible(prefs,false,false)).toBe(false);
  expect(unchartedVisible(parseMapView({uncharted:false}),true,false)).toBe(false);
 });
 it("keeps rendered artwork free of shaded overlays until explicitly requested",()=>{
  expect(artworkShadingVisible(parseMapView({relief:true}),true)).toBe(false);
  expect(artworkShadingVisible(parseMapView({}),false)).toBe(true);
  expect(artworkShadingVisible(parseMapView({artworkShading:true}),true)).toBe(true);
  expect(artworkShadingVisible(parseMapView({artworkShading:false}),true)).toBe(false);
 });
 it("exposes independent view preferences",()=>{
  const change=vi.fn();
  render(<ArtworkDisplayOptions shading={false} water={false} uncharted={true} showUncharted={true} onChange={change}/>);
  fireEvent.click(screen.getByRole("switch",{name:/Terrain & boundary shading/}));
  expect(change).toHaveBeenCalledWith({artworkShading:true});
  fireEvent.click(screen.getByRole("switch",{name:"Painted water guide"}));
  expect(change).toHaveBeenCalledWith({paintedWater:true});
  fireEvent.click(screen.getByRole("switch",{name:"Uncharted background"}));
  expect(change).toHaveBeenCalledWith({uncharted:false});
 });
 it("renders a neutral, non-interactive background",()=>{
  render(<UnchartedBackground width={2048}/>);
  const bg=screen.getByLabelText("Uncharted background");
  expect(bg.className).toContain("pointer-events-none");
  expect(bg.style.background).toBe("rgb(238, 234, 224)");
  expect(UNCHARTED_COLOUR).toBe("#eeeae0");
 });
});
