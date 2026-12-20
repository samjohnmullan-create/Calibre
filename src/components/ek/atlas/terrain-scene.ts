import * as T from "three";
import type { Surface } from "./terrain-lab";
export type Controls = {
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
  const uniforms = {
    art: { value: texture },
    clock: { value: 0 },
    lightDir: { value: new T.Vector3() },
  };
  const mat = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    side: T.DoubleSide,
    vertexShader: `varying vec2 p;varying vec3 n;void main(){p=uv;n=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform sampler2D art;uniform float clock;uniform vec3 lightDir;varying vec2 p;varying vec3 n;
 void main(){
 vec4 c=texture2D(art,p);
 float sea=smoothstep(.02,.12,c.b-c.r)*smoothstep(.0,.045,c.b-c.g+.03);
 float shade=.51+.72*max(0.,dot(normalize(n),lightDir));
 float wave=sin(p.y*510.+clock*2.7+sin(52.*p.x+clock)*2.)*sin(155.*p.x-clock*1.3+p.y*56.);
 vec2 q=p+vec2(clock*.009,clock*.003);
 float cloud=smoothstep(.75,1.9,sin(14.*q.x+sin(q.y*22.))+cos(17.*q.y-8.*q.x)+.23*sin(q.x*41.+q.y*48.));
 c.rgb*=mix(shade,1.+.12*wave,sea)*(1.-.24*cloud);
 c.rgb+=vec3(.04,.065,.08)*sea*pow(max(0.,wave),5.);
 gl_FragColor=c;
 #include <colorspace_fragment>
 }`,
  });
  const mesh = new T.Mesh(geometry, mat);
  scene.add(mesh);
  let frame = 0,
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
        report(Math.round((count * 1000) / (time - begin)));
        begin = time;
        count = 0;
      }
      count++;
    }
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
    update(art: HTMLCanvasElement, z: Float32Array, next: Controls) {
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
      mat.dispose();
      renderer.dispose();
    },
  };
}
