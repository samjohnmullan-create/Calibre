import {render,fireEvent} from "@testing-library/react";
import {it,expect,vi} from "vitest";
import {LoreTokenSvg,TokenArtworkSvg} from "@/components/ek/LoreToken";
import {TOKEN_DISPLAY_RADIUS} from "@/lib/ek/token";
vi.mock("@/lib/ek/api",()=>({useSignedUrl:(path:string)=>({data:"https://example.com/"+path})}));
it("renders all SVG tokens at the same default radius with unique clipping and fallback",()=>{
 const {container}=render(<svg><LoreTokenSvg type="character" name="A"/><TokenArtworkSvg type="flora" name="B" path="world/tokens/b.webp"/><TokenArtworkSvg type="artefact" name="C" path="world/tokens/c.webp"/></svg>);
 const circles=Array.from(container.querySelectorAll("svg>g>circle"));expect(circles.map(c=>Number(c.getAttribute("r")))).toEqual([TOKEN_DISPLAY_RADIUS,TOKEN_DISPLAY_RADIUS,TOKEN_DISPLAY_RADIUS]);
 const images=Array.from(container.querySelectorAll("image"));expect(images.length).toBe(2);expect(images[0].getAttribute("clip-path")).not.toBe(images[1].getAttribute("clip-path"));expect(images[0].getAttribute("clip-path")).toMatch(/^url\(#token-/);
 fireEvent.error(images[0]);expect(container.querySelectorAll("image")).toHaveLength(1);expect(Array.from(container.querySelectorAll("svg>g>circle")).every(c=>Number(c.getAttribute("r"))===TOKEN_DISPLAY_RADIUS)).toBe(true);
});
