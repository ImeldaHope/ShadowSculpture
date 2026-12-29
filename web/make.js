import * as THREE from 'three';
import { silhouette, pair } from './pile.js';

// The room, lamp and scrap paint are the same as in app.js. What differs is that the pile is built on the spot.

// Same numbers as the film, z is up. A = wall of the first picture, B = wall of the second.
const DEG = Math.PI / 180, WALL = 5;
const A = Math.atan2(1, -.32) / DEG, B = Math.atan2(-.32, 1) / DEG;
const MAX = A + 15, MIN = B - 15, START = 45;
const centre = new THREE.Vector3(-.05, -.05, .85);
const $ = id => document.getElementById(id);
const canvas = $('c'), say = $('say'), slider = $('lamp');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t;

// Light 0 is the lamp, seen through a round hole. The other lights only touch the scrap, never the room.
const hook = 'getDirectionalLightInfo( directionalLight, directLight );';
if (!THREE.ShaderChunk.lights_fragment_begin.includes(hook)) console.warn('three.js changed: lamp hole not applied');
THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace(hook, `${hook}
  #if UNROLLED_LOOP_INDEX == 0
    directLight.color *= hole( vWP );
  #elif defined( WALLS )
    directLight.color *= 0.0;
  #endif`);
const shared = { uDir: { value: new THREE.Vector3() }, uC: { value: centre }, uPool: { value: new THREE.Vector3() }, uLamp: { value: new THREE.Color() } };
const head = `varying vec3 vWP; uniform vec3 uDir,uC,uPool,uLamp;
float hole(vec3 p){vec3 d=p-uC; d-=dot(d,uDir)*uDir; return 1.-smoothstep(2.25,2.40,length(d));}`;
function patch(m, { walls, vh = '', v = '', fh = '', f = {} }) {
  if (walls) m.defines = { ...m.defines, WALLS: 1 };
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, shared);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP;\n${vh}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
      #ifdef USE_INSTANCING
        vWP=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
      #else
        vWP=(modelMatrix*vec4(transformed,1.)).xyz;
      #endif
      ${v}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${head}\n${fh}`);
    for (const [k, code] of Object.entries(f)) s.fragmentShader = s.fragmentShader.replace(k, `${k}\n${code}`);
  };
  m.customProgramCacheKey = () => vh + v + fh + JSON.stringify(f);
  return m;
}

let renderer, scene, cam, lamp, shine;
function stage() {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x080504);
  cam = new THREE.PerspectiveCamera(40, 1, .5, 60);
  cam.up.set(0, 0, 1);

  lamp = new THREE.DirectionalLight(0xffffff, 9);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(3072, 1024);
  Object.assign(lamp.shadow.camera, { left: -2.75, right: 2.75, top: .9, bottom: -.95, near: 1, far: 22 });
  lamp.shadow.camera.up.set(0, 0, 1);
  lamp.shadow.radius = 3.5;
  lamp.shadow.bias = -.0006;
  lamp.target.position.copy(centre);
  const key = new THREE.DirectionalLight(0xffd9ac, 1.5), rim = new THREE.DirectionalLight(0x86b4ff, 1.7);
  key.position.set(-5.5, -2, 4.5);
  rim.position.set(3.2, 3.4, 4.2);
  const fill = new THREE.HemisphereLight(0x7a6458, 0x3a2418, 1.5);
  fill.position.set(0, 0, 1);
  scene.add(lamp, lamp.target, key, rim, fill);

  // A few glowing boxes, only so bare metal has something to reflect.
  const s = new THREE.Scene(), g = new THREE.BoxGeometry();
  for (const [c, power, at, size] of [[0xffb060, 5, [-6, -4, 5], [4, 4, 1]], [0x6f9cff, 5, [6, 5, 5], [3, 5, 1]], [0x3a2212, 1, [0, 0, -5], [30, 30, 1]], [0xffe0b0, 3, [0, -9, 2], [3, .5, 5]]]) {
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(power) }));
    m.position.set(...at); m.scale.set(...size); s.add(m);
  }
  const p = new THREE.PMREMGenerator(renderer);
  shine = p.fromScene(s, .03).texture;
  p.dispose();
}

const texture = url => new THREE.TextureLoader().loadAsync(url).then(t => {
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; t.anisotropy = 8; return t;
});
// Light bouncing off the bright circle back into the room.
const bounce = (n, power, ground = '0.') => `{ vec3 L=uPool-vWP; float q=dot(L,L);
  totalEmissiveRadiance+=diffuseColor.rgb*uLamp*${power}*max(dot(normalize(L),${n}),0.)*smoothstep(.3,1.2,dot(L,${n})+${ground})/(1.6+q)*vec3(1.,.72,.45); }`;
function room(wallMap, floorMap) {
  const V = (...a) => new THREE.Vector3(...a), x = V(1, 0, 0), y = V(0, 1, 0), z = V(0, 0, 1);
  const quad = (o, u, v, w, h, uv) => {
    const n = u.clone().cross(v), P = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) => o.clone().addScaledVector(u, a * w).addScaledVector(v, b * h)), g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P.flatMap(p => p.toArray()), 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(P.flatMap(() => n.toArray()), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(P.flatMap(p => uv(p)), 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    return g;
  };
  const plaster = n => patch(new THREE.MeshStandardMaterial({ map: wallMap, roughness: .92, bumpMap: wallMap, bumpScale: 1.2 }), { walls: true, f: { '#include <emissivemap_fragment>': bounce(n, '5.') } });
  const cement = patch(new THREE.MeshStandardMaterial({ map: floorMap, roughness: .6 }), { walls: true, f: { '#include <emissivemap_fragment>': `${bounce('vec3(0.,0.,1.)', '16.', '1.')}
    { vec3 vd=normalize(vWP-cameraPosition), r=vec3(vd.xy,-vd.z); // soft mirror image of the bright circle
      float t=min((${WALL}.-vWP.x)/max(r.x,1e-3),(${WALL}.-vWP.y)/max(r.y,1e-3));
      vec3 h=vWP+r*t-uC; h-=dot(h,uDir)*uDir; float soft=.12+t*.16;
      totalEmissiveRadiance+=uLamp*vec3(1.,.66,.36)*(1.-smoothstep(2.35-soft,2.35+soft,length(h)))*(.018+.42*pow(max(1.+vd.z,0.),4.))*exp(-t*.16); }` } });
  for (const m of [
    new THREE.Mesh(quad(V(-20, WALL, 0), x, z, 25, 20, p => [(p.x + 11) / 16, p.z / 8]), plaster('vec3(0.,-1.,0.)')),
    new THREE.Mesh(quad(V(WALL, WALL, 0), V(0, -1, 0), z, 25, 20, p => [(p.y + 11) / 16 - .125, p.z / 8]), plaster('vec3(-1.,0.,0.)')),
    new THREE.Mesh(quad(V(-20, -20, 0), x, y, 25, 25, p => [(p.x + 11) / 16, (p.y + 11) / 16]), cement)
  ]) { m.receiveShadow = true; scene.add(m); }
}

// Chipped paint over rust, worked out per pixel, so no scrap textures need to download.
const PAINT = { // red, green, blue, metal, rough, how much has rusted
  steel: [.50, .51, .53, 1, .32, .25], rust: [.30, .11, .035, .2, .85, .95], rust2: [.16, .06, .03, .2, .88, .9], red: [.70, .025, .02, 0, .36, .42], yellow: [.92, .46, .015, 0, .36, .4],
  teal: [.01, .36, .38, 0, .36, .4], brass: [.80, .52, .18, 1, .3, .1], dark: [.055, .055, .06, .8, .45, .3], green: [.02, .30, .07, 0, .38, .42], cream: [.80, .70, .50, 0, .42, .42]
};
function scrapPaint() {
  return patch(new THREE.MeshStandardMaterial({ envMap: shine, envMapIntensity: .55, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide }), {
    vh: 'attribute vec3 aCol; attribute vec4 aMat; varying vec3 vCol; varying vec4 vMat;', v: 'vCol=aCol; vMat=aMat;',
    fh: `varying vec3 vCol; varying vec4 vMat; float chip;
      float h3(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
      float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
        return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}`,
    f: {
      '#include <color_fragment>': `vec3 q=vWP*30.+vMat.w*37.; float a=n3(q)*.55+n3(q*2.3)*.3+n3(q*5.1)*.15, th=.74-.5*vMat.z; chip=smoothstep(th,th+.04,a);
        vec3 ru=mix(vec3(.085,.026,.012),vec3(.40,.13,.032),smoothstep(.3,.7,n3(q*3.1))); diffuseColor.rgb=mix(vCol*(.62+.6*fract(vMat.w*7.3)),ru,chip);`,
      '#include <roughnessmap_fragment>': 'roughnessFactor=mix(vMat.y,.9,chip);',
      '#include <metalnessmap_fragment>': 'metalnessFactor=mix(vMat.x,.15,chip);'
    }
  });
}

let kit = null, meshes = [], paint = null; // kit: the scrap shapes from the film
function unpack(json) {
  const raw = Uint8Array.from(atob(json.data), c => c.charCodeAt(0)).buffer, n = new DataView(raw).getUint32(0, true);
  const H = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, n)));
  const read = (T, [o, c]) => new T(raw.slice(4 + n + o, 4 + n + o + c * T.BYTES_PER_ELEMENT));
  kit = { mats: H.mats, shapes: H.shapes.map(h => ({ n: h.n, p: read(Float32Array, h.p), nr: read(Int8Array, h.nr), i: read(Uint16Array, h.i), m: read(Uint8Array, h.m) })) };
}
function show(pile) {
  for (const o of meshes) { scene.remove(o); o.geometry.dispose(); o.dispose(); }
  meshes = [];
  paint ??= scrapPaint();
  const add = (g, kinds, place, seed) => {
    const c = kinds.length;
    if (!c) return;
    const col = new Float32Array(c * 3), mat = new Float32Array(c * 4), mesh = new THREE.InstancedMesh(g, paint, c);
    for (let i = 0; i < c; i++) {
      const p = PAINT[kit.mats[kinds[i]]];
      col.set(p.slice(0, 3), i * 3); mat.set([p[3], p[4], p[5], (i * .618034 + seed * .37) % 1], i * 4); mesh.setMatrixAt(i, place(i));
    }
    g.setAttribute('aCol', new THREE.InstancedBufferAttribute(col, 3)); g.setAttribute('aMat', new THREE.InstancedBufferAttribute(mat, 4));
    mesh.castShadow = true; mesh.frustumCulled = false; scene.add(mesh); meshes.push(mesh);
  };
  const m = new THREE.Matrix4(), v = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  pile.shapes.forEach(({ t, m: kinds }, k) => {
    const h = kit.shapes[k], g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(h.p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(h.nr, 4, true)); g.setIndex(new THREE.BufferAttribute(h.i, 1));
    add(g, kinds, i => { const o = i * 8; return m.compose(v.set(t[o], t[o + 1], t[o + 2]), q.set(t[o + 3], t[o + 4], t[o + 5], t[o + 6]), s.setScalar(t[o + 7])); }, k);
  });
  const t = pile.fill.t;
  add(new THREE.BoxGeometry().translate(.5, .5, .5), pile.fill.m, i => {
    const o = i * 12; return m.set(t[o], t[o + 3], t[o + 6], t[o + 9], t[o + 1], t[o + 4], t[o + 7], t[o + 10], t[o + 2], t[o + 5], t[o + 8], t[o + 11], 0, 0, 0, 1);
  }, 99);
}

// ang is where the lamp is, want is where it is heading
let ang = START, want = START, vel = 0, held = false, sliding = false, touched = false, playing = false, last = 0, began = 0, dirty = true, hold = 0;
let got = { a: false, b: false };
const amber = new THREE.Color(1, .66, .32), pink = new THREE.Color(1, .50, .27);
const POSE = [ // second picture, middle, first picture: azimuth, radius, height, target xyz, half width of view
  [197, 8.3, 5.7, 2.95, -1.2, .62, .315], [225, 10.4, 5.0, .75, .75, .85, .40], [253, 8.2, 5.7, -1.2, 2.95, .62, .315]];
function aimCamera(k) {
  const i = k < .5 ? 0 : 1, f = k < .5 ? k * 2 : k * 2 - 1, e = f * f * (3 - 2 * f), p = POSE[i].map((x, n) => mix(x, POSE[i + 1][n], n ? e : f));
  cam.position.set(p[1] * Math.cos(p[0] * DEG), p[1] * Math.sin(p[0] * DEG), p[2]);
  cam.lookAt(p[3], p[4], p[5]);
  cam.fov = 2 * Math.atan(Math.max(p[6] / cam.aspect, .43)) / DEG;
  cam.updateProjectionMatrix();
}
function draw() {
  const d = shared.uDir.value.set(Math.cos(ang * DEG), Math.sin(ang * DEG), 0), k = clamp((ang - B) / (A - B), 0, 1);
  lamp.position.copy(centre).addScaledVector(d, -8);
  lamp.color.copy(pink).lerp(amber, k);
  shared.uLamp.value.copy(lamp.color);
  const ty = d.y > .01 ? (WALL - centre.y) / d.y : 1e9, tx = d.x > .01 ? (WALL - centre.x) / d.x : 1e9;
  shared.uPool.value.copy(centre).addScaledVector(d, Math.min(tx, ty) - .25);
  aimCamera(k);
  renderer.render(scene, cam);
}
const toSlider = a => Math.round((MAX - a) / (MAX - MIN) * 1000), fromSlider = v => MAX - v / 1000 * (MAX - MIN);
const near = a => Math.abs(a - A) < 9 ? A : Math.abs(a - B) < 9 ? B : null;
function found(id) {
  if (got[id]) return;
  got[id] = true; $(id).className = 'got'; $(id).textContent = id === 'a' ? 'First' : 'Second';
  say.textContent = got.a && got.b ? 'Same junk, two shadows' : 'There it is. One more to find';
}
function frame(t) {
  requestAnimationFrame(frame);
  if (!playing || document.hidden) return;
  const dt = Math.min(.04, Math.max(.001, (t - last) / 1000)); last = t; began ||= t;
  if (!touched && !calm && t - began < 40000) want = START + Math.sin((t - began) / 1100) * 9;
  const s = held ? near(want) : null, goal = s !== null && Math.abs(want - s) < 3 ? s : want; // gentle magnet on each picture
  const w = held ? 16 : 6, old = ang;
  vel += (w * w * (goal - ang) - 2 * (held ? 1 : .8) * w * vel) * dt;
  ang += vel * dt;
  if (Math.abs(goal - ang) < .02 && Math.abs(vel) < .3) { ang = goal; vel = 0; }
  const on = Math.abs(ang - A) < .5 ? 'a' : Math.abs(ang - B) < .5 ? 'b' : null;
  hold = on ? hold + dt : 0;
  if (touched && hold > .2) found(on);
  if (ang !== old || dirty) { draw(); dirty = false; if (!sliding) slider.value = toSlider(ang); }
}
function size() { renderer.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; dirty = true; }

// Drag anywhere, use the slider, or press the arrow keys on it.
let px = 0;
const begin = () => { if (!touched) { touched = true; want = ang; } };
const settle = () => { held = sliding = false; const s = near(want); if (s !== null) want = s; canvas.classList.remove('drag'); };
canvas.addEventListener('pointerdown', e => { if (!playing) return; begin(); held = true; px = e.clientX; want = ang; canvas.setPointerCapture(e.pointerId); canvas.classList.add('drag'); });
canvas.addEventListener('pointermove', e => { if (!held) return; want = clamp(want - (e.clientX - px) / Math.min(innerWidth, 900) * 175, MIN, MAX); px = e.clientX; });
canvas.addEventListener('pointerup', settle);
canvas.addEventListener('pointercancel', settle);
slider.addEventListener('input', () => { begin(); held = sliding = true; want = fromSlider(+slider.value); });
slider.addEventListener('change', settle);
slider.addEventListener('keydown', e => {
  const d = { ArrowLeft: 4, ArrowDown: 4, ArrowRight: -4, ArrowUp: -4 }[e.key];
  if (!d) return;
  e.preventDefault(); begin(); want = clamp(want + d, MIN, MAX);
  for (const p of [A, B]) if (Math.abs(want - p) < 2) want = p;
});

// ---- choosing the two pictures. They are read here and never sent anywhere.
const slots = [1, 2].map(n => {
  const root = $(`slot${n}`), q = s => root.querySelector(s), slot = { n, root, file: q('input[type=file]'), level: q('input[type=range]'), flip: q('.flip'), text: q('.pick'), note: q('.note'), disc: q('canvas'), tune: q('.tune'), pixels: null, shape: null, flipped: false };
  slot.file.addEventListener('change', () => { if (slot.file.files[0]) open(slot, URL.createObjectURL(slot.file.files[0])); slot.file.value = ''; });
  slot.level.addEventListener('input', () => read(slot));
  slot.flip.addEventListener('click', () => { slot.flipped = !slot.flipped; read(slot); });
  root.addEventListener('dragover', e => { e.preventDefault(); root.classList.add('over'); });
  root.addEventListener('dragleave', () => root.classList.remove('over'));
  root.addEventListener('drop', e => { e.preventDefault(); root.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) open(slot, URL.createObjectURL(f)); });
  return slot;
});
for (const n of ['dragover', 'drop']) addEventListener(n, e => e.preventDefault()); // a missed drop must not leave the page

async function open(slot, url) {
  const turn = slot.turn = (slot.turn || 0) + 1, img = new Image();
  try {
    img.src = url;
    await img.decode();
    if (turn !== slot.turn) return;
    const w0 = img.naturalWidth || 600, h0 = img.naturalHeight || 600, k = Math.min(1, 700 / Math.max(w0, h0)), w = Math.max(16, Math.round(w0 * k)), h = Math.max(16, Math.round(h0 * k));
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, w, h);
    slot.pixels = g.getImageData(0, 0, w, h); slot.flipped = false; slot.level.value = 0;
    read(slot);
  } catch (e) {
    if (turn !== slot.turn) return;
    console.warn(e); slot.pixels = slot.shape = null; slot.note.textContent = 'This file did not open. Try a JPG or PNG.'; disc(slot); check();
  } finally { if (url.startsWith('blob:')) URL.revokeObjectURL(url); }
}
function read(slot) {
  if (!slot.pixels) return;
  const { data, width, height } = slot.pixels;
  slot.shape = silhouette(data, width, height, { level: +slot.level.value, flip: slot.flipped });
  slot.text.textContent = 'Change picture';
  slot.tune.hidden = false;
  slot.note.textContent = !slot.shape ? 'No clear shape here. Move the slider or swap.' : slot.shape.solid > .93 ? 'This is almost a plain block. Try Swap, or a picture on a plain background.' : '';
  disc(slot); check();
}
function disc(slot) { // the picture as it will look on the wall
  const c = slot.disc, g = c.getContext('2d'), S = c.width, floor = S * .80, s = slot.shape;
  g.clearRect(0, 0, S, S);
  g.save(); g.beginPath(); g.rect(0, 0, S, floor); g.clip();
  g.beginPath(); g.arc(S / 2, S / 2, S * .485, 0, 7); g.fillStyle = s ? '#f3d9a6' : '#5a432c'; g.fill();
  if (s) {
    const pic = new ImageData(s.w, s.h), t = Object.assign(document.createElement('canvas'), { width: s.w, height: s.h });
    for (let i = 0; i < s.m.length; i++) if (s.m[i]) pic.data.set([28, 16, 9, 255], i * 4);
    t.getContext('2d').putImageData(pic, 0, 0);
    const h = Math.min(S * .56, S * .72 * s.h / s.w), w = h * s.w / s.h;
    g.drawImage(t, S / 2 - w / 2, floor - h, w, h);
  } else { g.fillStyle = '#ffcf8a'; g.fillRect(S * .44, S * .445, S * .12, S * .012); g.fillRect(S * .494, S * .391, S * .012, S * .12); }
  g.restore();
}
function check() {
  const [a, b] = slots.map(s => s.shape), tips = a && b ? [] : ['Clear shapes on a plain background work best: logos, animals, buildings, words.'];
  $('build').disabled = !(a && b && kit);
  if (a && b) {
    const fitted = pair(a, b);
    fitted.forEach((f, i) => {
      const s = [a, b][i], wide = s.w / s.h / (f.W / f.H), name = i ? 'The second picture' : 'The first picture';
      if (f.struts) tips.push(`${name} has a gap, so a thin strut will hold its parts together.`);
      if (wide > 1.12) tips.push(`${name} is very wide, so it will be squeezed to fit.`);
      if (f.W / f.H < .3) tips.push(`${name} is very narrow, so the pile will be thin.`);
    });
    const [u, v] = fitted.map(f => f.W);
    if (Math.max(u, v) > 3 * Math.min(u, v)) tips.push(`${u < v ? 'The first picture' : 'The second picture'} will look small next to the wide one. Two pictures of similar shape work best.`);
  }
  $('tips').textContent = tips.join(' ');
}
$('example').addEventListener('click', () => { open(slots[0], 'examples/kicc.png'); open(slots[1], 'examples/elephant.png'); });

const make = (a, b, seed) => new Promise((done, fail) => {
  const job = { a, b, seed, shapes: kit.shapes.map(({ n, p, i, m }) => ({ n, p, i, m })) };
  const here = () => import('./pile.js').then(P => done(P.build(a, b, job.shapes, { seed }))).catch(fail); // where workers are not allowed
  let w;
  try { w = new Worker(new URL('pile.js', import.meta.url), { type: 'module' }); } catch { return here(); }
  w.onmessage = ({ data }) => { if (data.pile) { w.terminate(); done(data.pile); } else $('build').textContent = `Building, ${Math.round(data.progress * 100)}%`; };
  w.onerror = e => { e.preventDefault?.(); w.terminate(); here(); };
  w.postMessage(job);
});
$('build').addEventListener('click', async () => {
  const b = $('build'); b.disabled = true; b.textContent = 'Building';
  try {
    const [p, q] = pair(slots[0].shape, slots[1].shape), pile = await make(p, q, Math.random() * 1e9 | 0);
    show(pile);
    ang = want = START; vel = hold = began = 0; touched = false; got = { a: false, b: false };
    for (const id of ['a', 'b']) { $(id).textContent = '?'; $(id).className = ''; }
    say.textContent = 'Drag to move the light';
    $('setup').hidden = true; $('play').hidden = false; scrollTo(0, 0); document.body.classList.add('playing');
    playing = true; size(); draw(); canvas.classList.add('on'); slider.focus({ preventScroll: true });
  } catch (e) { console.error(e); $('tips').textContent = 'The pile could not be built. Try two other pictures.'; }
  b.textContent = 'Build the pile'; b.disabled = false;
});
$('back').addEventListener('click', () => { playing = false; canvas.classList.remove('on'); $('play').hidden = true; $('setup').hidden = false; document.body.classList.remove('playing'); $('build').focus(); });
$('save').addEventListener('click', () => {
  draw();
  canvas.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'two-shadows.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }, 'image/png');
});

slots.forEach(disc);
try {
  stage();
  const [w, f, j] = await Promise.all([texture('wall.jpg'), texture('floor.jpg'), fetch('sculpture.json').then(r => { if (!r.ok) throw Error(`scrap ${r.status}`); return r.json(); })]);
  room(w, f); unpack(j); size(); addEventListener('resize', size); check();
  requestAnimationFrame(frame);
} catch (e) { console.error(e); $('tips').textContent = 'The 3D scene could not start in this browser.'; }
