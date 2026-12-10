import {geographyLandMask} from "./world-geography";
import { windAt } from "@/lib/ek/climate";
import type { Pt } from "@/lib/ek/geometry";
import { landMask, smoothMask } from "@/lib/ek/landmass";
import { makeGlobeSurvey,globeSurfacePixels,type GlobeSurface,type GlobeSurvey } from "./globe-survey";
import type {SeasonalField} from "./atlas-seasonal-climate";
import {buildAtmosphere,atmosphereFrame,type Atmosphere,type GlobeTerrain} from "@/lib/ek/globe-weather";

export type GlobeView = { longitude: number; latitude: number; zoom: number };

export const initialGlobeView: GlobeView = { longitude: 0, latitude: 0, zoom: 1 };

/** Fraction of the globe texture covered by the artwork when fitted without cropping. */
export function globeMapFit(width: number, height: number): Pt {
  const ratio = width / (height * 2);
  return [Math.min(1, ratio), Math.min(1, 1 / ratio)];
}
export const globeRadius = (width: number, height: number, zoom: number) => Math.min(width, height) * 0.45 * zoom;

/** Pixel footprint, not fictional wave height. Suppress unresolved fine
 * surface detail at orbital distances; clouds retain their larger forms. */
export function globeOpticalDetail(radiusPx:number):[number,number]{
 const ramp=(a:number,b:number)=>{const v=Math.max(0,Math.min(1,(radiusPx-a)/(b-a)));return v*v*(3-2*v);};
 return [ramp(320,1000),ramp(85,380)];
}

export function turnGlobe(view: GlobeView, longitude: number, latitude: number): GlobeView {
  return {
    ...view,
    longitude: Math.atan2(Math.sin(view.longitude + longitude), Math.cos(view.longitude + longitude)),
    latitude: Math.max(-Math.PI / 2, Math.min(Math.PI / 2, view.latitude + latitude)),
  };
}

/** Project normalised equirectangular map coordinates into the same camera basis as the globe shader. */
export function projectOnGlobe([u, v]: Pt, view: GlobeView, [fitWidth, fitHeight]: Pt = [1, 1]) {
  const longitude = (u - 0.5) * fitWidth * 2 * Math.PI - view.longitude;
  const latitude = (0.5 - v) * fitHeight * Math.PI;
  const north = Math.sin(latitude);
  const forward = Math.cos(latitude) * Math.cos(longitude);
  return {
    x: Math.cos(latitude) * Math.sin(longitude),
    y: north * Math.cos(view.latitude) - forward * Math.sin(view.latitude),
    depth: north * Math.sin(view.latitude) + forward * Math.cos(view.latitude),
  };
}

const vertex = `#version 300 es
void main() {
  vec2 position = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(position, 0.0, 1.0);
}`;

const fragment = `#version 300 es
precision highp float;
uniform sampler2D artwork;
uniform sampler2D land;
uniform sampler2D climate;
uniform sampler2D survey;
uniform bool surveyVisible;
uniform bool weatherVisible;
uniform vec2 canvasSize;
uniform vec2 mapFit;
uniform vec3 uncharted;
uniform vec2 angles;
uniform float radius;
uniform vec2 opticalDetail;
uniform float motionTime;
uniform vec3 wind;
out vec4 color;

vec3 worldPoint(vec3 p) {
  float ct = cos(angles.y), st = sin(angles.y);
  vec3 tilted = vec3(p.x, p.y * ct + p.z * st, p.z * ct - p.y * st);
  float cl = cos(angles.x), sl = sin(angles.x);
  return vec3(tilted.x * cl + tilted.z * sl, tilted.y, tilted.z * cl - tilted.x * sl);
}

float hash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.13, 0.71, 0.37));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + 1.0), f.x), f.y),
    f.z
  );
}

void main() {
  vec2 p = (gl_FragCoord.xy - canvasSize * 0.5) / radius;
  float d = length(p);
  if (d > 1.0) {
    float halo = (1.0 - smoothstep(1.0, 1.08, d)) * 0.28;
    color = vec4(0.23, 0.57, 0.85, halo);
    return;
  }

  vec3 normal = vec3(p, sqrt(max(0.0, 1.0 - dot(p, p))));
  vec3 point = worldPoint(normal);
  float latitude = asin(clamp(point.y, -1.0, 1.0));
  vec2 uv = vec2(0.5 + atan(point.x, point.z) / 6.28318531, 0.5 - latitude / 3.14159265);
  vec2 mapUv = (uv - 0.5) / mapFit + 0.5;
  bool hasArtwork = all(greaterThanEqual(mapUv, vec2(0.0))) && all(lessThanEqual(mapUv, vec2(1.0)));
  float water = hasArtwork ? 1.0 - texture(land, mapUv).r : 0.0;
  vec3 art = hasArtwork ? texture(artwork, mapUv).rgb : uncharted;
  if (surveyVisible && hasArtwork) { vec4 layer = texture(survey, mapUv); art = mix(art, layer.rgb, layer.a * 0.93); }
  vec3 sun = normalize(vec3(-0.48, 0.55, 1.0));
  float light = max(dot(normal, sun), 0.0);

  vec3 surface = art * (0.49 + 0.51 * light);
  // From orbit individual waves are subpixel. Use a broad, view-dependent
  // solar reflection rather than kilometre-scale repeating wave bands.
  // Preserve the artist's ocean colour, and leave analytical views alone.
  if (!surveyVisible && water > 0.0) {
    float halfLight = max(dot(normal, normalize(sun + vec3(0.0, 0.0, 1.0))), 0.0);
    float glint = pow(halfLight, 42.0);
    float shoulder = pow(halfLight, 8.0);
    float grazing = pow(1.0 - normal.z, 4.0);
    float grain = 0.0;
    if (opticalDetail.x > 0.0) {
      // Small non-periodic variations in reflected light. Fade to the
      // average when the projected radius is too small to resolve them.
      grain = (noise(point * 360.0 + vec3(0.019, -0.011, 0.015) * motionTime) - 0.5)
        * opticalDetail.x;
    }
    float pale = smoothstep(0.70, 0.94, min(art.r, min(art.g, art.b)));
    float reflection = water * (1.0 - pale * 0.85)
      * clamp(0.035 * shoulder + 0.24 * glint + 0.016 * grazing
        + 0.022 * grain * (0.2 + 0.8 * glint), 0.0, 0.30);
    surface = mix(surface, vec3(0.86, 0.92, 0.97) * (0.68 + 0.32 * light), reflection);
  }

  // Sample a slightly larger sphere for the cloud layer, above the painted map.
  vec2 cloudScreen = p / 1.018;
  vec3 air = worldPoint(vec3(cloudScreen, sqrt(1.0 - dot(cloudScreen, cloudScreen))));
  float absLat = abs(asin(clamp(air.y, -1.0, 1.0)));
  float direction = mix(mix(wind.x, wind.y, smoothstep(0.46, 0.59, absLat)), wind.z, smoothstep(0.98, 1.11, absLat));
  if (weatherVisible && !surveyVisible) {
    float drift = -motionTime * 0.009425 * direction;
    vec3 cloudPoint = vec3(air.x * cos(drift) + air.z * sin(drift), air.y,
      air.z * cos(drift) - air.x * sin(drift));
    // Curved, stretched multi-scale structures instead of a translucent
    // blanket. Coordinates are on the sphere, so there is no UV seam.
    vec3 q = cloudPoint * vec3(13.0, 25.0, 13.0);
    float bend = noise(cloudPoint * 5.7 + 8.3) - 0.5;
    q += bend * vec3(3.4, 1.5, -2.6);
    float broad = noise(q);
    float middle = noise(q * 2.65 + 6.1);
    float fine = noise(q * 6.1 - 3.3);
    float vapor = 0.51 * broad + 0.32 * middle + 0.17 * mix(0.5, fine, opticalDetail.y);

    vec3 local = hasArtwork ? texture(climate, mapUv).rgb : vec3(0.0);
    // The moving CPU atmosphere owns the weather envelope. An empty
    // cell stays clear; thinner margins break into filaments and gaps.
    float support = smoothstep(0.015, 0.21, local.r);
    float threshold = mix(0.76, 0.36, pow(local.r, 0.8));
    float cover = smoothstep(threshold - 0.045, threshold + 0.095, vapor);
    float core = smoothstep(threshold + 0.055, threshold + 0.23, vapor);
    float cloud = support * cover * mix(0.28, 0.95, core) * (0.64 + 0.36 * local.r);

    // A restrained sun-facing relief gives cloud tops depth while thin
    // edges stay translucent. Precipitation darkens clouds subtly.
    float relief = clamp(dot(vec2(dFdx(vapor), dFdy(vapor)), normalize(sun.xy))
      * radius * 0.018, -1.0, 1.0);
    vec3 cloudTint = mix(vec3(0.74, 0.81, 0.88), vec3(1.0, 0.99, 0.97), 0.30 + 0.70 * core);
    cloudTint *= clamp(0.88 + 0.12 * core + 0.10 * relief - 0.12 * local.g, 0.65, 1.0);
    surface *= 1.0 - 0.08 * cloud;
    surface = mix(surface, cloudTint * (0.64 + 0.36 * light), cloud);
    // Individual precipitation particles are not resolvable from orbit.
    // Snow/rain potential stays in the atmosphere model and close-up map.
  }
  float atmosphere = pow(1.0 - normal.z, 3.3) * 0.56;
  color = vec4(mix(surface, vec3(0.23, 0.52, 0.77), atmosphere), 1.0);
}`;

function shader(gl: WebGL2RenderingContext, type: number, source: string) {
  const result = gl.createShader(type);
  if (!result) throw new Error("Could not initialise globe graphics.");
  gl.shaderSource(result, source);
  gl.compileShader(result);
  if (gl.getShaderParameter(result, gl.COMPILE_STATUS)) return result;
  gl.deleteShader(result);
  throw new Error("Globe graphics are unavailable on this device.");
}

export function createGlobeRenderer(canvas: HTMLCanvasElement, image: HTMLImageElement) {
  const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: false, antialias: false, depth: false });
  if (!gl) throw new Error("Globe view needs WebGL 2. You can still explore this world on the flat map.");

  const program = gl.createProgram();
  const shaders: WebGLShader[] = [];
  const textures: WebGLTexture[] = [];
  const dispose = () => {
    textures.forEach((texture) => gl.deleteTexture(texture));
    shaders.forEach((item) => gl.deleteShader(item));
    gl.deleteProgram(program);
  };
  const bindTexture = (unit: number) => {
    const item = gl.createTexture();
    if (!item) throw new Error("The map texture could not be allocated.");
    textures.push(item);
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, item);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  };

  try {
    shaders.push(shader(gl, gl.VERTEX_SHADER, vertex));
    shaders.push(shader(gl, gl.FRAGMENT_SHADER, fragment));
    shaders.forEach((item) => gl.attachShader(program, item));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error("Globe graphics could not start.");
    gl.useProgram(program);

    const source = document.createElement("canvas");
    const ctx = source.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("This browser could not prepare the map texture.");
    const limit = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), 4096);
    const scale = Math.min(1, limit / Math.max(image.naturalWidth, image.naturalHeight));
    source.width = Math.max(1, Math.round(image.naturalWidth * scale));
    source.height = Math.max(1, Math.round(image.naturalHeight * scale));
    ctx.drawImage(image, 0, 0, source.width, source.height);
    bindTexture(0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.uniform1i(gl.getUniformLocation(program, "artwork"), 0);

    const fit = globeMapFit(image.naturalWidth, image.naturalHeight);
    gl.uniform2f(gl.getUniformLocation(program, "mapFit"), ...fit);
    if (fit[0] < 1) gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.uniform3f(gl.getUniformLocation(program, "uncharted"), 0.09, 0.17, 0.23);

    // Imported artwork fallback. Accepted world geometry supersedes this when setClimate runs.
    const maskScale = Math.min(1, 1024 / Math.max(source.width, source.height));
    source.width = Math.max(1, Math.round(source.width * maskScale));
    source.height = Math.max(1, Math.round(source.height * maskScale));
    const { width, height } = source;
    ctx.drawImage(image, 0, 0, width, height);
    const mask = smoothMask(landMask(ctx.getImageData(0, 0, width, height).data, width, height), width, height);
    for (let i = 0; i < mask.length; i++) mask[i] *= 255;
    bindTexture(1);
    if (fit[0] < 1) gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, width, height, 0, gl.RED, gl.UNSIGNED_BYTE, mask);
    gl.uniform1i(gl.getUniformLocation(program, "land"), 1);

    bindTexture(2);
    if (fit[0] < 1) gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([96, 0, 0, 255]));
    gl.uniform1i(gl.getUniformLocation(program, "climate"), 2);
    const weather = gl.getUniformLocation(program, "weatherVisible");
    bindTexture(3);
    if (fit[0] < 1) gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
    gl.uniform1i(gl.getUniformLocation(program,"survey"),3);
    const surfaceUniform=gl.getUniformLocation(program,"surveyVisible");
    let survey:GlobeSurvey|null=null;
    let atmosphere:Atmosphere|null=null,atmosphereTerrain:GlobeTerrain|null=null,lastWeatherStep=-1;
    const wrap=fit[0]===1&&fit[1]===1;
    function uploadWeather(seconds:number){
      if(!atmosphere)return;
      const step=Math.floor(Math.max(0,seconds)/1.5);
      if(step===lastWeatherStep)return;
      lastWeatherStep=step;
      gl.activeTexture(gl.TEXTURE2);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,atmosphere.width,atmosphere.height,0,gl.RGBA,gl.UNSIGNED_BYTE,atmosphereFrame(atmosphere,step*1.5));
    }
    const climateScale = Math.min(1, 192 / Math.max(width, height));
    const climateWidth = Math.max(1, Math.round(width * climateScale));
    const climateHeight = Math.max(1, Math.round(height * climateScale));
    if (gl.getError() !== gl.NO_ERROR) throw new Error("The map image could not be loaded into globe view.");

    gl.uniform3f(gl.getUniformLocation(program, "wind"), windAt(0).dx, windAt(45).dx, windAt(75).dx);
    const size = gl.getUniformLocation(program, "canvasSize");
    const angles = gl.getUniformLocation(program, "angles");
    const radius = gl.getUniformLocation(program, "radius");
    const optics = gl.getUniformLocation(program, "opticalDetail");
    const time = gl.getUniformLocation(program, "motionTime");
    return {
      fit,
      setClimate(terrain: GlobeTerrain) {
        const artworkClimateMask = new Uint8Array(climateWidth * climateHeight);
        for (let y = 0; y < climateHeight; y++) {
          const row = Math.floor((y + 0.5) / climateHeight * height) * width;
          for (let x = 0; x < climateWidth; x++) {
            artworkClimateMask[y * climateWidth + x] = mask[row + Math.floor((x + 0.5) / climateWidth * width)] ? 1 : 0;
          }
        }
        const climateMask=geographyLandMask(terrain.geography,climateWidth,climateHeight,artworkClimateMask)!;
        const physicalMask=geographyLandMask(terrain.geography,width,height);
        gl.activeTexture(gl.TEXTURE1);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,width,height,0,gl.RED,gl.UNSIGNED_BYTE,physicalMask?physicalMask.map(v=>v*255):mask);
        survey=makeGlobeSurvey(climateMask,climateWidth,climateHeight,terrain,wrap);
        atmosphereTerrain=terrain;
        atmosphere=climateWidth>=2&&climateHeight>=2?buildAtmosphere(climateMask,climateWidth,climateHeight,terrain,wrap,null,survey):null;
        lastWeatherStep=-1;uploadWeather(0);
        gl.uniform3f(gl.getUniformLocation(program,"wind"),windAt(0,terrain.latitudes.wind).dx,windAt(45,terrain.latitudes.wind).dx,windAt(75,terrain.latitudes.wind).dx);
      },
      getSurvey(){return survey;},
      setWeatherSeason(phase:number|null,seasonal?:SeasonalField){
        if(!survey||!atmosphereTerrain||climateWidth<2||climateHeight<2)return;
        atmosphere=buildAtmosphere(survey.land,climateWidth,climateHeight,atmosphereTerrain,wrap,phase,survey,seasonal);
        lastWeatherStep=-1;
      },
      setSurface(surface:GlobeSurface,seasonal?:SeasonalField){
        const show=surface!=="artwork"&&!!survey&&(surface!=="elevation"||survey.hasElevation);
        gl.uniform1i(surfaceUniform,show?1:0);
        if(show&&survey&&surface!=="artwork"){gl.activeTexture(gl.TEXTURE3);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,survey.width,survey.height,0,gl.RGBA,gl.UNSIGNED_BYTE,globeSurfacePixels(survey,surface,seasonal));}
      },
      draw(view: GlobeView, seconds: number, showWeather: boolean) {
        if(showWeather)uploadWeather(seconds);
        gl.uniform1i(weather, showWeather && !!atmosphere ? 1 : 0);
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.uniform2f(size, canvas.width, canvas.height);
        gl.uniform2f(angles, view.longitude, view.latitude);
        const projectedRadius=globeRadius(canvas.width,canvas.height,view.zoom);
        gl.uniform1f(radius,projectedRadius);
        gl.uniform2f(optics,...globeOpticalDetail(projectedRadius));
        gl.uniform1f(time, seconds);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
