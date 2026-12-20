import * as T from "three";
import type { Surface } from "./terrain-lab";
export type Controls = {
  hour: number;
  cycle: boolean;
  clouds: number;
  waves: number;
  flow: HTMLCanvasElement;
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
  const uniforms = {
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
    fragmentShader: `uniform sampler2D art,field,grain;uniform float hour,clouds,waves;uniform float clock;uniform vec3 lightDir;varying vec2 p;varying vec3 n;
 float noise2(vec2 v){return texture2D(grain,v/256.).r;}
 float cloudAt(vec2 v){return smoothstep(.56,.84,noise2(v)*.57+noise2(v*2.6)*.25+noise2(v*6.)*.12+noise2(v*15.)*.06);}
 void main(){
 vec4 c=texture2D(art,p);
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
 vec2 drift=vec2(clock*.67,clock*.19);
 float swell=noise2(p*vec2(72.,105.)+drift);
 float chop=noise2(p*vec2(204.,372.)-drift*1.45+swell*1.9);
 float fleck=noise2(p*vec2(417.,630.)+drift*2.1+chop);
 float ripple=.45*chop+.35*fleck+.2*swell;
 float wash=noise2(p*vec2(104.,96.)+drift*.8+chop*.43);
 float foam=smoothstep(.44,.83,coast*.38+wash*.33+fleck*.24+chop*.16)*coast;
 c.rgb*=mix(shade,1.+waves*.18*(ripple-.5),sea);
 c.rgb+=waves*sea*(vec3(.026,.048,.055)*smoothstep(.67,.94,ripple)+foam*vec3(.20,.25,.23));
 c.rgb+=vec3(.32,.41,.46)*pow(clamp(dot(river,vec2(cos(clock*3.),sin(clock*3.))),0.,1.),4.);
 if(clouds>0.){
 vec2 q=p*6.+vec2(clock*.047,clock*.018);
 c.rgb*=1.-.36*clouds*cloudAt(q+vec2(.085,.13));
 c.rgb=mix(c.rgb,vec3(.93,.96,1.),clouds*cloudAt(q)*.84);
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
    if (settings.play) {
      if (last) uniforms.clock.value += Math.min(0.1, (time - last) / 1000);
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
    if (settings.play) frame = requestAnimationFrame(render);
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
      if (flow.image !== next.flow) {
        flow.image = next.flow;
        flow.needsUpdate = true;
      }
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
      texture.dispose();
      flow.dispose();
      noiseMap.dispose();
      mat.dispose();
      renderer.dispose();
    },
  };
}
