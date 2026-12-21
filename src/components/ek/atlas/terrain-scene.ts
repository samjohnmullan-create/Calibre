import type { Detail } from "./terrain-detail";
import { foamSheet, frames, stripHeight, stripWidth } from "./terrain-shores";
import type { TerrainScale } from "./terrain-scale";
import * as T from "three";
import type { Surface } from "./terrain-lab";
export type Controls = {
  physical: TerrainScale;
  detail: Detail | null;
  rivers: boolean;
  hour: number;
  cycle: boolean;
  clouds: number;
  waves: number;
  flow: HTMLCanvasElement;
  shore: Uint8Array;
  foam: number;
  speed: number;
  tilt: number;
  sun: number;
  relief: number;
  play: boolean;
  cx: number;
  cy: number;
  zoom: number;
};
export function createScene(
  canvas: HTMLCanvasElement,
  s: Surface,
  report: (fps: number) => void,
  fail: () => void,
) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
  });
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 80),
    scene = new T.Scene();
  const aspect = s.canvas.width / s.canvas.height;
  const geometry = new T.PlaneGeometry(2, 2 / aspect, s.cols - 1, s.rows - 1);
  const texture = new T.CanvasTexture(s.canvas);
  texture.colorSpace = T.SRGBColorSpace;
  const seed = new Uint8Array(256 * 256);
  let random = 123456;
  for (let i = 0; i < seed.length; i++) {
    random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
    seed[i] = random >>> 24;
  }
  const noiseMap = new T.DataTexture(seed, 256, 256, T.RedFormat);
  noiseMap.wrapS = noiseMap.wrapT = T.RepeatWrapping;
  noiseMap.magFilter = noiseMap.minFilter = T.LinearFilter;
  noiseMap.needsUpdate = true;
  const flow = new T.CanvasTexture(s.canvas);
  const sheet = new T.DataTexture(
    foamSheet(),
    stripWidth,
    stripHeight * frames,
  );
  sheet.magFilter = sheet.minFilter = T.LinearFilter;
  sheet.wrapS = T.RepeatWrapping;
  sheet.needsUpdate = true;
  const styles = new T.DataTexture(null, s.canvas.width, s.canvas.height);
  styles.magFilter = styles.minFilter = T.LinearFilter;
  styles.flipY = true;
  let zoomTile: T.CanvasTexture | null = null;
  const uniforms = {
    tile: { value: texture },
    crop: { value: new T.Vector4() },
    sheet: { value: sheet },
    styles: { value: styles },
    foamAmount: { value: 1 },
    surfTime: { value: 0 },
    extent: { value: new T.Vector2() },
    origin: { value: new T.Vector2() },
    turn: { value: new T.Vector2() },
    waveWidth: { value: 9 },
    grain: { value: noiseMap },
    field: { value: flow },
    hour: { value: 12 },
    clouds: { value: 0 },
    waves: { value: 1 },
    art: { value: texture },
    clock: { value: 0 },
    lightDir: { value: new T.Vector3() },
  };
  const mat = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    side: T.DoubleSide,
    vertexShader: `varying vec2 p;varying vec3 n;void main(){p=uv;n=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform vec2 extent,origin,turn; uniform float waveWidth;uniform vec4 crop;uniform sampler2D tile,art,field,grain,sheet,styles;uniform float surfTime,foamAmount;uniform float hour,clouds,waves;uniform float clock;uniform vec3 lightDir;varying vec2 p;varying vec3 n;
 float noise2(vec2 v){return texture2D(grain,v/256.).r;}
 float cloudAt(vec2 v){return smoothstep(.56,.84,noise2(v)*.57+noise2(v*2.6)*.25+noise2(v*6.)*.12+noise2(v*15.)*.06);}
 vec3 strip(float along,float crossShore,float frame){
 float row=(mod(frame,${frames}.0)+(crossShore*${stripHeight - 1}.0+.5)/${stripHeight}.0)/${frames}.0;
 return texture2D(sheet,vec2(along,row)).rgb;
 }
 void main(){
 vec4 c=texture2D(art,p);
 if(crop.z>0.){
 vec2 uv=(vec2(p.x,1.-p.y)-crop.xy)/crop.zw;
 if(all(greaterThanEqual(uv,vec2(0.)))&&all(lessThanEqual(uv,vec2(1.))))c=texture2D(tile,vec2(uv.x,1.-uv.y));
 }
 vec3 f=texture2D(field,p).rgb;
 float sea=smoothstep(.03,.15,f.b);
 float coast=smoothstep(.16,1.,f.b);
 vec2 river=f.rg*2.-1.;
 float day=cos((hour-12.)*.261799);
 float daylight=smoothstep(-.32,.35,day);
 float dusk=1.-smoothstep(.0,.45,abs(day));
 vec3 light=normalize(vec3(lightDir.xy,max(.12,day)));
 float shade=.58+.58*max(0.,dot(normalize(n),light));
 // Advect two irregular ripple fields. Distance only limits surf coverage.
 vec2 local=vec2(p.x,1.-p.y)*extent;
 vec2 world=origin+vec2(dot(local,vec2(turn.x,-turn.y)),dot(local,turn.yx));
 float footprint=max(length(dFdx(local)),length(dFdy(local)));
 float lod=smoothstep(.55,3.,waveWidth/max(footprint,.0001));
 vec2 waterUV=world/waveWidth;
 if(lod>0. && sea>0. && waves>0.){
 vec2 drift=vec2(clock*.67,clock*.19);
 float swell=noise2(waterUV*vec2(.28,.52)+drift);
 float chop=noise2(waterUV*vec2(.76,1.7)-drift*1.45+swell*1.9);
 float fleck=noise2(waterUV*vec2(1.53,2.9)+drift*2.1+chop);
 float ripple=.45*chop+.35*fleck+.2*swell;
 float foam=0.;
 if(coast>0. && foamAmount>0.){
 vec4 zone=texture2D(styles,p);
 float along=dot(waterUV,vec2(.086,.069))+.23*noise2(waterUV*.27);
 float offset=noise2(waterUV*.2)*.84;
 float at=(surfTime*.19+offset)*${frames}.0;
 float spray=noise2(waterUV*5.7+drift*.62);
 float distanceOut=clamp(1.-zone.a+(chop-.5)*.13+(spray-.5)*.24,0.,1.);
 vec3 masks=mix(strip(along,distanceOut,floor(at)),strip(along,distanceOut,floor(at)+1.),fract(at));
 foam=dot(zone.rgb,masks)*foamAmount*(.2+.8*smoothstep(.18,.77,spray))*smoothstep(.0,.17,zone.a);
 }
 
 c.rgb*=mix(shade,1.+lod*waves*.18*(ripple-.5),sea);
 c.rgb+=lod*waves*sea*(vec3(.026,.048,.055)*smoothstep(.67,.94,ripple)+foam*vec3(.67,.81,.80));
 }else{c.rgb*=mix(shade,1.,sea);}
 c.rgb+=vec3(.32,.41,.46)*pow(clamp(dot(river,vec2(cos(clock*3.),sin(clock*3.))),0.,1.),4.);
 if(clouds>0. && footprint<80000.){
 float farMix=smoothstep(130.,1800.,footprint);
 vec2 q=world/3200.+vec2(clock*.007,clock*.003);
 vec2 high=world/160000.+vec2(clock*.00017,clock*.00008);
 vec2 planet=world/1700000.+vec2(clock*.00003,clock*.00001);
 float wide=smoothstep(2500.,18000.,footprint);
 float cover=clouds*(1.-smoothstep(35000.,80000.,footprint));
 float cloud=mix(cloudAt(q),mix(cloudAt(high),cloudAt(planet),wide),farMix);
 float shadow=mix(cloudAt(q+vec2(.085,.13)),mix(cloudAt(high+vec2(.01,.02)),cloudAt(planet+vec2(.01,.02)),wide),farMix);
 c.rgb*=1.-.36*cover*shadow;
 c.rgb=mix(c.rgb,vec3(.93,.96,1.),cover*cloud*.84);
 }
 c.rgb*=mix(vec3(.08,.14,.29),vec3(1.),daylight)*mix(vec3(1.),vec3(1.32,.73,.46),dusk);
 gl_FragColor=c;
 #include <colorspace_fragment>
 }`,
  });
  const mesh = new T.Mesh(geometry, mat);
  scene.add(mesh);
  let cycleStart = 0,
    frame = 0,
    last = 0,
    begin = 0,
    count = 0,
    disposed = false,
    settings: Controls | undefined,
    heights: Float32Array | undefined;
  function render(time: number) {
    frame = 0;
    if (disposed || !settings) return;
    const mpp =
      (settings.physical.frame.metres * camera.right) /
      (Math.max(1, canvas.width) * camera.zoom);
    const distant =
      mpp >
        Math.max(settings.physical.surf * 2, settings.clouds > 0 ? 80000 : 0) &&
      !settings.cycle &&
      !settings.rivers;
    if (distant && settings.play) {
      last = begin = count = 0;
      report(-1);
    }
    if (settings.play && !distant) {
      if (last) {
        const dt = Math.min(0.1, (time - last) / 1000);
        uniforms.clock.value += dt;
        uniforms.surfTime.value += dt * settings.speed;
      }
      last = time;
      if (!begin) begin = time;
      if (time - begin >= 1000) {
        const fps = Math.round((count * 1000) / (time - begin));
        report(fps);
        if (fps < 23 && renderer.getPixelRatio() > 0.8 && !document.hidden) {
          renderer.setPixelRatio(Math.max(0.8, renderer.getPixelRatio() * 0.8));
        }
        begin = time;
        count = 0;
      }
      count++;
    }
    uniforms.hour.value =
      settings.hour +
      (settings.cycle ? (uniforms.clock.value - cycleStart) * 0.4 : 0);
    renderer.render(scene, camera);
    if (settings.play && !distant) frame = requestAnimationFrame(render);
  }
  function schedule() {
    if (!disposed && !frame) frame = requestAnimationFrame(render);
  }
  function size() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
    renderer.setSize(w, h, false);
    const ratio = w / h,
      half = Math.max(1 / aspect, 1 / ratio) / 0.95;
    camera.left = -half * ratio;
    camera.right = half * ratio;
    camera.top = half;
    camera.bottom = -half;
    camera.updateProjectionMatrix();
    schedule();
  }
  const observer = new ResizeObserver(size);
  observer.observe(canvas);
  size();
  const lost = () => fail();
  canvas.addEventListener("webglcontextlost", lost);
  return {
    pick(x: number, y: number): [number, number] | null {
      const r = canvas.getBoundingClientRect(),
        caster = new T.Raycaster();
      caster.setFromCamera(
        new T.Vector2(
          ((x - r.left) / r.width) * 2 - 1,
          1 - ((y - r.top) / r.height) * 2,
        ),
        camera,
      );
      const uv = caster.intersectObject(mesh)[0]?.uv;
      return uv ? [uv.x, 1 - uv.y] : null;
    },
    update(art: HTMLCanvasElement, z: Float32Array, next: Controls) {
      if (styles.image.data !== next.shore) {
        styles.image.data = next.shore;
        styles.needsUpdate = true;
      }
      uniforms.foamAmount.value = next.foam;
      const d = next.detail;
      if (d && zoomTile?.image !== d.canvas) {
        zoomTile?.dispose();
        zoomTile = new T.CanvasTexture(d.canvas);
        zoomTile.colorSpace = T.SRGBColorSpace;
        uniforms.tile.value = zoomTile;
        uniforms.crop.value.set(d.x, d.y, d.w, d.h);
      } else if (!d && zoomTile) {
        zoomTile.dispose();
        zoomTile = null;
        uniforms.tile.value = texture;
        uniforms.crop.value.set(0, 0, 0, 0);
      }
      if (flow.image !== next.flow) {
        flow.image = next.flow;
        flow.needsUpdate = true;
      }
      const { frame, surf } = next.physical;
      uniforms.extent.value.set(frame.metres, frame.metres / aspect);
      uniforms.turn.value.set(Math.cos(frame.angle), Math.sin(frame.angle));
      uniforms.origin.value.set(...frame.origin);
      uniforms.waveWidth.value = surf;
      uniforms.clouds.value = next.clouds;
      uniforms.waves.value = next.waves;
      if (texture.image !== art) {
        texture.image = art;
        texture.needsUpdate = true;
      }
      if (heights !== z || settings?.relief !== next.relief) {
        const pos = geometry.getAttribute("position");
        for (let i = 0; i < z.length; i++)
          pos.setZ(i, z[i] * next.relief * 0.42);
        pos.needsUpdate = true;
        geometry.computeVertexNormals();
        geometry.computeBoundingSphere();
        heights = z;
      }
      if (settings?.play !== next.play) last = begin = count = 0;
      if (!settings?.cycle && next.cycle) cycleStart = uniforms.clock.value;
      settings = next;
      const angle = (next.sun * Math.PI) / 180;
      uniforms.lightDir.value
        .set(Math.cos(angle), Math.sin(angle), 0.95)
        .normalize();
      mesh.rotation.x = (-next.tilt * Math.PI) / 180;
      camera.position.set(
        2 * next.cx - 1,
        ((1 - 2 * next.cy) / aspect) * Math.cos(mesh.rotation.x),
        40,
      );
      camera.zoom = next.zoom;
      camera.updateProjectionMatrix();
      schedule();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      canvas.removeEventListener("webglcontextlost", lost);
      geometry.dispose();
      zoomTile?.dispose();
      texture.dispose();
      flow.dispose();
      sheet.dispose();
      styles.dispose();
      noiseMap.dispose();
      mat.dispose();
      renderer.dispose();
    },
  };
}
