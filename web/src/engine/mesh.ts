// A closed triangle mesh that can be sculpted: every edge always belongs to exactly two triangles.
export type V3 = [number, number, number];
export interface Hit { t: number; tri: number; p: V3; n: V3 }
/** One undo step. `v*` hold x, y, z and mask for each touched vertex; `t*` hold triangle corners. */
export interface Delta {
  nv: [number, number]; nt: [number, number];
  vi: Uint32Array; va: Float32Array; vb: Float32Array;
  ti: Uint32Array; ta: Uint32Array; tb: Uint32Array;
}
const BLOCK = 256;
const grow = <T extends Float32Array | Uint32Array | Int32Array | Uint8Array>(a: T, n: number): T => {
  const b = new (a.constructor as new (n: number) => T)(n);
  b.set(a as never);
  return b;
};

export class Mesh {
  pos: Float32Array; nrm: Float32Array; mask: Float32Array; cav: Float32Array; idx: Uint32Array;
  nv: number; nt: number;
  /** Corners (triangle * 3 + k) around each vertex, as linked lists, so triangles can be split in place. */
  private head!: Int32Array; private next!: Int32Array;
  private box!: Float32Array; private boxDirty!: Uint8Array; private boxList: number[] = [];
  private seen!: Uint32Array; private stamp = 1;
  private tseen!: Uint32Array;
  /** What the graphics card still needs: vertex range list by 1024 block, and triangle blocks. */
  dirtyV = new Set<number>(); dirtyT = new Set<number>(); allDirty = true;
  sel = new Int32Array(1024); dist = new Float32Array(1024); count = 0;
  private rec: { v: number[]; vd: number[]; t: number[]; td: number[]; nv: number; nt: number; vs: Uint32Array; ts: Uint32Array; id: number } | null = null;
  private recV = new Uint32Array(0); private recT = new Uint32Array(0); private recId = 0;

  constructor(pos: Float32Array, idx: Uint32Array, mask?: Float32Array) {
    this.pos = pos; this.idx = idx; this.nv = pos.length / 3; this.nt = idx.length / 3;
    this.nrm = new Float32Array(pos.length); this.cav = new Float32Array(this.nv);
    this.mask = mask && mask.length === this.nv ? mask : new Float32Array(this.nv);
    this.rebuild();
  }
  /** Rebuilds everything derived from the triangles. */
  rebuild() {
    const { nt, idx } = this, capV = this.pos.length / 3, capT = idx.length / 3;
    if (!this.head || this.head.length < capV) { this.head = new Int32Array(capV); this.seen = new Uint32Array(capV); }
    if (!this.next || this.next.length < capT * 3) { this.next = new Int32Array(capT * 3); this.tseen = new Uint32Array(capT); }
    this.head.fill(-1);
    for (let c = nt * 3 - 1; c >= 0; c--) { const v = idx[c]; this.next[c] = this.head[v]; this.head[v] = c; }
    const nb = Math.ceil(capT / BLOCK);
    if (!this.box || this.box.length < nb * 6) { this.box = new Float32Array(nb * 6); this.boxDirty = new Uint8Array(nb); }
    this.boxDirty.fill(0); this.boxList = [];
    for (let b = 0; b * BLOCK < nt; b++) this.refit(b);
    this.normals();
    this.allDirty = true;
  }
  private reserve(v: number, t: number) {
    const cv = this.pos.length / 3, ct = this.idx.length / 3;
    if (v > cv) {
      const n = Math.ceil(Math.max(v, cv * 1.4));
      this.pos = grow(this.pos, n * 3); this.nrm = grow(this.nrm, n * 3); this.mask = grow(this.mask, n); this.cav = grow(this.cav, n);
      this.head = grow(this.head, n); this.seen = grow(this.seen, n); this.allDirty = true;
      if (this.rec) this.rec.vs = this.recV = grow(this.recV, n);
    }
    if (t > ct) {
      const n = Math.ceil(Math.max(t, ct * 1.4));
      this.idx = grow(this.idx, n * 3); this.next = grow(this.next, n * 3); this.tseen = grow(this.tseen, n); this.allDirty = true;
      this.box = grow(this.box, Math.ceil(n / BLOCK) * 6); this.boxDirty = grow(this.boxDirty, Math.ceil(n / BLOCK));
      if (this.rec) this.rec.ts = this.recT = grow(this.recT, n);
    }
  }

  // ── Undo ──
  begin() {
    if (this.recV.length < this.pos.length / 3) this.recV = new Uint32Array(this.pos.length / 3);
    if (this.recT.length < this.idx.length / 3) this.recT = new Uint32Array(this.idx.length / 3);
    this.rec = { v: [], vd: [], t: [], td: [], nv: this.nv, nt: this.nt, vs: this.recV, ts: this.recT, id: ++this.recId };
  }
  touch(v: number) {
    const r = this.rec;
    if (!r || r.vs[v] === r.id) return;
    r.vs[v] = r.id; r.v.push(v); r.vd.push(this.pos[v * 3], this.pos[v * 3 + 1], this.pos[v * 3 + 2], this.mask[v]);
  }
  private touchT(t: number) {
    this.markBox(t); this.dirtyT.add(t >> 10);
    const r = this.rec;
    if (!r || r.ts[t] === r.id) return;
    r.ts[t] = r.id; r.t.push(t); r.td.push(this.idx[t * 3], this.idx[t * 3 + 1], this.idx[t * 3 + 2]);
  }
  end(): Delta | null {
    const r = this.rec; this.rec = null;
    if (!r || !r.v.length) return null;
    const vi = Uint32Array.from(r.v), ti = Uint32Array.from(r.t), vb = new Float32Array(vi.length * 4), tb = new Uint32Array(ti.length * 3);
    vi.forEach((v, i) => { for (let k = 0; k < 3; k++) vb[i * 4 + k] = this.pos[v * 3 + k]; vb[i * 4 + 3] = this.mask[v]; });
    ti.forEach((t, i) => { for (let k = 0; k < 3; k++) tb[i * 3 + k] = this.idx[t * 3 + k]; });
    return { nv: [r.nv, this.nv], nt: [r.nt, this.nt], vi, va: Float32Array.from(r.vd), vb, ti, ta: Uint32Array.from(r.td), tb };
  }
  /** Applies a step backwards (undo) or forwards (redo). */
  apply(d: Delta, back: boolean) {
    const s = back ? 0 : 1, v = back ? d.va : d.vb, t = back ? d.ta : d.tb;
    this.reserve(d.nv[s], d.nt[s]);
    this.nv = d.nv[s]; this.nt = d.nt[s];
    d.vi.forEach((q, i) => { if (q < this.nv) { this.pos.set(v.subarray(i * 4, i * 4 + 3), q * 3); this.mask[q] = v[i * 4 + 3]; } });
    if (d.ti.length) { d.ti.forEach((q, i) => { if (q < this.nt) this.idx.set(t.subarray(i * 3, i * 3 + 3), q * 3); }); this.rebuild(); } else this.moved(d.vi, d.vi.length);
  }

  // ── Bounds and rays ──
  private markBox(t: number) { const b = (t / BLOCK) | 0; if (!this.boxDirty[b]) { this.boxDirty[b] = 1; this.boxList.push(b); } }
  private refit(b: number) {
    const { pos, idx, box } = this, o = b * 6;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let c = b * BLOCK * 3, e = Math.min(this.nt * 3, c + BLOCK * 3); c < e; c++) {
      const v = idx[c] * 3, x = pos[v], y = pos[v + 1], z = pos[v + 2];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    box[o] = x0; box[o + 1] = y0; box[o + 2] = z0; box[o + 3] = x1; box[o + 4] = y1; box[o + 5] = z1;
  }
  private fit() { for (const b of this.boxList) { this.boxDirty[b] = 0; this.refit(b); } this.boxList = []; }
  bounds(): { min: V3; max: V3 } {
    this.fit();
    const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity];
    for (let b = 0; b * BLOCK < this.nt; b++) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], this.box[b * 6 + k]); max[k] = Math.max(max[k], this.box[b * 6 + 3 + k]); }
    return { min, max };
  }
  /** Nearest hit along a ray. side 1 hits the outside only, -1 the inside only, 0 both. */
  ray(o: ArrayLike<number>, d: ArrayLike<number>, side = 1, near = 0, far = Infinity): Hit | null {
    this.fit();
    const { pos, idx, box } = this, ix = 1 / d[0], iy = 1 / d[1], iz = 1 / d[2];
    let best = far, tri = -1;
    for (let b = 0, nb = Math.ceil(this.nt / BLOCK); b < nb; b++) {
      const q = b * 6;
      const ax = (box[q] - o[0]) * ix, bx = (box[q + 3] - o[0]) * ix, ay = (box[q + 1] - o[1]) * iy, by = (box[q + 4] - o[1]) * iy, az = (box[q + 2] - o[2]) * iz, bz = (box[q + 5] - o[2]) * iz;
      const lo = Math.max(Math.min(ax, bx), Math.min(ay, by), Math.min(az, bz)), hi = Math.min(Math.max(ax, bx), Math.max(ay, by), Math.max(az, bz));
      if (!(hi >= lo) || hi < near || lo > best) continue;
      for (let t = b * BLOCK, e = Math.min(this.nt, t + BLOCK); t < e; t++) {
        const a = idx[t * 3] * 3, f = idx[t * 3 + 1] * 3, g = idx[t * 3 + 2] * 3;
        const e1x = pos[f] - pos[a], e1y = pos[f + 1] - pos[a + 1], e1z = pos[f + 2] - pos[a + 2], e2x = pos[g] - pos[a], e2y = pos[g + 1] - pos[a + 1], e2z = pos[g + 2] - pos[a + 2];
        const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x, det = e1x * px + e1y * py + e1z * pz;
        if (det * side < 0 || det === 0) continue;
        const inv = 1 / det, sx = o[0] - pos[a], sy = o[1] - pos[a + 1], sz = o[2] - pos[a + 2], u = (sx * px + sy * py + sz * pz) * inv;
        if (u < 0 || u > 1) continue;
        const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (d[0] * qx + d[1] * qy + d[2] * qz) * inv;
        if (v < 0 || u + v > 1) continue;
        const s = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (s > near && s < best) { best = s; tri = t; }
      }
    }
    if (tri < 0) return null;
    return { t: best, tri, p: [o[0] + d[0] * best, o[1] + d[1] * best, o[2] + d[2] * best], n: this.faceNormal(tri) };
  }
  faceNormal(t: number): V3 {
    const { pos, idx } = this, a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1;
    return [x / l, y / l, z / l];
  }

  // ── Neighbourhoods ──
  /** Selects the vertices within r of p that are connected to triangle t. Fills sel, dist and count. */
  gather(t: number, p: ArrayLike<number>, r: number) {
    const { pos, idx, head, next, seen } = this, id = ++this.stamp, r2 = r * r;
    let n = 0, i = 0;
    const push = (v: number, force: boolean) => {
      if (seen[v] === id) return;
      const dx = pos[v * 3] - p[0], dy = pos[v * 3 + 1] - p[1], dz = pos[v * 3 + 2] - p[2], q = dx * dx + dy * dy + dz * dz;
      if (q > r2 && !force) return;
      seen[v] = id;
      if (n === this.sel.length) { this.sel = grow(this.sel, n * 2); this.dist = grow(this.dist, n * 2); }
      this.sel[n] = v; this.dist[n++] = Math.sqrt(q);
    };
    for (let k = 0; k < 3; k++) push(idx[t * 3 + k], true);
    for (; i < n; i++) for (let c = head[this.sel[i]]; c >= 0; c = next[c]) push(idx[c - (c % 3) + ((c + 1) % 3)], false);
    this.count = n;
  }
  /** Any triangle that uses v. */
  around(v: number) { return (this.head[v] / 3) | 0; }
  /** Average of the neighbours of v, written to out. */
  ring(v: number, out: Float64Array) {
    const { pos, idx, head, next } = this;
    let x = 0, y = 0, z = 0, n = 0;
    for (let c = head[v]; c >= 0; c = next[c]) { const w = idx[c - (c % 3) + ((c + 1) % 3)] * 3; x += pos[w]; y += pos[w + 1]; z += pos[w + 2]; n++; }
    if (!n) n = 1, x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    out[0] = x / n; out[1] = y / n; out[2] = z / n;
  }
  maskRing(v: number) { let s = 0, n = 0; for (let c = this.head[v]; c >= 0; c = this.next[c]) { s += this.mask[this.idx[c - (c % 3) + ((c + 1) % 3)]]; n++; } return n ? s / n : this.mask[v]; }

  private normal(v: number) {
    const { pos, idx, head, next, nrm } = this;
    let x = 0, y = 0, z = 0;
    for (let c = head[v]; c >= 0; c = next[c]) {
      const t = c - (c % 3), a = idx[t] * 3, b = idx[t + 1] * 3, d = idx[t + 2] * 3;
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[d] - pos[a], vy = pos[d + 1] - pos[a + 1], vz = pos[d + 2] - pos[a + 2];
      x += uy * vz - uz * vy; y += uz * vx - ux * vz; z += ux * vy - uy * vx;
    }
    const l = Math.hypot(x, y, z) || 1;
    nrm[v * 3] = x / l; nrm[v * 3 + 1] = y / l; nrm[v * 3 + 2] = z / l;
  }
  private tmp = new Float64Array(3);
  /** How hollow (below 0) or raised (above 0) the surface is at v. Drives patina and grime. */
  private hollow(v: number) {
    const m = this.tmp, o = v * 3; this.ring(v, m);
    const dx = this.pos[o] - m[0], dy = this.pos[o + 1] - m[1], dz = this.pos[o + 2] - m[2], w = this.idx[this.head[v] < 0 ? 0 : this.head[v] - (this.head[v] % 3) + ((this.head[v] + 1) % 3)] * 3;
    const l = Math.hypot(this.pos[w] - this.pos[o], this.pos[w + 1] - this.pos[o + 1], this.pos[w + 2] - this.pos[o + 2]) || 1;
    this.cav[v] = (dx * this.nrm[o] + dy * this.nrm[o + 1] + dz * this.nrm[o + 2]) / l;
  }
  normals() { for (let v = 0; v < this.nv; v++) this.normal(v); for (let v = 0; v < this.nv; v++) this.hollow(v); }
  /** Call after moving vertices: refreshes shading, bounds and what is sent to the graphics card. */
  moved(list: ArrayLike<number>, n: number) {
    const { idx, head, next, seen } = this, id = ++this.stamp, around: number[] = [];
    for (let i = 0; i < n; i++) {
      const v = list[i];
      if (v >= this.nv) continue;
      for (let c = head[v]; c >= 0; c = next[c]) {
        this.markBox((c / 3) | 0);
        const t = c - (c % 3);
        for (let k = 0; k < 3; k++) { const w = idx[t + k]; if (seen[w] !== id) { seen[w] = id; around.push(w); } }
      }
    }
    for (const v of around) { this.normal(v); this.dirtyV.add(v >> 10); }
    for (const v of around) this.hollow(v);
  }

  // ── Local detail: long edges are split, then turned where that gives better triangles ──
  private unlink(v: number, c: number) {
    let p = this.head[v];
    if (p === c) { this.head[v] = this.next[c]; return; }
    while (this.next[p] !== c) { p = this.next[p]; if (!(p >= 0)) throw new Error("lost corner"); }
    this.next[p] = this.next[c];
  }
  private set(c: number, v: number) { this.idx[c] = v; this.next[c] = this.head[v]; this.head[v] = c; }
  /** The corner that starts edge a to b, or -1. */
  private edge(a: number, b: number) { for (let c = this.head[a]; c >= 0; c = this.next[c]) if (this.idx[c - (c % 3) + ((c + 1) % 3)] === b) return c; return -1; }
  private len2(a: number, b: number) { const p = this.pos; a *= 3; b *= 3; return (p[a] - p[b]) ** 2 + (p[a + 1] - p[b + 1]) ** 2 + (p[a + 2] - p[b + 2]) ** 2; }
  private split(c: number) {
    const { idx } = this, t = c - (c % 3), a = idx[c], b = idx[t + ((c + 1) % 3)], e = this.edge(b, a);
    if (e < 0) return -1;
    this.reserve(this.nv + 1, this.nt + 2);
    const m = this.nv++, p = this.pos, n = this.nrm;
    this.head[m] = -1; this.touch(m);
    let lift = 0; const dir = [0, 0, 0];
    for (const [s, o] of [[a, b], [b, a]]) { // follow the curve of the surface instead of the flat edge
      lift = 0; for (let k = 0; k < 3; k++) lift += (p[o * 3 + k] - p[s * 3 + k]) * 0.5 * n[s * 3 + k];
      for (let k = 0; k < 3; k++) dir[k] -= lift * n[s * 3 + k] * 0.25;
    }
    let l = 0;
    for (let k = 0; k < 3; k++) { p[m * 3 + k] = (p[a * 3 + k] + p[b * 3 + k]) / 2 + dir[k]; n[m * 3 + k] = n[a * 3 + k] + n[b * 3 + k]; l += n[m * 3 + k] ** 2; }
    l = Math.sqrt(l) || 1; for (let k = 0; k < 3; k++) n[m * 3 + k] /= l;
    this.mask[m] = (this.mask[a] + this.mask[b]) / 2;
    for (const q of [c, e]) { // triangle (s, o, x) becomes (s, m, x) and a new (m, o, x)
      const qt = q - (q % 3), q1 = qt + ((q + 1) % 3), q2 = qt + ((q + 2) % 3), o = this.idx[q1], x = this.idx[q2], nt = this.nt++;
      this.touchT((qt / 3) | 0); this.unlink(o, q1); this.set(q1, m);
      this.touchT(nt); this.set(nt * 3, m); this.set(nt * 3 + 1, o); this.set(nt * 3 + 2, x);
    }
    return m;
  }
  /** Splits edges longer than `len` near the current selection. Returns true when triangles changed. */
  refine(p: ArrayLike<number>, r: number, len: number, limit: number) {
    const { sel } = this, id = ++this.stamp, queue: number[] = [], max = len * len, added: number[] = [];
    for (let i = 0; i < this.count; i++) for (let c = this.head[sel[i]]; c >= 0; c = this.next[c]) { const t = (c / 3) | 0; if (this.tseen[t] !== id) { this.tseen[t] = id; queue.push(t); } }
    const near = (v: number) => (this.pos[v * 3] - p[0]) ** 2 + (this.pos[v * 3 + 1] - p[1]) ** 2 + (this.pos[v * 3 + 2] - p[2]) ** 2 < r * r;
    for (let i = 0; i < queue.length && this.nt < limit; i++) {
      const t = queue[i] * 3; let c = -1, l = max;
      for (let k = 0; k < 3; k++) { const a = this.idx[t + k], b = this.idx[t + ((k + 1) % 3)], q = this.len2(a, b); if (q > l) { l = q; c = t + k; } }
      if (c < 0 || !(near(this.idx[t]) || near(this.idx[t + 1]) || near(this.idx[t + 2]))) continue; // always the longest edge, or thin triangles never settle
      const m = this.split(c);
      if (m >= 0) { added.push(m); queue.push(queue[i], this.nt - 2, this.nt - 1); }
    }
    if (!added.length) return false;
    for (let pass = 0; pass < 2; pass++) for (const v of added) { const cs: number[] = []; for (let c = this.head[v]; c >= 0; c = this.next[c]) cs.push(c); for (const c of cs) if (this.idx[c] === v) this.flip(c - (c % 3) + ((c + 1) % 3)); }
    const m = this.tmp;
    for (const v of added) { // even out the spacing without changing the form
      this.ring(v, m); const o = v * 3; let h = 0;
      for (let k = 0; k < 3; k++) { m[k] -= this.pos[o + k]; h += m[k] * this.nrm[o + k]; }
      for (let k = 0; k < 3; k++) this.pos[o + k] += (m[k] - h * this.nrm[o + k]) * 0.4;
    }
    this.moved(added, added.length);
    return true;
  }
  private flip(c: number) {
    const { idx, pos } = this, t = c - (c % 3), a = idx[c], b = idx[t + ((c + 1) % 3)], x = idx[t + ((c + 2) % 3)], e = this.edge(b, a);
    if (e < 0) return;
    const u = e - (e % 3), y = idx[u + ((e + 2) % 3)];
    if (x === y || this.edge(x, y) >= 0 || this.edge(y, x) >= 0) return;
    const cot = (v: number, i: number, j: number) => { let d = 0, p = 0, q = 0; for (let k = 0; k < 3; k++) { const f = pos[i * 3 + k] - pos[v * 3 + k], g = pos[j * 3 + k] - pos[v * 3 + k]; d += f * g; p += f * f; q += g * g; } return d / Math.sqrt(Math.max(1e-30, p * q - d * d)); };
    if (cot(x, a, b) + cot(y, a, b) >= -1e-3) return;
    const n0 = this.faceNormal(t / 3), n1 = this.faceNormal(u / 3);
    if (n0[0] * n1[0] + n0[1] * n1[1] + n0[2] * n1[2] < 0.8) return;
    const ok = (i: number, j: number, k: number) => { const p = (v: number) => [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]], A = p(i), B = p(j), C = p(k), f = B.map((q, s) => q - A[s]), g = C.map((q, s) => q - A[s]); return (f[1] * g[2] - f[2] * g[1]) * n0[0] + (f[2] * g[0] - f[0] * g[2]) * n0[1] + (f[0] * g[1] - f[1] * g[0]) * n0[2] > 0; };
    if (!ok(x, y, b) || !ok(y, x, a)) return;
    this.touchT(t / 3); this.touchT(u / 3);
    for (let k = 0; k < 3; k++) { this.unlink(idx[t + k], t + k); this.unlink(idx[u + k], u + k); }
    this.set(t, x); this.set(t + 1, y); this.set(t + 2, b); this.set(u, y); this.set(u + 1, x); this.set(u + 2, a);
  }
  /** Compact copies, for saving, exporting and handing to the worker. */
  data() { return { pos: this.pos.slice(0, this.nv * 3), idx: this.idx.slice(0, this.nt * 3) }; }
}
