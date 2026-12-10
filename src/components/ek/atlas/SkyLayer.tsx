import { useEffect, useRef, type RefObject } from "react";
import type { Latitudes } from "@/lib/ek/climate";
import type { Pt } from "@/lib/ek/geometry";
import { cellPosition, cloudPosition, makeCells, makeClouds, mulberry32, skyMix, visibleKm, type Cloud, type SkyKind, type SkyRegion, type WeatherCell } from "@/lib/ek/weather";
import type { ViewportApi } from "./MapViewport";
import {atmosphereFrame,atmosphereAt,type Atmosphere} from "@/lib/ek/globe-weather";

type Props = {
  api: RefObject<ViewportApi | null>; W: number; H: number; spanKm: number; seed: number;
  regions: SkyRegion[]; latitudes: Latitudes | null; clouds: boolean; birds: boolean; weather: boolean; atmosphere?:Atmosphere|null;
};
type Flock = { x: number; y: number; vx: number; vy: number; birds: number; phase: number };

/** Soft cloud shapes painted once and reused: a white body and a dark copy used as its ground shadow. */
function makeSprites(): { light: HTMLCanvasElement; dark: HTMLCanvasElement }[] {
  return [11, 29, 47].map((seed) => {
    const r = mulberry32(seed); const w = 224, h = 128;
    const light = document.createElement("canvas"); light.width = w; light.height = h;
    const g = light.getContext("2d");
    if (g) for (let i = 0; i < 11; i++) {
      const x = w * (0.18 + r() * 0.64), y = h * (0.36 + r() * 0.3), radius = h * (0.2 + r() * 0.2);
      const fill = g.createRadialGradient(x, y, 0, x, y, radius);
      fill.addColorStop(0, "rgba(255,255,255,.62)"); fill.addColorStop(0.55, "rgba(255,255,255,.26)"); fill.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = fill; g.fillRect(0, 0, w, h);
    }
    const dark = document.createElement("canvas"); dark.width = w; dark.height = h;
    const d = dark.getContext("2d");
    if (d) { d.drawImage(light, 0, 0); d.globalCompositeOperation = "source-in"; d.fillStyle = "rgb(18,22,34)"; d.fillRect(0, 0, w, h); }
    return { light, dark };
  });
}

const TINT: Record<SkyKind, string> = { rain: "52,64,88", storm: "30,34,52", snow: "236,242,252", fog: "222,228,232", ash: "58,50,48", sand: "214,176,116", motes: "104,222,206" };
const VEIL: Record<SkyKind, number> = { rain: 0.3, storm: 0.42, snow: 0.24, fog: 0.5, ash: 0.34, sand: 0.26, motes: 0.14 };
/** Most streaks, flakes or motes drawn in one frame, so a busy map stays smooth on a phone. */
const PARTICLE_BUDGET = 420;

/**
 * Animated sky over the map: clouds, birds and regional weather on one canvas that follows the map's
 * pan and zoom. Purely decorative — it reads the view and never receives pointer events.
 */
export function SkyLayer({ api, W, H, spanKm, seed, regions, latitudes, clouds, birds, weather, atmosphere }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef({ W, H, spanKm, regions, latitudes, clouds, birds, weather,atmosphere });
  live.current = { W, H, spanKm, regions, latitudes, clouds, birds, weather,atmosphere };

  useEffect(() => {
    const el = canvas.current; const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const sprites = makeSprites();
    const cloudCanvas=document.createElement("canvas"),cloudCtx=cloudCanvas.getContext("2d");
    let lastAtmosphere:Atmosphere|null=null,lastWeatherStep=-1,weatherPixels:Uint8Array|null=null;
    const snowRandom=mulberry32(seed+17),snowPoints=Float32Array.from({length:120*3},()=>snowRandom());
    const systems = makeClouds(seed, 9, [0.12, 0.24], [420, 900]);
    const cumulus = makeClouds(seed + 1, 28, [0.025, 0.06], [240, 520]);
    const flocks: Flock[] = [];
    let cells: WeatherCell[] = []; let cellsFor: SkyRegion[] | null = null;
    const motes = new Map<number, Float32Array>();
    const particlesOf = (cell: WeatherCell) => {
      let p = motes.get(cell.seed);
      if (!p) { const r = mulberry32(cell.seed); p = Float32Array.from({ length: 70 * 3 }, () => r()); motes.set(cell.seed, p); }
      return p;
    };
    let raf = 0, last = 0, width = 0, height = 0;
    const start = performance.now();

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (now - last < 33) return; // ~30 fps is plenty for drifting weather and kinder to batteries
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      const view = api.current?.getView(); const size = api.current?.size();
      if (!view || !size || size.w < 10 || size.h < 10) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      if (width !== size.w || height !== size.h) { width = size.w; height = size.h; el.width = Math.round(width * dpr); el.height = Math.round(height * dpr); }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const s = live.current; const t = (now - start) / 1000;
      const mapW = s.W * view.k, mapH = s.H * view.k;
      const mix = skyMix(visibleKm(s.spanKm, s.W, view.k, width));
      const screen = (p: Pt): Pt => [view.x + p[0] * mapW, view.y + p[1] * mapH];
      ctx.save();
      ctx.beginPath(); ctx.rect(view.x, view.y, mapW, mapH); ctx.clip();

      if (s.weather && s.regions.length) {
        if (cellsFor !== s.regions) { cells = makeCells(s.regions, seed + 2); cellsFor = s.regions; }
        let budget = PARTICLE_BUDGET;
        s.regions.forEach((region, index) => {
          const mine = cells.filter((c) => c.region === index);
          if (!mine.length) return;
          const pts = region.polygon.map(screen);
          const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
          if (Math.max(...xs) < 0 || Math.max(...ys) < 0 || Math.min(...xs) > width || Math.min(...ys) > height) return;
          ctx.save();
          ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); ctx.clip();
          for (const cell of mine) {
            const [cx, cy] = screen(cellPosition(cell, region, t, s.latitudes)); const R = cell.r * mapW;
            if (cx + R < 0 || cy + R < 0 || cx - R > width || cy - R > height) continue;
            const veil = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
            const strength = VEIL[region.kind] * (0.5 + region.intensity * 0.5);
            veil.addColorStop(0, `rgba(${TINT[region.kind]},${strength})`); veil.addColorStop(0.6, `rgba(${TINT[region.kind]},${strength * 0.55})`); veil.addColorStop(1, `rgba(${TINT[region.kind]},0)`);
            ctx.fillStyle = veil; ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
            if (region.kind === "fog") {
              // Fog has no falling particles: a few slow banks turn inside the cell instead.
              for (let i = 0; i < 3; i++) {
                const a = t * 0.05 + i * 2.1 + cell.seed % 7; const bx = cx + Math.cos(a) * R * 0.45, by = cy + Math.sin(a * 0.8) * R * 0.3;
                const bank = ctx.createRadialGradient(bx, by, 0, bx, by, R * 0.6);
                bank.addColorStop(0, `rgba(${TINT.fog},${0.22 * region.intensity})`); bank.addColorStop(1, `rgba(${TINT.fog},0)`);
                ctx.fillStyle = bank; ctx.fillRect(bx - R, by - R, R * 2, R * 2);
              }
              continue;
            }
            if (region.kind === "storm" && ((t * 0.11 + (cell.seed % 97) / 97) % 1) < 0.012) { ctx.fillStyle = "rgba(255,255,255,.2)"; ctx.beginPath(); ctx.arc(cx, cy, R * 0.8, 0, Math.PI * 2); ctx.fill(); }
            if (mix.streaks <= 0 || R < 14 || budget <= 0) continue;
            const p = particlesOf(cell);
            const n = Math.min(70, budget, Math.round(Math.min(70, (R * R) / 260) * region.intensity * mix.streaks) + 4);
            budget -= n;
            ctx.lineWidth = 1; ctx.lineCap = "round";
            for (let i = 0; i < n; i++) {
              const u = p[i * 3] * 2 - 1, v0 = p[i * 3 + 1], phase = p[i * 3 + 2] * 6.283;
              let px = cx + u * R, py: number;
              const fall = (speed: number) => cy + (((v0 + t * speed * (0.7 + p[i * 3 + 2] * 0.6)) % 1) * 2 - 1) * R;
              switch (region.kind) {
                case "rain": case "storm": break;
                case "snow": py = fall(0.22); px += Math.sin(t * 1.1 + phase) * 5; ctx.fillStyle = "rgba(255,255,255,.9)"; ctx.beginPath(); ctx.arc(px, py, 1.5, 0, 6.283); ctx.fill(); break;
                case "ash": py = fall(0.16); px += Math.sin(t * 0.7 + phase) * 7; ctx.fillStyle = i % 6 === 0 ? "rgba(255,146,66,.85)" : "rgba(44,38,36,.75)"; ctx.beginPath(); ctx.arc(px, py, 1.4, 0, 6.283); ctx.fill(); break;
                case "sand": px = cx + (((p[i * 3] + t * 0.5 * (0.7 + p[i * 3 + 2] * 0.6)) % 1) * 2 - 1) * R; py = cy + (v0 * 2 - 1) * R; ctx.strokeStyle = "rgba(236,206,152,.55)"; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + 11, py + 1); ctx.stroke(); break;
                default: py = cy - (((v0 + t * 0.08) % 1) * 2 - 1) * R; px += Math.sin(t * 0.6 + phase) * 4; ctx.fillStyle = `rgba(150,255,236,${0.3 + 0.5 * Math.abs(Math.sin(t * 1.4 + phase))})`; ctx.beginPath(); ctx.arc(px, py, 1.6, 0, 6.283); ctx.fill();
              }
            }
          }
          ctx.restore();
        });
      }

      // Refresh the small model texture only once per simulated step.
      // Atlas geography remains underneath, independent of visible layers.
      if(s.atmosphere&&(s.clouds||s.weather)){
        const step=Math.floor(t/1.5);
        if(lastAtmosphere!==s.atmosphere||lastWeatherStep!==step){
          lastAtmosphere=s.atmosphere;lastWeatherStep=step;
          weatherPixels=atmosphereFrame(s.atmosphere,step*1.5);
          if(cloudCtx){
            const {width:w,height:h}=s.atmosphere;
            if(cloudCanvas.width!==w||cloudCanvas.height!==h){cloudCanvas.width=w;cloudCanvas.height=h;}
            const data=cloudCtx.createImageData(w,h);
            for(let i=0;i<w*h;i++){
              const shade=weatherPixels[i*4+1]/255;
              data.data.set([248-55*shade,250-47*shade,253-36*shade,weatherPixels[i*4]*.78],i*4);
            }
            cloudCtx.putImageData(data,0,0);
          }
        }
        if(s.clouds&&cloudCtx&&weatherPixels){
          ctx.globalAlpha=Math.min(1,.84*mix.systems+.70*mix.cumulus);
          ctx.drawImage(cloudCanvas,view.x,view.y,mapW,mapH);ctx.globalAlpha=1;
        }
        if(s.weather&&weatherPixels&&mix.streaks>.05){
          // A bounded screen-space snowfall preview, sampled against the
          // evolving temperature-dependent snow field. No rain streaks.
          const x0=Math.max(0,-view.x/mapW),x1=Math.min(1,(width-view.x)/mapW),y0=Math.max(0,-view.y/mapH),y1=Math.min(1,(height-view.y)/mapH);
          if(x1>x0&&y1>y0)for(let i=0;i<120;i++){
            const px=x0+snowPoints[i*3]*(x1-x0),py=y0+((snowPoints[i*3+1]+t*.045)%1)*(y1-y0);
            const weather=atmosphereAt(s.atmosphere,weatherPixels,px,py);
            if(weather.snow*mix.streaks<snowPoints[i*3+2]*.65)continue;
            const [sx,sy]=screen([px,py]);
            ctx.fillStyle="rgba(245,250,255,.75)";ctx.beginPath();ctx.arc(sx+Math.sin(t*.7+i)*2,sy,1.15,0,Math.PI*2);ctx.fill();
          }
        }
      }
      const drawClouds = (list: Cloud[], opacity: number) => {
        if (opacity <= 0.01) return;
        for (const c of list) {
          const p=cloudPosition(c,t,s.latitudes);
          const local=s.atmosphere&&weatherPixels?atmosphereAt(s.atmosphere,weatherPixels,p[0],p[1]).cloud:1;
          if(local<.06)continue;
          const [x, y] = screen(p); const w = c.size * mapW, h = w * c.stretch;
          if (x + w < 0 || y + h < 0 || x - w > width || y - h > height) continue;
          const sprite = sprites[c.sprite]!;
          ctx.globalAlpha = opacity * local * c.alpha * 0.4; ctx.drawImage(sprite.dark, x - w / 2 + w * 0.05, y - h / 2 + w * 0.07, w, h);
          ctx.globalAlpha = opacity * local * c.alpha; ctx.drawImage(sprite.light, x - w / 2, y - h / 2, w, h);
        }
        ctx.globalAlpha = 1;
      };
      if (s.clouds) { if(!s.atmosphere)drawClouds(systems, mix.systems * 0.85); drawClouds(cumulus, mix.cumulus * (s.atmosphere?0.45:0.8)); }

      if (s.birds && mix.birds > 0.05) {
        // Flocks cross the part of the map on screen, then are replaced by new ones from the edge.
        const x0 = Math.max(0, -view.x / mapW), x1 = Math.min(1, (width - view.x) / mapW), y0 = Math.max(0, -view.y / mapH), y1 = Math.min(1, (height - view.y) / mapH);
        if (x1 > x0 && y1 > y0) {
          if (flocks.length < 2 && Math.random() < dt * 0.12) {
            const right = Math.random() < 0.5; const seconds = 22 + Math.random() * 16;
            flocks.push({ x: right ? x0 - 0.02 * (x1 - x0) : x1 + 0.02 * (x1 - x0), y: y0 + (0.15 + Math.random() * 0.7) * (y1 - y0), vx: ((right ? 1 : -1) * (x1 - x0)) / seconds, vy: ((Math.random() - 0.5) * (y1 - y0)) / (seconds * 3), birds: 3 + Math.floor(Math.random() * 5), phase: Math.random() * 6 });
          }
          for (let f = flocks.length - 1; f >= 0; f--) {
            const flock = flocks[f]!; flock.x += flock.vx * dt; flock.y += flock.vy * dt;
            if (flock.x < x0 - 0.1 * (x1 - x0) || flock.x > x1 + 0.1 * (x1 - x0) || flock.y < y0 - 0.1 || flock.y > y1 + 0.1) { flocks.splice(f, 1); continue; }
            const [fx, fy] = screen([flock.x, flock.y]); const dir = Math.sign(flock.vx) || 1;
            for (let i = 0; i < flock.birds; i++) {
              const row = Math.ceil(i / 2), side = i % 2 ? 1 : -1;
              const bx = fx - dir * row * 13, by = fy + side * row * 8; const flap = Math.sin(t * 8 + flock.phase + i * 0.9) * 3.2;
              const wings = () => { ctx.beginPath(); ctx.moveTo(bx - 6, by - 2 - flap); ctx.quadraticCurveTo(bx - 2.5, by - 3, bx, by); ctx.quadraticCurveTo(bx + 2.5, by - 3, bx + 6, by - 2 - flap); ctx.stroke(); };
              ctx.lineCap = "round"; ctx.lineJoin = "round";
              ctx.strokeStyle = `rgba(255,255,255,${0.35 * mix.birds})`; ctx.lineWidth = 3.2; wings();
              ctx.strokeStyle = `rgba(22,24,30,${0.85 * mix.birds})`; ctx.lineWidth = 1.5; wings();
            }
          }
        }
      } else flocks.length = 0;
      ctx.restore();
    };
    const wake = () => { if (document.hidden) cancelAnimationFrame(raf); else { cancelAnimationFrame(raf); last = 0; raf = requestAnimationFrame(frame); } };
    document.addEventListener("visibilitychange", wake);
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); document.removeEventListener("visibilitychange", wake); };
  }, [api, seed]);

  return <canvas ref={canvas} aria-hidden data-sky className="pointer-events-none absolute inset-0 z-[5] h-full w-full" />;
}
