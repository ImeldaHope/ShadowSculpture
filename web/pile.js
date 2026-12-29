// Turns two pictures into one floating pile of scrap whose shadows are those two pictures.
// Runs in the browser as a worker. Nothing here touches the network.
export const PX = .005, SLANT = .32, MID = -.066; // metres per cell, light slant, middle of the lit circle
const DET = 1 - SLANT * SLANT, MAXW = 3.7, MAXH = 1.6, MINH = .95;

export function random(seed) { // small repeatable random numbers
  let a = seed >>> 0;
  return () => {
    a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// ---- picture to solid shape

// Blobs of one value smaller than `least` cells are switched to the other value.
function despeckle(m, w, h, value, least) {
  const seen = new Uint8Array(w * h), todo = new Int32Array(w * h);
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || m[s] !== value) continue;
    let n = 1;
    todo[0] = s; seen[s] = 1;
    for (let k = 0; k < n; k++) {
      const c = todo[k], x = c % w;
      for (const d of [x ? c - 1 : -1, x < w - 1 ? c + 1 : -1, c - w, c + w]) {
        if (d >= 0 && d < w * h && !seen[d] && m[d] === value) { seen[d] = 1; todo[n++] = d; }
      }
    }
    if (n < least) for (let k = 0; k < n; k++) m[todo[k]] = 1 - value;
  }
}

// rgba: pixels, top row first. level: -1 to 1, how much of the picture to keep. Returns null when no clear shape is found.
export function silhouette(rgba, w, h, { level = 0, flip = false } = {}) {
  const n = w * h, v = new Float32Array(n);
  let clear = 0;
  for (let i = 0; i < n; i++) if (rgba[i * 4 + 3] < 128) clear++;
  if (clear > n * .02) { // cut-out picture: its own transparency is the shape
    for (let i = 0; i < n; i++) v[i] = rgba[i * 4 + 3];
  } else { // otherwise the shape is whatever differs from the colour round the edge
    const edge = [[], [], []];
    for (let i = 0; i < n; i++) {
      const x = i % w, y = i / w | 0;
      if (x < 2 || y < 2 || x > w - 3 || y > h - 3) for (let c = 0; c < 3; c++) edge[c].push(rgba[i * 4 + c]);
    }
    const bg = edge.map(e => e.sort((a, b) => a - b)[e.length >> 1]);
    for (let i = 0; i < n; i++) v[i] = Math.min(255, Math.hypot(rgba[i * 4] - bg[0], rgba[i * 4 + 1] - bg[1], rgba[i * 4 + 2] - bg[2]) / 1.5);
  }
  const hist = new Float64Array(256);
  for (const x of v) hist[x | 0]++;
  let sum = 0, wB = 0, sB = 0, best = -1, cut = 60; // Otsu: the step that splits the picture best
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  for (let i = 0; i < 255; i++) {
    wB += hist[i]; sB += i * hist[i];
    if (!wB || wB === n) continue;
    const d = sB / wB - (sum - sB) / (n - wB), q = wB * (n - wB) * d * d;
    if (q > best) { best = q; cut = i + 1; }
  }
  cut = level >= 0 ? cut * (1 - .9 * level) : cut + (250 - cut) * -level;
  const m = new Uint8Array(n);
  for (let i = 0; i < n; i++) m[i] = +(v[i] >= cut) ^ +flip;
  despeckle(m, w, h, 1, n * .0006);
  despeckle(m, w, h, 0, n * .0004);
  let x0 = w, x1 = -1, y0 = h, y1 = -1, on = 0;
  for (let i = 0; i < n; i++) if (m[i]) {
    const x = i % w, y = i / w | 0;
    on++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  if (on < n * .003 || x1 - x0 < 8 || y1 - y0 < 8) return null;
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1, out = new Uint8Array(cw * ch);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) out[y * cw + x] = m[(y + y0) * w + x + x0];
  return { m: out, w: cw, h: ch, solid: on / (cw * ch) };
}

// Every height needs something in both pictures. Where one has an empty band, join it with a thin strut.
function strut(m, w, h) {
  const row = r => { const a = []; for (let x = 0; x < w; x++) if (m[r * w + x]) a.push(x); return a; };
  let added = 0;
  for (let z = 0; z < h; z++) {
    if (row(z).length) continue;
    let e = z;
    while (e < h && !row(e).length) e++;
    const below = z ? row(z - 1) : row(e), above = e < h ? row(e) : below;
    let gap = 1e9, at = w >> 1;
    for (const a of below) for (const b of above) if (Math.abs(a - b) < gap) { gap = Math.abs(a - b); at = a + b >> 1; }
    for (let r = z; r < e; r++) for (let x = Math.max(0, at - 3); x <= Math.min(w - 1, at + 3); x++) m[r * w + x] = 1;
    added++; z = e;
  }
  return added;
}

// Both shapes are scaled to one shared height that still fits inside the lit circle. Row 0 is the floor.
export function pair(a, b) {
  const height = Math.max(MINH, Math.min(MAXH, MAXW * a.h / a.w, MAXW * b.h / b.w)), H = Math.round(height / PX);
  const fit = (s, mirror) => { // the second wall is seen from the side where its measurements run right to left
    const W = Math.round(Math.min(MAXW, height * s.w / s.h) / PX), m = new Uint8Array(W * H);
    for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) { // average over the source area, so thin parts survive shrinking
      const x0 = x * s.w / W, x1 = (x + 1) * s.w / W, y0 = (H - 1 - z) * s.h / H, y1 = (H - z) * s.h / H;
      let t = 0, k = 0;
      for (let y = Math.floor(y0); y < Math.min(s.h, Math.ceil(y1)); y++) for (let q = Math.floor(x0); q < Math.min(s.w, Math.ceil(x1)); q++) {
        const g = (Math.min(x1, q + 1) - Math.max(x0, q)) * (Math.min(y1, y + 1) - Math.max(y0, y));
        t += g * s.m[y * s.w + q]; k += g;
      }
      m[z * W + (mirror ? W - 1 - x : x)] = t > k * .45 ? 1 : 0;
    }
    return { m, W, H, u0: MID - W * PX / 2, struts: strut(m, W, H) };
  };
  return [fit(a, false), fit(b, true)];
}

// ---- shapes to pile

function depth(m, W, H) { // rough distance to the edge of the shape, in cells
  const d = new Float32Array(W * H), D = Math.SQRT2;
  const at = (x, z) => x < 0 || z < 0 || x >= W || z >= H ? 0 : d[z * W + x];
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) if (m[z * W + x]) {
    d[z * W + x] = Math.min(at(x - 1, z) + 1, at(x, z - 1) + 1, at(x - 1, z - 1) + D, at(x + 1, z - 1) + D);
  }
  for (let z = H - 1; z >= 0; z--) for (let x = W - 1; x >= 0; x--) if (m[z * W + x]) {
    d[z * W + x] = Math.min(d[z * W + x], at(x + 1, z) + 1, at(x, z + 1) + 1, at(x + 1, z + 1) + D, at(x - 1, z + 1) + D);
  }
  return d;
}

class View { // one picture, and how much of it the pile already covers
  constructor({ m, W, H, u0 }, rnd) {
    Object.assign(this, { m, W, H, u0, rnd, done: new Uint8Array(W * H), half: new Uint8Array(W * H), stamp: new Int32Array(W * H), id: 0, deep: depth(m, W, H), rows: [], queue: [] });
    this.sum = new Int32Array((W + 1) * (H + 1));
    for (let z = 0; z < H; z++) {
      const r = [];
      for (let x = 0; x < W; x++) {
        const c = z * W + x, s = this.sum, w = W + 1;
        if (m[c]) { r.push(x); this.queue.push(c); }
        s[(z + 1) * w + x + 1] = m[c] + s[z * w + x + 1] + s[(z + 1) * w + x] - s[z * w + x];
      }
      this.rows.push(r);
    }
    this.total = this.left = this.queue.length;
    for (let i = this.queue.length - 1; i > 0; i--) { const j = rnd() * (i + 1) | 0; [this.queue[i], this.queue[j]] = [this.queue[j], this.queue[i]]; }
  }
  tidy() { this.queue = this.queue.filter(c => !this.done[c]); }
  next() {
    while (this.queue.length && this.done[this.queue.at(-1)]) this.queue.pop();
    return this.queue.length ? this.queue.at(-1) : -1;
  }
  full(x0, x1, z0, z1) { // is this whole rectangle (ends included) inside the picture?
    if (x0 < 0 || z0 < 0 || x1 >= this.W || z1 >= this.H) return false;
    const s = this.sum, w = this.W + 1;
    return s[(z1 + 1) * w + x1 + 1] - s[z0 * w + x1 + 1] - s[(z1 + 1) * w + x0] + s[z0 * w + x0] === (x1 - x0 + 1) * (z1 - z0 + 1);
  }
  // Cells at the rim of a piece are only partly covered, so they count once a second piece overlaps them too.
  cover(list) {
    const { m, W, H, half, stamp } = this, id = ++this.id, own = list.filter(c => stamp[c] !== id && (stamp[c] = id)), ok = c => c < 0 || c >= W * H || !m[c] || stamp[c] === id;
    for (const c of own) if (half[c] || (ok(c - 1) && ok(c + 1) && ok(c - W) && ok(c + W))) this.mark(c); else half[c] = 1;
  }
  mark(c) { if (!this.done[c]) { this.done[c] = 1; this.left--; } }
  // List every cell a mesh covers. P holds (u, z) in cells for each corner. False as soon as any of it leaves the picture.
  cells(P, I, out) {
    const { m, W } = this;
    out.length = 0;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 2, b = I[t + 1] * 2, c = I[t + 2] * 2, ax = P[a], az = P[a + 1], bx = P[b], bz = P[b + 1], cx = P[c], cz = P[c + 1];
      const s = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
      if (Math.abs(s) < 1e-9) continue;
      const g = s > 0 ? 1 : -1, x1 = Math.floor(Math.max(ax, bx, cx)), z1 = Math.floor(Math.max(az, bz, cz));
      for (let z = Math.floor(Math.min(az, bz, cz)); z <= z1; z++) for (let x = Math.floor(Math.min(ax, bx, cx)); x <= x1; x++) {
        const px = x + .5, pz = z + .5;
        if (g * ((bx - ax) * (pz - az) - (bz - az) * (px - ax)) < 0 || g * ((cx - bx) * (pz - bz) - (cz - bz) * (px - bx)) < 0 || g * ((ax - cx) * (pz - cz) - (az - cz) * (px - cx)) < 0) continue;
        const q = z * W + x;
        if (!m[q]) return false;
        out.push(q);
      }
    }
    return true;
  }
}

// shapes: [{ n: name, p: corner positions, i: triangle corners, m: paint of each such piece in the film }]
export function build(first, second, shapes, { seed = 7, budget = 9000, onProgress = () => { } } = {}) {
  const rnd = random(seed), A = new View(first, rnd), B = new View(second, rnd), H = A.H, started = Date.now();
  const kinds = shapes.map(s => {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < s.p.length; i++) { lo[i % 3] = Math.min(lo[i % 3], s.p[i]); hi[i % 3] = Math.max(hi[i % 3], s.p[i]); }
    return { ...s, mid: lo.map((x, i) => (x + hi[i]) / 2), size: Math.max(...hi.map((x, i) => x - lo[i])), t: [], c: [] };
  });
  const byName = Object.fromEntries(kinds.map(s => [s.n, s])), bag = kinds.filter(s => !s.n.endsWith('_s')), paint = [];
  for (const s of kinds) for (const c of s.m) paint.push(c);
  const weight = s => (s.m.length + (byName[s.n + '_s']?.m.length || 0)) ** .75; // same mix as the film, evened out a little
  const total = bag.reduce((t, s) => t + weight(s), 0);
  const pick = () => { let r = rnd() * total; for (const s of bag) if ((r -= weight(s)) < 0) return s; return bag[0]; };

  // 1. Recognisable scrap, anywhere it stays inside both pictures.
  const ca = [], cb = [];
  let pieces = 0, tris = 0, tries = 0;
  while (tries++ < 120000 && pieces < 4500 && tris < 420000) {
    if ((tries & 511) === 0) {
      if (Date.now() - started > budget) break;
      A.tidy(); B.tidy();
      onProgress(Math.min(.95, 1 - (A.left + B.left) / (A.total + B.total)));
    }
    if (A.left + B.left < .04 * (A.total + B.total)) break;
    const [X, Y] = rnd() * (A.left + B.left) < A.left ? [A, B] : [B, A];
    if (!X.queue.length) continue;
    const c = X.queue[rnd() * X.queue.length | 0];
    if (X.done[c]) continue;
    const z = c / X.W | 0, x = c % X.W, row = Y.rows[z], base = z * Y.W;
    let y = row[rnd() * row.length | 0];
    for (let k = 0; k < 6 && (Y.done[base + y] || Y.deep[base + y] < 3); k++) y = row[rnd() * row.length | 0];
    const room = Math.min(X.deep[c], Y.deep[base + y]) * PX;
    if (room < .012) continue;
    const u = (X === A ? x : y) + .5, v = (X === A ? y : x) + .5;
    let s = pick(), size = Math.max(.026, Math.min(.55, room * (1.1 + 2.4 * rnd() ** 1.5)));
    if (size < .11 && byName[s.n + '_s']) s = byName[s.n + '_s'];
    for (let turn = 0; turn < 3 && size >= .024; turn++, size *= .8) {
      let q = [rnd() - .5, rnd() - .5, rnd() - .5, rnd() - .5];
      if (rnd() > .65) { const a = (rnd() * 4 | 0) * Math.PI / 4 + (rnd() - .5) * .12; q = [0, 0, 0, Math.cos(a)]; q[rnd() * 3 | 0] = Math.sin(a); }
      const l = Math.hypot(...q) || 1, [i, j, k, w] = q.map(e => e / l), f = size / s.size;
      const R = [1 - 2 * (j * j + k * k), 2 * (i * j - k * w), 2 * (i * k + j * w), 2 * (i * j + k * w), 1 - 2 * (i * i + k * k), 2 * (j * k - i * w), 2 * (i * k - j * w), 2 * (j * k + i * w), 1 - 2 * (i * i + j * j)];
      const n = s.p.length / 3, PA = new Float32Array(n * 2), PB = new Float32Array(n * 2);
      let ok = true;
      for (let e = 0; e < n && ok; e++) {
        const a = (s.p[e * 3] - s.mid[0]) * f, b = (s.p[e * 3 + 1] - s.mid[1]) * f, d = (s.p[e * 3 + 2] - s.mid[2]) * f;
        const dx = R[0] * a + R[1] * b + R[2] * d, dy = R[3] * a + R[4] * b + R[5] * d, dz = (R[6] * a + R[7] * b + R[8] * d) / PX + z + .5;
        const pu = u + (dx + SLANT * dy) / PX, pv = v + (dy + SLANT * dx) / PX, zi = Math.floor(dz), ui = Math.floor(pu), vi = Math.floor(pv);
        PA[e * 2] = pu; PB[e * 2] = pv; PA[e * 2 + 1] = PB[e * 2 + 1] = dz;
        ok = zi >= 0 && zi < H && ui >= 0 && ui < A.W && vi >= 0 && vi < B.W && A.m[zi * A.W + ui] === 1 && B.m[zi * B.W + vi] === 1;
      }
      if (!ok || !A.cells(PA, s.i, ca) || !B.cells(PB, s.i, cb)) continue;
      let fresh = 0;
      for (const e of ca) fresh += !A.done[e];
      for (const e of cb) fresh += !B.done[e];
      if (fresh < .2 * (ca.length + cb.length) && rnd() < .8) break;
      A.cover(ca); B.cover(cb);
      const wu = A.u0 + u * PX, wv = B.u0 + v * PX, [mx, my, mz] = s.mid.map(e => e * f);
      s.t.push((wu - SLANT * wv) / DET - (R[0] * mx + R[1] * my + R[2] * mz), (wv - SLANT * wu) / DET - (R[3] * mx + R[4] * my + R[5] * mz), (z + .5) * PX - (R[6] * mx + R[7] * my + R[8] * mz), i, j, k, w, f);
      s.c.push(s.m[rnd() * s.m.length | 0]);
      pieces++; tris += s.i.length / 3;
      break;
    }
  }

  // 2. Small shards cut to fit, until nothing is left open. Each lines up with both light directions, so it can never stick out.
  const ft = [], fc = [];
  const rim = (V, c) => { // a rim one cell wide next to a covered part is too fine to see
    const W = V.W, x = c % W, z = c / W | 0;
    if (V.full(x - 1, x + 1, z - 1, z + 1)) return false;
    for (let b = Math.max(0, z - 1); b <= Math.min(V.H - 1, z + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(W - 1, x + 1); a++) if (V.done[b * W + a]) return true;
    return false;
  };
  for (const [X, Y] of [[A, B], [B, A]]) for (let c; (c = X.next()) >= 0;) {
    if (rim(X, c)) { X.done[c] = 1; continue; } // not counted as covered
    const z = c / X.W | 0, x = c % X.W, row = Y.rows[z];
    let y = row[0], good = -1;
    for (let k = 0; k < 10; k++) {
      const e = row[rnd() * row.length | 0], q = z * Y.W + e, g = Math.min(6, Y.deep[q]) + (Y.done[q] ? 0 : 8);
      if (g > good) { good = g; y = e; }
    }
    let x0 = x, x1 = x, y0 = y, y1 = y, z0 = z, z1 = z;
    const long = rnd() < .4, mx = long ? 6 + rnd() * 26 : 5 + rnd() * 12, my = rnd() < .5 ? 3 + rnd() * 5 : 5 + rnd() * 14, mz = long ? 3 + rnd() * 5 : 4 + rnd() * 14;
    for (let go = true; go;) {
      go = false;
      if (x1 - x0 < mx && X.full(x0 - 1, x1, z0, z1)) { x0--; go = true; }
      if (x1 - x0 < mx && X.full(x0, x1 + 1, z0, z1)) { x1++; go = true; }
      if (z1 - z0 < mz && X.full(x0, x1, z0 - 1, z1) && Y.full(y0, y1, z0 - 1, z1)) { z0--; go = true; }
      if (z1 - z0 < mz && X.full(x0, x1, z0, z1 + 1) && Y.full(y0, y1, z0, z1 + 1)) { z1++; go = true; }
      if (y1 - y0 < my && Y.full(y0 - 1, y1, z0, z1)) { y0--; go = true; }
      if (y1 - y0 < my && Y.full(y0, y1 + 1, z0, z1)) { y1++; go = true; }
    }
    for (let b = z0; b <= z1; b++) {
      for (let a = x0; a <= x1; a++) X.mark(b * X.W + a);
      for (let a = y0; a <= y1; a++) Y.mark(b * Y.W + a);
    }
    const [a0, a1, b0, b1] = X === A ? [x0, x1, y0, y1] : [y0, y1, x0, x1];
    const du = (a1 - a0 + 1) * PX / DET, dv = (b1 - b0 + 1) * PX / DET, wu = A.u0 + a0 * PX, wv = B.u0 + b0 * PX;
    ft.push(du, -SLANT * du, 0, -SLANT * dv, dv, 0, 0, 0, (z1 - z0 + 1) * PX, (wu - SLANT * wv) / DET, (wv - SLANT * wu) / DET, z0 * PX);
    fc.push(paint[rnd() * paint.length | 0]);
  }
  onProgress(1);
  return {
    shapes: kinds.map(s => ({ t: new Float32Array(s.t), m: new Uint8Array(s.c) })), fill: { t: new Float32Array(ft), m: new Uint8Array(fc) },
    pieces, shards: fc.length, tris: tris + fc.length * 12, ms: Date.now() - started
  };
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) self.onmessage = ({ data }) => {
  const r = build(data.a, data.b, data.shapes, { seed: data.seed, onProgress: p => self.postMessage({ progress: p }) });
  self.postMessage({ pile: r }, [...r.shapes.flatMap(s => [s.t.buffer, s.m.buffer]), r.fill.t.buffer, r.fill.m.buffer]);
};
