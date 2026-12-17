import { render, cleanup } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { StampArtwork } from "@/components/ek/atlas/StampArtwork";
import { stampBounds, stampCanopyTexture, stampIcon, stampImage, type StampProjection } from "@/lib/ek/atlas-stamps";

afterEach(cleanup);
const palm=stampIcon("rainforest",1);
it("replaces the close-up tropical palm artwork with canopy at the reported regional scale",()=>{
  const {container,rerender}=render(<svg><StampArtwork icon={palm} point={[.5,.5]} scale={1} W={2048} H={3072} spanKm={126}/></svg>);
  const bounds=stampBounds([.5,.5],1,2048,3072);
  const img=container.querySelector("image")!;
  expect(img.getAttribute("href")).toBe("/atlas-textures/jungle.webp");
  expect(img.getAttribute("width")).toBe(String(bounds.width));
  expect(img.getAttribute("x")).toBe(String(bounds.x));
  expect(img.getAttribute("mask")).toBeTruthy();
  rerender(<svg><StampArtwork icon={palm} point={[.5,.5]} scale={1} W={2048} H={3072} spanKm={1}/></svg>);
  expect(container.querySelector("image")?.getAttribute("href")).toBe(stampImage(palm));
});
it("keeps projected broad groves as local canopy rather than giant palms even with fine sampling",()=>{
  const projection:StampProjection={width:2048,height:3072,matrix:[10,0,0,0,10,0]};
  expect(stampCanopyTexture(palm,1,2048,3072,1,projection)).toBe("/atlas-textures/jungle.webp");
  expect(stampCanopyTexture(palm,1,2048,3072,1)).toBeNull();
  expect(stampCanopyTexture(stampIcon("rocks",1),1,2048,3072,126)).toBeNull();
});
it("handles distinct temperate, tropical and wet woodland texture families",()=>{
  for(const [family,texture] of [["forest","forest"],["grove","forest"],["rainforest","jungle"],["taiga","taiga"],["mangrove","mangrove"],["savanna","savanna"]] as const)
    expect(stampCanopyTexture(stampIcon(family,0),1,2048,3072,126)).toBe("/atlas-textures/"+texture+".webp");
});
