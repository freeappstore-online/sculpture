// The sculpting tools. Each works on the vertices around the point the pointer touches.
import type { Hit, Mesh, V3 } from './mesh';
export type Tool = 'clay' | 'strips' | 'draw' | 'inflate' | 'crease' | 'pinch' | 'smooth' | 'flatten' | 'scrape' | 'fill' | 'move' | 'pull' | 'twist' | 'rake' | 'texture' | 'mask' | 'detail';
export type Grain = 'hammered' | 'chiselled' | 'pores' | 'rock' | 'scales' | 'weave';
export interface Brush {
  tool: Tool; size: number; strength: number; invert: boolean; steady: number;
  /** 0 keeps the surface as it is; above 0, long triangles under the tool are split (higher is finer). */
  detail: number; grain: Grain; grainSize: number; pressure: boolean; limit: number;
}
/** One copy of the stroke: mirrored left to right, then turned about the upright axis. */
export interface Copy { m: 1 | -1; c: number; s: number }
export interface View { ray(x: number, y: number): { o: V3; d: V3 }; /** World length of one pixel at p. */ px(p: V3): number; right: V3; up: V3; back: V3 }

export function copies(mirror: boolean, turns: number): Copy[] {
  const out: Copy[] = [];
  for (let i = 0; i < Math.max(1, turns); i++) for (const m of (mirror ? [1, -1] : [1]) as (1 | -1)[]) out.push({ m, c: Math.cos(i / Math.max(1, turns) * 2 * Math.PI), s: Math.sin(i / Math.max(1, turns) * 2 * Math.PI) });
  return out;
}
const turn = (k: Copy, v: ArrayLike<number>): V3 => { const x = v[0] * k.m; return [k.c * x + k.s * v[2], v[1], -k.s * x + k.c * v[2]]; };
const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const soft = (t: number) => { if (t >= 1) return 0; const u = 1 - t * t; return u * u; };
const step = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const hash = (x: number, y: number, z: number, s: number) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683) ^ Math.imul(s, 69069); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function noise(x: number, y: number, z: number) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = (t: number) => t * t * (3 - 2 * t), u = f(x - X), v = f(y - Y), w = f(z - Z);
  let r = 0;
  for (let i = 0; i < 8; i++) r += hash(X + (i & 1), Y + ((i >> 1) & 1), Z + (i >> 2), 7) * (i & 1 ? u : 1 - u) * (i & 2 ? v : 1 - v) * (i & 4 ? w : 1 - w);
  return r * 2 - 1;
}
/** Distance to the nearest and second nearest scattered point. */
function cells(x: number, y: number, z: number) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z); let a = 9, b = 9;
  for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) {
    const p = X + i, q = Y + j, r = Z + k, d = (p + hash(p, q, r, 1) - x) ** 2 + (q + hash(p, q, r, 2) - y) ** 2 + (r + hash(p, q, r, 3) - z) ** 2;
    if (d < a) { b = a; a = d; } else if (d < b) b = d;
  }
  return [Math.sqrt(a), Math.sqrt(b)];
}
/** Height of a surface grain at a point, roughly -1 to 1. n is the surface direction there. */
export function grain(g: Grain, x: number, y: number, z: number, n: ArrayLike<number>) {
  if (g === 'hammered') return Math.min(1, cells(x * 0.7, y * 0.7, z * 0.7)[0] * 1.8) - 0.7;
  if (g === 'pores') return -step(0.42, 0.15, cells(x * 1.7, y * 1.7, z * 1.7)[0]) + noise(x * 3, y * 3, z * 3) * 0.15;
  if (g === 'rock') { let s = 0, a = 0.6; for (let i = 0, f = 0.6; i < 4; i++, f *= 2.1, a *= 0.5) s += (1 - Math.abs(noise(x * f, y * f, z * f + i * 9)) * 2) * a; return s - 0.4; }
  if (g === 'scales') { const c = cells(x, y * 1.2, z); return step(0.02, 0.35, c[1] - c[0]) * (1 - c[0] * 0.6) - 0.5; }
  // Flat patterns are laid on from the side the surface faces most.
  const side = Math.abs(n[0]) > Math.abs(n[2]), u = side ? z : x, v = Math.abs(n[1]) > 0.8 ? (side ? x : z) : y;
  if (g === 'weave') { const a = Math.sin(u * 3), b = Math.sin(v * 3), over = Math.sin(u * 1.5) * Math.sin(v * 1.5) > 0; return over ? Math.abs(a) * 1.2 - 0.6 : Math.abs(b) * 1.2 - 0.6; }
  const w = v * 1.6 + u * 0.7 + noise(x * 0.4, y * 0.4, z * 0.4) * 1.6; // chiselled: rows of shallow gouges
  return (w - Math.floor(w)) * 1.3 - 0.7 + noise(x * 2, y * 2, z * 2) * 0.12;
}

interface Held { sel: Int32Array; w: Float32Array; p0: Float32Array; c: V3; k: Copy; n: V3 }
export class Stroke {
  /** Where the tool last touched, for the on-screen ring. */
  hit: Hit | null = null; r = 0;
  private last: [number, number] = [0, 0]; private raw: [number, number] = [0, 0]; private start: [number, number] = [0, 0];
  private held: Held[] = []; private prev: (V3 | null)[] = []; private spread = 0; private m3 = new Float64Array(3);
  private base = new Map<number, [number, number, number, number, number, number, number]>();
  private tmp = new Float32Array(0);

  constructor(private mesh: Mesh, private b: Brush, private at: Copy[], private view: View) {}

  begin(x: number, y: number, press: number): boolean {
    const { o, d } = this.view.ray(x, y), hit = this.mesh.ray(o, d);
    if (!hit) return false;
    this.hit = hit; this.r = this.b.size * this.view.px(hit.p);
    this.last = [x, y]; this.raw = [x, y]; this.start = [x, y];
    this.mesh.begin();
    const { tool } = this.b;
    if (tool === 'move' || tool === 'twist') this.hold(o, d);
    else if (tool === 'pull') this.prev = this.at.map((k) => { const h = this.mesh.ray(turn(k, o), turn(k, d)); return h && h.p; });
    else if (tool !== 'rake' && tool !== 'strips') this.dab(o, d, press, null);
    return true;
  }
  move(x: number, y: number, press: number) {
    if (!this.hit) return;
    this.raw = [x, y];
    const lag = 1 - this.b.steady * 0.92, tx = this.last[0] + (x - this.last[0]) * lag, ty = this.last[1] + (y - this.last[1]) * lag, { tool } = this.b;
    if (tool === 'move' || tool === 'twist') { this.last = [tx, ty]; this.drag(tx, ty); return; }
    const gap = Math.max(1.5, this.b.size * (tool === 'pull' ? 0.16 : tool === 'strips' || tool === 'rake' ? 0.13 : 0.18)), dx = tx - this.last[0], dy = ty - this.last[1], len = Math.hypot(dx, dy), n = Math.min(60, Math.floor(len / gap));
    if (n < 1) return;
    const [x0, y0] = this.last;
    for (let i = 1; i <= n; i++) {
      const qx = x0 + dx * i * gap / len, qy = y0 + dy * i * gap / len, dir: V3 = [0, 1, 2].map((k) => (this.view.right[k] * dx - this.view.up[k] * dy) / len) as V3;
      if (tool === 'pull') this.hook(dir, gap * this.view.px(this.hit.p), press);
      else { const { o, d } = this.view.ray(qx, qy); this.dab(o, d, press, dir); }
      this.last = [qx, qy];
    }
  }
  /** Lets a steadied stroke catch up with the pointer. */
  settle(press: number) { if (this.b.steady > 0) for (let i = 0; i < 30 && Math.hypot(this.raw[0] - this.last[0], this.raw[1] - this.last[1]) > 2; i++) this.move(this.raw[0], this.raw[1], press); }

  private weight(v: number) { return 1 - this.mesh.mask[v]; }
  private hold(o: V3, d: V3) {
    const { mesh } = this;
    for (const k of this.at) {
      const h = mesh.ray(turn(k, o), turn(k, d));
      if (!h) continue;
      if (this.b.detail) { mesh.gather(h.tri, h.p, this.r); mesh.refine(h.p, this.r, this.edge(), this.b.limit); }
      mesh.gather(h.tri, h.p, this.r);
      const n = mesh.count, sel = mesh.sel.slice(0, n), w = new Float32Array(n), p0 = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { w[i] = soft(mesh.dist[i] / this.r) * this.weight(sel[i]); mesh.touch(sel[i]); }
      this.held.push({ sel, w, p0, c: h.p, k, n: h.n });
    }
    for (const g of this.held) g.sel.forEach((v, i) => { for (let j = 0; j < 3; j++) g.p0[i * 3 + j] = mesh.pos[v * 3 + j]; });
  }
  private drag(x: number, y: number) {
    const { mesh, view } = this, dx = x - this.start[0], dy = y - this.start[1], px = view.px(this.hit!.p), push = 0.4 + this.b.strength * 0.6;
    for (const g of this.held) g.sel.forEach((v, i) => mesh.pos.set(g.p0.subarray(i * 3, i * 3 + 3), v * 3));
    for (const g of this.held) {
      if (this.b.tool === 'move') {
        const t = turn(g.k, [0, 1, 2].map((j) => (view.right[j] * dx - view.up[j] * dy) * px * push) as V3);
        g.sel.forEach((v, i) => { for (let j = 0; j < 3; j++) mesh.pos[v * 3 + j] += t[j] * g.w[i]; });
      } else {
        const ax = turn(g.k, view.back), a = dx / 90 * g.k.m * push;
        g.sel.forEach((v, i) => {
          const s = Math.sin(a * g.w[i]), c = Math.cos(a * g.w[i]), q: V3 = [0, 1, 2].map((j) => mesh.pos[v * 3 + j] - g.c[j]) as V3, u = cross(ax, q), e = dot(ax, q) * (1 - c);
          for (let j = 0; j < 3; j++) mesh.pos[v * 3 + j] = g.c[j] + q[j] * c + u[j] * s + ax[j] * e;
        });
      }
    }
    for (const g of this.held) mesh.moved(g.sel, g.sel.length);
  }
  private edge() { return this.r / (3 + this.b.detail * 21); }
  /** Pull: drags a tip out of the surface and keeps feeding it triangles. */
  private hook(dir: V3, len: number, press: number) {
    const { mesh, r } = this, s = this.b.pressure ? 0.4 + 0.6 * press : 1;
    this.at.forEach((k, i) => {
      const c = this.prev[i]; if (!c) return;
      const t = turn(k, dir), hit = this.closest(c);
      if (hit < 0) return;
      mesh.gather(hit, c, r);
      if (mesh.refine(c, r, Math.max(this.edge(), r / 9), this.b.limit)) mesh.gather(hit, c, r);
      const n = mesh.count, sel = mesh.sel.slice(0, n), w = mesh.dist.slice(0, n);
      for (let j = 0; j < n; j++) {
        const v = sel[j], f = soft(w[j] / r) * this.weight(v) * s * (0.6 + this.b.strength * 0.4); mesh.touch(v);
        const o = v * 3, e = dot([mesh.pos[o] - c[0], mesh.pos[o + 1] - c[1], mesh.pos[o + 2] - c[2]], t);
        for (let a = 0; a < 3; a++) { const side = mesh.pos[o + a] - c[a] - e * t[a]; mesh.pos[o + a] += t[a] * len * f - side * f * 0.035; }
      }
      mesh.moved(sel, n);
      this.prev[i] = c.map((x, a) => x + t[a] * len * s * (0.6 + this.b.strength * 0.4)) as V3;
    });
    this.hit = { ...this.hit!, p: this.prev[0] ?? this.hit!.p };
  }
  private tip: number[] = [];
  private closest(c: V3) {
    // Follow the surface from the last tip to the vertex nearest c.
    const { mesh } = this, key = this.prev.findIndex((q) => q === c); let t = this.tip[key] ?? -1;
    if (t < 0) { let best = Infinity; for (let i = 0; i < mesh.nt; i++) { const v = mesh.idx[i * 3] * 3, d = (mesh.pos[v] - c[0]) ** 2 + (mesh.pos[v + 1] - c[1]) ** 2 + (mesh.pos[v + 2] - c[2]) ** 2; if (d < best) { best = d; t = i; } } }
    mesh.gather(t, c, this.r * 0.5);
    let v = mesh.sel[0], best = Infinity;
    for (let i = 0; i < mesh.count; i++) if (mesh.dist[i] < best) { best = mesh.dist[i]; v = mesh.sel[i]; }
    return this.tip[key] = mesh.around(v);
  }

  private dab(o: V3, d: V3, press: number, dir: V3 | null) {
    const hits = this.at.map((k) => this.mesh.ray(turn(k, o), turn(k, d)));
    if (!hits[0]) return;
    this.hit = hits[0];
    hits.forEach((h, i) => {
      if (!h) return;
      let share = 0; // copies that overlap near the mirror line share the work instead of doubling it
      for (const q of hits) if (q) share += soft(Math.hypot(q.p[0] - h.p[0], q.p[1] - h.p[1], q.p[2] - h.p[2]) / this.r);
      this.spread = 1 / Math.max(1, share);
      this.press(h, dir && turn(this.at[i], dir), press);
    });
  }
  private press(h: Hit, dir: V3 | null, press: number) {
    const { mesh, r, b } = this, { tool } = b, p = h.p;
    const s = b.strength * (b.pressure ? 0.15 + 0.85 * press : 1) * this.spread, sign = b.invert ? -1 : 1;
    mesh.gather(h.tri, p, r);
    if (tool === 'detail') { mesh.refine(p, r, r / (6 + b.strength * 34), b.limit); return; }
    if (b.detail && tool !== 'mask' && tool !== 'smooth' && mesh.refine(p, r, this.edge(), b.limit)) mesh.gather(mesh.nt > h.tri ? h.tri : 0, p, r);
    const n = mesh.count, { sel, dist, pos, nrm, mask } = mesh;
    if (tool === 'smooth') { this.smooth(sel, dist, n, s); return; }
    if (tool === 'mask') { for (let i = 0; i < n; i++) { const v = sel[i], f = step(1, 0.55, dist[i] / r); mesh.touch(v); mask[v] = Math.min(1, Math.max(0, mask[v] + sign * f * (0.15 + s * 0.85))); } mesh.moved(sel, n); return; }

    // The local plane: average direction and centre of the surface under the middle of the tool.
    const N: V3 = [0, 0, 0], C: V3 = [0, 0, 0]; let tw = 0;
    for (let i = 0; i < n; i++) { const o = sel[i] * 3, w = soft(dist[i] / r / 0.8); tw += w; for (let a = 0; a < 3; a++) { N[a] += nrm[o + a] * w; C[a] += pos[o + a] * w; } }
    if (!tw) return;
    const nn = unit(N); for (let a = 0; a < 3; a++) C[a] /= tw;
    let T = dir ?? ([1, 0, 0] as V3); const e = dot(T, nn); T = unit([T[0] - nn[0] * e, T[1] - nn[1] * e, T[2] - nn[2] * e]); const U = cross(nn, T);
    for (let i = 0; i < n; i++) {
      const v = sel[i], o = v * 3, t = dist[i] / r, keep = this.weight(v);
      if (keep <= 0) continue;
      mesh.touch(v);
      const x = pos[o] - C[0], y = pos[o + 1] - C[1], z = pos[o + 2] - C[2], hgt = x * nn[0] + y * nn[1] + z * nn[2]; let f = soft(t) * keep, up = 0, own = 0, in_ = 0;
      switch (tool) {
        case 'draw': up = sign * f * s * r * 0.11; break;
        case 'inflate': own = sign * f * s * r * 0.08; break;
        case 'clay': { const top = r * 0.16 * (0.3 + s); f = step(1, 0.6, t) * keep; up = sign > 0 ? Math.max(0, top - hgt) * f * s * 0.45 : -Math.max(0, hgt + top) * f * s * 0.45; break; }
        case 'strips': { const a = Math.abs(x * T[0] + y * T[1] + z * T[2]) / r, c = Math.abs(x * U[0] + y * U[1] + z * U[2]) / r, top = r * 0.13 * (0.3 + s); f = step(0.78, 0.6, Math.max(a, c)) * keep; up = sign > 0 ? Math.max(0, top - hgt) * f * s * 0.7 : -Math.max(0, hgt + top) * f * s * 0.7; break; }
        case 'crease': up = -sign * f * f * s * r * 0.13; in_ = f * s * 0.32; break;
        case 'pinch': in_ = sign * f * s * 0.3; break;
        case 'flatten': up = -hgt * step(1, 0.5, t) * keep * s * 0.5; break;
        case 'scrape': up = -Math.max(0, hgt * sign + r * 0.02 * s) * sign * step(1, 0.5, t) * keep * s * 0.6; break;
        case 'fill': up = Math.max(0, -hgt * sign) * sign * step(1, 0.5, t) * keep * s * 0.5; break;
        case 'rake': { const a = x * T[0] + y * T[1] + z * T[2], c = (x * U[0] + y * U[1] + z * U[2]) / r; f = step(0.95, 0.6, Math.abs(c)) * step(0.5, 0.1, Math.abs(a) / r) * keep; up = -sign * f * s * r * 0.045 * (0.5 + 0.5 * Math.cos(c * Math.PI * 7)); break; }
        case 'texture': {
          let q = this.base.get(v); if (!q) this.base.set(v, q = [pos[o], pos[o + 1], pos[o + 2], nrm[o], nrm[o + 1], nrm[o + 2], 0]);
          q[6] = Math.min(1, q[6] + step(1, 0.4, t) * keep * 0.4 * this.spread);
          const g = r * b.grainSize * 0.5, a = grain(b.grain, q[0] / g, q[1] / g, q[2] / g, [q[3], q[4], q[5]]) * sign * q[6] * b.strength * g * 0.35;
          for (let k = 0; k < 3; k++) pos[o + k] = q[k] + q[3 + k] * a;
          break;
        }
      }
      if (up) { pos[o] += nn[0] * up; pos[o + 1] += nn[1] * up; pos[o + 2] += nn[2] * up; }
      if (own) { pos[o] += nrm[o] * own; pos[o + 1] += nrm[o + 1] * own; pos[o + 2] += nrm[o + 2] * own; }
      if (in_) { const a = dir ? x * T[0] + y * T[1] + z * T[2] : 0; for (let k = 0; k < 3; k++) pos[o + k] -= ([x, y, z][k] - nn[k] * hgt - T[k] * a) * in_; }
    }
    if (tool === 'clay' || tool === 'draw' || tool === 'inflate' || tool === 'strips') this.even(sel, dist, n, tool === 'strips' ? 0.05 : 0.12);
    mesh.moved(sel, n);
  }
  /** Keeps triangles evenly spaced while clay is added, with a trace of smoothing. */
  private even(sel: Int32Array, dist: Float32Array, n: number, by: number) {
    const { mesh } = this, m = this.m3; if (this.tmp.length < n * 3) this.tmp = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { mesh.ring(sel[i], m); const f = soft(dist[i] / this.r) * by * this.weight(sel[i]); for (let k = 0; k < 3; k++) this.tmp[i * 3 + k] = (m[k] - mesh.pos[sel[i] * 3 + k]) * f; }
    for (let i = 0; i < n * 3; i++) mesh.pos[sel[(i / 3) | 0] * 3 + (i % 3)] += this.tmp[i];
  }
  private smooth(sel: Int32Array, dist: Float32Array, n: number, s: number) {
    const { mesh, r } = this, m = this.m3, times = 1 + Math.round(s * 3);
    if (this.tmp.length < n * 3) this.tmp = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) mesh.touch(sel[i]);
    for (let t = 0; t < times; t++) {
      for (let i = 0; i < n; i++) { const v = sel[i], f = soft(dist[i] / r) * Math.min(1, 0.25 + s) * this.weight(v); mesh.ring(v, m); for (let k = 0; k < 3; k++) this.tmp[i * 3 + k] = mesh.pos[v * 3 + k] + (m[k] - mesh.pos[v * 3 + k]) * f; }
      for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) mesh.pos[sel[i] * 3 + k] = this.tmp[i * 3 + k];
    }
    mesh.moved(sel, n);
  }
}

/** Whole-piece versions of a few tools, all respecting the mask. */
export function overall(mesh: Mesh, what: 'smooth' | 'inflate' | 'deflate' | 'texture', amount: number, g: Grain = 'hammered', scale = 0.05) {
  const all = Int32Array.from({ length: mesh.nv }, (_, i) => i), m = new Float64Array(3);
  mesh.begin(); for (const v of all) mesh.touch(v);
  const out = new Float32Array(mesh.nv * 3);
  for (let t = 0, times = what === 'smooth' ? Math.round(1 + amount * 9) : 1; t < times; t++) {
    for (const v of all) {
      const o = v * 3, f = 1 - mesh.mask[v];
      if (what === 'smooth') { mesh.ring(v, m); for (let k = 0; k < 3; k++) out[o + k] = mesh.pos[o + k] + (m[k] - mesh.pos[o + k]) * 0.6 * f; }
      else { const a = what === 'texture' ? grain(g, mesh.pos[o] / scale, mesh.pos[o + 1] / scale, mesh.pos[o + 2] / scale, mesh.nrm.subarray(o, o + 3)) * amount * scale * 0.35 : (what === 'inflate' ? 1 : -1) * amount * scale; for (let k = 0; k < 3; k++) out[o + k] = mesh.pos[o + k] + mesh.nrm[o + k] * a * f; }
    }
    for (let i = 0; i < out.length; i++) mesh.pos[i] = out[i];
  }
  mesh.moved(all, all.length);
  return mesh.end();
}
