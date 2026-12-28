import * as THREE from 'three';

// Same numbers as the film, z is up. A = matatu wall, B = giraffe wall.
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
function scrap(json) {
  const raw = Uint8Array.from(atob(json.data), c => c.charCodeAt(0)).buffer, n = new DataView(raw).getUint32(0, true);
  const H = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, n)));
  const read = (T, [o, c]) => new T(raw.slice(4 + n + o, 4 + n + o + c * T.BYTES_PER_ELEMENT));
  const M = patch(new THREE.MeshStandardMaterial({ envMap: shine, envMapIntensity: .55, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide }), {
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
  const add = (g, kinds, place, seed) => {
    const c = kinds.length, col = new Float32Array(c * 3), mat = new Float32Array(c * 4), mesh = new THREE.InstancedMesh(g, M, c);
    for (let i = 0; i < c; i++) {
      const p = PAINT[H.mats[kinds[i]]];
      col.set(p.slice(0, 3), i * 3); mat.set([p[3], p[4], p[5], (i * .618034 + seed * .37) % 1], i * 4); mesh.setMatrixAt(i, place(i));
    }
    g.setAttribute('aCol', new THREE.InstancedBufferAttribute(col, 3)); g.setAttribute('aMat', new THREE.InstancedBufferAttribute(mat, 4));
    mesh.castShadow = true; mesh.frustumCulled = false; scene.add(mesh);
  };
  const m = new THREE.Matrix4(), v = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  H.shapes.forEach((h, k) => {
    const g = new THREE.BufferGeometry(), t = read(Float32Array, h.t);
    g.setAttribute('position', new THREE.BufferAttribute(read(Float32Array, h.p), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(read(Int8Array, h.nr), 4, true));
    g.setIndex(new THREE.BufferAttribute(read(Uint16Array, h.i), 1));
    add(g, read(Uint8Array, h.m), i => { const o = i * 8; return m.compose(v.set(t[o], t[o + 1], t[o + 2]), q.set(t[o + 3], t[o + 4], t[o + 5], t[o + 6]), s.setScalar(t[o + 7])); }, k);
  });
  const t = read(Float32Array, H.fill.t); // small shards and rods that close the last gaps
  add(new THREE.BoxGeometry().translate(.5, .5, .5), read(Uint8Array, H.fill.m), i => {
    const o = i * 12; return m.set(t[o], t[o + 3], t[o + 6], t[o + 9], t[o + 1], t[o + 4], t[o + 7], t[o + 10], t[o + 2], t[o + 5], t[o + 8], t[o + 11], 0, 0, 0, 1);
  }, 99);
}

// ang is where the lamp is, want is where it is heading
let ang = START, want = START, vel = 0, held = false, sliding = false, touched = false, ready = false, last = 0, dirty = true, hold = 0;
const got = { a: false, b: false };
const amber = new THREE.Color(1, .66, .32), pink = new THREE.Color(1, .50, .27);
const POSE = [ // giraffe side, middle, matatu side: azimuth, radius, height, target xyz, half width of view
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
function found(id, name, line) {
  if (got[id]) return;
  got[id] = true; $(id).textContent = name; $(id).className = 'got'; play(id);
  say.textContent = got.a && got.b ? 'Same junk, two shadows' : line;
}
function frame(t) {
  requestAnimationFrame(frame);
  if (!ready || document.hidden) return;
  const dt = Math.min(.04, Math.max(.001, (t - last) / 1000)); last = t;
  if (!touched && !calm && t < 40000) want = START + Math.sin(t / 1100) * 9;
  const s = held ? near(want) : null, goal = s !== null && Math.abs(want - s) < 3 ? s : want; // gentle magnet on each picture
  const w = held ? 16 : 6, old = ang;
  vel += (w * w * (goal - ang) - 2 * (held ? 1 : .8) * w * vel) * dt;
  ang += vel * dt;
  if (Math.abs(goal - ang) < .02 && Math.abs(vel) < .3) { ang = goal; vel = 0; }
  const on = Math.abs(ang - A) < .5 ? 'a' : Math.abs(ang - B) < .5 ? 'b' : null;
  hold = on ? hold + dt : 0;
  if (touched && hold > .2) on === 'a' ? found('a', 'Matatu', 'A Nairobi matatu. One more to find') : found('b', 'Giraffes', 'Giraffes under an acacia. One more to find');
  if (ang !== old || dirty) { draw(); dirty = false; if (!sliding) slider.value = toSlider(ang); }
}
function size() { renderer.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; dirty = true; }

// Drag anywhere, use the slider, or press the arrow keys on it.
let px = 0;
const begin = () => { if (!touched) { touched = true; want = ang; } };
const settle = () => { held = sliding = false; const s = near(want); if (s !== null) want = s; canvas.classList.remove('drag'); };
canvas.addEventListener('pointerdown', e => { if (!ready) return; begin(); held = true; px = e.clientX; want = ang; canvas.setPointerCapture(e.pointerId); canvas.classList.add('drag'); });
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

// Sound is made on the spot and stays off until asked for.
let ac = null, loud = false;
$('snd').addEventListener('click', () => {
  loud = !loud; ac ??= new AudioContext(); loud ? ac.resume() : ac.suspend();
  $('snd').textContent = loud ? 'Sound is on' : 'Sound is off'; $('snd').setAttribute('aria-pressed', loud);
  if (loud && ang === A) play('a'); if (loud && ang === B) play('b');
});
function tone(f, t, d, v, type, cut) {
  const o = ac.createOscillator(), g = ac.createGain(), l = ac.createBiquadFilter(), s = ac.currentTime + t;
  o.type = type; o.frequency.value = f; l.frequency.value = cut;
  g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(v, s + .012);
  if (type === 'sine') g.gain.exponentialRampToValueAtTime(.0005, s + d); else { g.gain.setValueAtTime(v, s + d - .03); g.gain.linearRampToValueAtTime(0, s + d); }
  o.connect(l).connect(g).connect(ac.destination); o.start(s); o.stop(s + d + .02);
}
function play(which) {
  if (!loud) return;
  if (which === 'a') for (const [t, d] of [[.05, .13], [.25, .32]]) for (const f of [392, 494]) tone(f, t, d, .09, 'sawtooth', 2600);
  else [293.7, 349.2, 440, 523.3].forEach((f, i) => tone(f, .05 + i * .15, 1.6, .16, 'sine', 6000));
}

try {
  stage();
  const [w, f, j] = await Promise.all([texture('wall.jpg'), texture('floor.jpg'), fetch('sculpture.json').then(r => { if (!r.ok) throw Error(`sculpture ${r.status}`); return r.json(); })]);
  room(w, f); scrap(j); size(); addEventListener('resize', size);
  ready = true; draw(); canvas.classList.add('on'); say.textContent = 'Drag to move the light';
  requestAnimationFrame(frame);
} catch (e) {
  console.error(e);
  say.textContent = 'The 3D scene could not start here. This is how it looks.';
  const d = document.createElement('div'); d.id = 'fail'; canvas.replaceWith(d); document.querySelector('footer').remove();
}
