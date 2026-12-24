// Solid operations on a grid: joins, cuts, even resurfacing and hollowing, always giving a closed surface.
export interface Raw { pos: Float32Array; idx: Uint32Array }
export type Op = 'join' | 'cut' | 'common';
interface Grid { n: number[]; o: number[]; h: number; s: Uint8Array; t: Uint8Array[]; edges?: Edges }
/** Which way the surface faces at each crossing, kept only so that hard edges stay hard. */
class Edges {
  key: Int32Array; tri: Int32Array; bits: number;
  constructor(count: number, public list: Raw[]) { this.bits = Math.min(25, Math.max(12, Math.ceil(Math.log2(count * 3)))); this.key = new Int32Array(1 << this.bits).fill(-1); this.tri = new Int32Array(1 << this.bits); }
  private slot(k: number) { const m = (1 << this.bits) - 1; let i = Math.imul(k, 0x9e3779b1) >>> (32 - this.bits); while (this.key[i] !== k && this.key[i] !== -1) i = (i + 1) & m; return i; }
  set(k: number, t: number) { const i = this.slot(k); this.key[i] = k; this.tri[i] = t; }
  owner(k: number) { const s = this.slot(k); return this.key[s] === k ? this.tri[s] : -1; }
  /** Writes the normal to o at i, pointing the given way along axis ax. */
  get(k: number, ax: number, way: number, o: Float64Array, i: number) {
    const s = this.slot(k); if (this.key[s] !== k) return false;
    let t = this.tri[s], q = 0; while (t >= this.list[q].idx.length / 3) t -= this.list[q++].idx.length / 3;
    const { pos, idx } = this.list[q], a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3, ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) * Math.sign([x, y, z][ax] * way || 1) || 1; o[i] = x / l; o[i + 1] = y / l; o[i + 2] = z / l; return true;
  }
}

export function area({ pos, idx }: Raw) {
  let s = 0;
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3, ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    s += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
  }
  return s;
}
export function volume({ pos, idx }: Raw) {
  let s = 0;
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
    s += pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1]) + pos[a + 1] * (pos[b + 2] * pos[c] - pos[b] * pos[c + 2]) + pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c]);
  }
  return s / 6;
}
export function merge(list: Raw[]): Raw {
  const pos = new Float32Array(list.reduce((s, m) => s + m.pos.length, 0)), idx = new Uint32Array(list.reduce((s, m) => s + m.idx.length, 0));
  let p = 0, i = 0;
  for (const m of list) { pos.set(m.pos, p); for (let k = 0; k < m.idx.length; k++) idx[i + k] = m.idx[k] + p / 3; p += m.pos.length; i += m.idx.length; }
  return { pos, idx };
}
export function box(list: Raw[]) {
  const a = [Infinity, Infinity, Infinity], b = [-Infinity, -Infinity, -Infinity];
  for (const { pos } of list) for (let i = 0; i < pos.length; i++) { const k = i % 3; if (pos[i] < a[k]) a[k] = pos[i]; if (pos[i] > b[k]) b[k] = pos[i]; }
  return { min: a, max: b };
}

function grid(list: Raw[], h: number, cap: number): Grid {
  const { min, max } = box(list), size = max.map((x, k) => x - min[k]);
  h = Math.max(h, Math.cbrt((size[0] + 6 * h) * (size[1] + 6 * h) * (size[2] + 6 * h) / cap));
  // Nodes sit evenly either side of x = 0, so a symmetrical piece stays symmetrical.
  const lo = Math.floor(min[0] / h) - 2, n = [Math.ceil(max[0] / h) + 3 - lo, Math.ceil(size[1] / h) + 6, Math.ceil(size[2] / h) + 6];
  const total = n[0] * n[1] * n[2];
  return { n, h, o: [(lo + 0.5) * h, min[1] - 2.371 * h, min[2] - 2.433 * h], s: new Uint8Array(total), t: [0, 1, 2].map(() => new Uint8Array(total)) };
}

/** Marks which nodes are inside, and where the surface crosses the lines between them. */
function fill(g: Grid, solids: Raw[], op: Op) {
  const { n, o, h, edges } = g, step = [1, n[0], n[0] * n[1]];
  for (let ax = 0; ax < 3; ax++) {
    const u = (ax + 1) % 3, v = (ax + 2) % 3, lines = n[u] * n[v];
    let cap = 1 << 16, m = 0, line = new Uint32Array(cap), at = new Float32Array(cap), dir = new Int8Array(cap), own = new Int32Array(cap), before = 0;
    solids.forEach(({ pos, idx }, si) => {
      for (let i = 0; i < idx.length; i += 3) {
        const A = idx[i], B = idx[i + 1], C = idx[i + 2];
        const au = (pos[A * 3 + u] - o[u]) / h, av = (pos[A * 3 + v] - o[v]) / h, bu = (pos[B * 3 + u] - o[u]) / h, bv = (pos[B * 3 + v] - o[v]) / h, cu = (pos[C * 3 + u] - o[u]) / h, cv = (pos[C * 3 + v] - o[v]) / h;
        const det = (bu - au) * (cv - av) - (bv - av) * (cu - au);
        if (det === 0) continue;
        const u0 = Math.max(0, Math.ceil(Math.min(au, bu, cu))), u1 = Math.min(n[u] - 1, Math.floor(Math.max(au, bu, cu))), v0 = Math.max(0, Math.ceil(Math.min(av, bv, cv))), v1 = Math.min(n[v] - 1, Math.floor(Math.max(av, bv, cv)));
        if (u0 > u1 || v0 > v1) continue;
        const za = (pos[A * 3 + ax] - o[ax]) / h, zb = (pos[B * 3 + ax] - o[ax]) / h, zc = (pos[C * 3 + ax] - o[ax]) / h;
        // Each edge is always measured from its lower-numbered end, so neighbours never both claim or both miss a line.
        const side = (P: number, Q: number, pu: number, pv: number, qu: number, qv: number, x: number, y: number) => P < Q ? ((qu - pu) * (y - pv) - (qv - pv) * (x - pu) >= 0) : !((pu - qu) * (y - qv) - (pv - qv) * (x - qu) >= 0);
        for (let y = v0; y <= v1; y++) for (let x = u0; x <= u1; x++) {
          const s = side(A, B, au, av, bu, bv, x, y);
          if (s !== side(B, C, bu, bv, cu, cv, x, y) || s !== side(C, A, cu, cv, au, av, x, y)) continue;
          const wb = ((x - au) * (cv - av) - (y - av) * (cu - au)) / det, wc = ((bu - au) * (y - av) - (bv - av) * (x - au)) / det;
          if (m === cap) { cap *= 2; const a = new Uint32Array(cap), b = new Float32Array(cap), c = new Int8Array(cap), e = new Int32Array(cap); a.set(line); b.set(at); c.set(dir); e.set(own); line = a; at = b; dir = c; own = e; }
          line[m] = x + y * n[u]; own[m] = before + i / 3; at[m] = za + wb * (zb - za) + wc * (zc - za); dir[m++] = (s ? -1 : 1) * (si + 1);
        }
      }
      before += idx.length / 3;
    });
    const start = new Uint32Array(lines + 1);
    for (let i = 0; i < m; i++) start[line[i] + 1]++;
    for (let i = 0; i < lines; i++) start[i + 1] += start[i];
    const fillAt = start.slice(), ord = new Uint32Array(m);
    for (let i = 0; i < m; i++) ord[fillAt[line[i]]++] = i;
    const T = g.t[ax], S = g.s, st = step[ax];
    for (let l = 0; l < lines; l++) {
      const a = start[l], b = start[l + 1];
      if (a === b) continue;
      for (let i = a + 1; i < b; i++) { const q = ord[i]; let j = i - 1; while (j >= a && at[ord[j]] > at[q]) { ord[j + 1] = ord[j]; j--; } ord[j + 1] = q; }
      const base = (l % n[u]) * step[u] + ((l / n[u]) | 0) * step[v];
      let wa = 0, wb = 0, wc = 0, on = false, from = 0;
      for (let i = a; i < b; i++) {
        const q = ord[i], d = dir[q];
        const k = Math.abs(d); if (k === 1) wa += d; else if (k === 2) wb += d / 2; else wc += d / 3;
        const now = wc !== 0 || (op === 'join' ? wa > 0 || wb !== 0 : op === 'cut' ? wa > 0 && wb === 0 : wa > 0 && wb !== 0);
        if (now === on) continue;
        on = now;
        const z = at[q], c = Math.floor(z);
        if (c >= 0 && c < n[ax]) { T[base + c * st] = Math.max(1, Math.min(255, Math.round((z - c) * 256))); edges?.set((base + c * st) * 3 + ax, own[q]); }
        if (ax === 0) { if (now) from = Math.max(0, c + 1); else for (let k = from; k <= c && k < n[0]; k++) S[base + k] = 1; }
      }
    }
  }
}

// Corner patterns where two surfaces would touch along an edge or a point, and the smallest filling that avoids it.
const CORNER = (x: number, y: number, z: number) => 1 << (x + y * 2 + z * 4);
const FIX = (() => {
  const bad = (c: number) => {
    for (let ax = 0; ax < 3; ax++) for (let s = 0; s < 2; s++) {
      const q = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) => { const p = [0, 0, 0]; p[ax] = s; p[(ax + 1) % 3] = a; p[(ax + 2) % 3] = b; return (c & CORNER(p[0], p[1], p[2])) !== 0; });
      if (q[0] === q[2] && q[1] === q[3] && q[0] !== q[1]) return true;
    }
    const inv = 255 - c;
    for (let i = 0; i < 4; i++) if (c === ((1 << i) | (1 << (7 - i))) || inv === ((1 << i) | (1 << (7 - i)))) return true;
    return false;
  };
  const bits = (x: number) => { let n = 0; for (; x; x >>= 1) n += x & 1; return n; };
  return Uint8Array.from({ length: 256 }, (_, c) => { if (!bad(c)) return c; let best = 255; for (let d = 0; d < 256; d++) if ((d & c) === c && !bad(d) && bits(d) < bits(best)) best = d; return best; });
})();

function repair(g: Grid) {
  const { n, s, t } = g, X = n[0], XY = n[0] * n[1], at = [0, 1, X, X + 1, XY, XY + 1, XY + X, XY + X + 1], step = [1, X, XY];
  const code = (c: number) => { let k = 0; for (let i = 0; i < 8; i++) k |= s[c + at[i]] << i; return k; };
  const work: number[] = [];
  const check = (c: number) => { const k = code(c), f = FIX[k]; if (f === k) return; for (let i = 0; i < 8; i++) if ((f ^ k) >> i & 1) {
    const q = c + at[i]; s[q] = 1;
    for (let a = 0; a < 3; a++) { if (!s[q + step[a]]) t[a][q] = 40; if (!s[q - step[a]]) t[a][q - step[a]] = 216; }
    for (let j = 0; j < 8; j++) work.push(q - at[j]);
  } };
  for (let z = 0; z < n[2] - 1; z++) for (let y = 0; y < n[1] - 1; y++) for (let x = 0, c = z * XY + y * X; x < X - 1; x++, c++) {
    const a = s[c] + s[c + 1] + s[c + X] + s[c + X + 1] + s[c + XY] + s[c + XY + 1] + s[c + XY + X] + s[c + XY + X + 1];
    if (a > 1 && a < 7) check(c);
  }
  while (work.length) check(work.pop()!);
}

function extract(g: Grid, first = 0): Raw & { hard: Uint8Array; made: Uint8Array } {
  const { n, o, h, s, t, edges } = g, P = new Float64Array(36), N = new Float64Array(36), J = [0, 0, 0];
  let hard = new Uint8Array(1 << 17), made = new Uint8Array(1 << 17), fresh = false;
  const X = n[0], Y = n[1], XY = X * Y;
  let pos = new Float32Array(1 << 18), idx = new Uint32Array(1 << 20), nv = 0, ni = 0;
  let prev = new Int32Array(XY), cur = new Int32Array(XY);
  const quad = (a: number, b: number, c: number, d: number, out: boolean) => {
    if (!out) { const q = b; b = d; d = q; }
    if (ni + 6 > idx.length) { const q = new Uint32Array(idx.length * 2); q.set(idx); idx = q; }
    const l = (p: number, q: number) => (pos[p * 3] - pos[q * 3]) ** 2 + (pos[p * 3 + 1] - pos[q * 3 + 1]) ** 2 + (pos[p * 3 + 2] - pos[q * 3 + 2]) ** 2;
    // Along a crisp edge the split follows the edge; elsewhere it takes the shorter way across.
    const ac = hard[a] & hard[c], bd = hard[b] & hard[d];
    if (ac !== bd ? ac : l(a, c) <= l(b, d)) { idx[ni++] = a; idx[ni++] = b; idx[ni++] = c; idx[ni++] = a; idx[ni++] = c; idx[ni++] = d; }
    else { idx[ni++] = b; idx[ni++] = c; idx[ni++] = d; idx[ni++] = b; idx[ni++] = d; idx[ni++] = a; }
  };
  const note = (q: number, ax: number, inside: number, x: number, y: number, z: number, m: number) => { P[m * 3] = x; P[m * 3 + 1] = y; P[m * 3 + 2] = z; if (edges!.owner(q * 3 + ax) >= first) fresh = true; if (!edges!.get(q * 3 + ax, ax, inside ? 1 : -1, N, m * 3)) N[m * 3] = N[m * 3 + 1] = N[m * 3 + 2] = 0; };
  /** Where flat faces that meet at an angle cross, relative to the average point. False on smooth parts. */
  const corner = (m: number, x: number, y: number, z: number) => {
    let a = 0, b = 0, c = 0; for (let i = 0; i < m * 3; i += 3) { a += N[i]; b += N[i + 1]; c += N[i + 2]; }
    const l = Math.hypot(a, b, c) || 1; let low = 1; for (let i = 0; i < m * 3; i += 3) if (N[i] || N[i + 1] || N[i + 2]) low = Math.min(low, (N[i] * a + N[i + 1] * b + N[i + 2] * c) / l); if (low > 0.8) return false;
    let xx = 0.06, yy = 0.06, zz = 0.06, xy = 0, xz = 0, yz = 0, u = 0, v = 0, w = 0;
    for (let i = 0; i < m * 3; i += 3) { const p = N[i], q = N[i + 1], r = N[i + 2], d = p * (P[i] - x) + q * (P[i + 1] - y) + r * (P[i + 2] - z); xx += p * p; yy += q * q; zz += r * r; xy += p * q; xz += p * r; yz += q * r; u += p * d; v += q * d; w += r * d; }
    const A = yy * zz - yz * yz, B = xz * yz - xy * zz, C = xy * yz - xz * yy, det = xx * A + xy * B + xz * C, F = xx * zz - xz * xz, G = xy * xz - xx * yz, H = xx * yy - xy * xy, lim = (q: number, s: number) => Math.max(-0.1 - s, Math.min(1.1 - s, q));
    J[0] = lim((A * u + B * v + C * w) / det, x); J[1] = lim((B * u + F * v + G * w) / det, y); J[2] = lim((C * u + G * v + H * w) / det, z); return true;
  };
  for (let z = 0; z < n[2] - 1; z++) {
    for (let y = 0; y < Y - 1; y++) for (let x = 0, c = z * XY + y * X; x < X - 1; x++, c++) {
      const s0 = s[c], sum = s0 + s[c + 1] + s[c + X] + s[c + X + 1] + s[c + XY] + s[c + XY + 1] + s[c + XY + X] + s[c + XY + X + 1];
      if (sum === 0 || sum === 8) continue;
      let px = 0, py = 0, pz = 0, m = 0; fresh = false;
      for (let i = 0; i < 4; i++) {
        const a = i & 1, b = i >> 1; let q = c + a * X + b * XY;
        if (s[q] !== s[q + 1]) { const f = (t[0][q] || 128) / 256; px += f; py += a; pz += b; if (edges) note(q, 0, s[q], f, a, b, m); m++; }
        q = c + a * XY + b; if (s[q] !== s[q + X]) { const f = (t[1][q] || 128) / 256; py += f; pz += a; px += b; if (edges) note(q, 1, s[q], b, f, a, m); m++; }
        q = c + a + b * X; if (s[q] !== s[q + XY]) { const f = (t[2][q] || 128) / 256; pz += f; px += a; py += b; if (edges) note(q, 2, s[q], a, b, f, m); m++; }
      }
      px /= m; py /= m; pz /= m; const crisp = !!edges && corner(m, px, py, pz); if (crisp) { px += J[0]; py += J[1]; pz += J[2]; }
      if ((nv + 1) * 3 > pos.length) { const q = new Float32Array(pos.length * 2); q.set(pos); pos = q; const w = new Uint8Array(pos.length); w.set(hard); hard = w; const u = new Uint8Array(pos.length); u.set(made); made = u; }
      pos[nv * 3] = o[0] + (x + px) * h; pos[nv * 3 + 1] = o[1] + (y + py) * h; pos[nv * 3 + 2] = o[2] + (z + pz) * h; hard[nv] = +crisp; made[nv] = +fresh;
      const f = y * X + x; cur[f] = nv++;
      if (s0 !== s[c + 1]) quad(prev[f - X], prev[f], cur[f], cur[f - X], !!s0);
      if (s0 !== s[c + X]) quad(prev[f - 1], cur[f - 1], cur[f], prev[f], !!s0);
      if (s0 !== s[c + XY]) quad(cur[f - X - 1], cur[f - X], cur[f], cur[f - 1], !!s0);
    }
    const q = prev; prev = cur; cur = q;
  }
  return { pos: pos.slice(0, nv * 3), idx: idx.slice(0, ni), hard, made };
}

/** Evens out triangle spacing along the surface; `soft` above 0 also smooths the form. */
export function relax(m: Raw & { hard?: Uint8Array }, times: number, soft = 0) {
  const { pos, idx, hard } = m, nv = pos.length / 3, sum = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), cnt = new Uint8Array(nv);
  for (let it = 0; it < times; it++) {
    sum.fill(0); nrm.fill(0); cnt.fill(0);
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3, ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      for (let k = 0; k < 3; k++) { const v = idx[i + k] * 3, w = idx[i + ((k + 1) % 3)] * 3; nrm[v] += x; nrm[v + 1] += y; nrm[v + 2] += z; sum[v] += pos[w]; sum[v + 1] += pos[w + 1]; sum[v + 2] += pos[w + 2]; cnt[idx[i + k]]++; }
    }
    for (let v = 0, o = 0; v < nv; v++, o += 3) {
      if (hard?.[v]) continue;
      const c = cnt[v] || 1, dx = sum[o] / c - pos[o], dy = sum[o + 1] / c - pos[o + 1], dz = sum[o + 2] / c - pos[o + 2], l = nrm[o] ** 2 + nrm[o + 1] ** 2 + nrm[o + 2] ** 2 || 1, f = (dx * nrm[o] + dy * nrm[o + 1] + dz * nrm[o + 2]) / l * (1 - soft);
      pos[o] += (dx - f * nrm[o]) * 0.5; pos[o + 1] += (dy - f * nrm[o + 1]) * 0.5; pos[o + 2] += (dz - f * nrm[o + 2]) * 0.5;
    }
  }
  return m;
}

/** Takes the saw teeth off rims that a cut or an added part has just `made`, easing them by about one step of the grid. */
function hone(m: Raw & { made: Uint8Array }, times: number) {
  const { pos, idx, made } = m, nv = pos.length / 3, sum = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), area = new Float32Array(nv), cnt = new Uint8Array(nv), w = new Float32Array(nv);
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3, ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.sqrt(x * x + y * y + z * z);
    for (let k = 0; k < 3; k++) { const n = idx[i + k]; nrm[n * 3] += x; nrm[n * 3 + 1] += y; nrm[n * 3 + 2] += z; area[n] += l; cnt[n]++; }
  }
  const bend = Float32Array.from({ length: nv }, (_, v) => made[v] && Math.min(1, Math.max(0, (1 - Math.hypot(nrm[v * 3], nrm[v * 3 + 1], nrm[v * 3 + 2]) / (area[v] || 1) - 0.01) / 0.04)));
  for (let i = 0; i < idx.length; i += 3) { const b = Math.max(bend[idx[i]], bend[idx[i + 1]], bend[idx[i + 2]]) * 0.8; for (let k = 0; k < 3; k++) { const n = idx[i + k]; w[n] = Math.max(w[n], bend[n], b); } }
  for (let it = 0; it < times; it++) {
    sum.fill(0);
    for (let i = 0; i < idx.length; i += 3) for (let k = 0; k < 3; k++) { const v = idx[i + k] * 3, o = idx[i + ((k + 1) % 3)] * 3; sum[v] += pos[o]; sum[v + 1] += pos[o + 1]; sum[v + 2] += pos[o + 2]; }
    for (let v = 0, o = 0; v < nv; v++, o += 3) { const f = w[v] * 0.5; if (!f) continue; const c = cnt[v] || 1; pos[o] += (sum[o] / c - pos[o]) * f; pos[o + 1] += (sum[o + 1] / c - pos[o + 1]) * f; pos[o + 2] += (sum[o + 2] / c - pos[o + 2]) * f; }
  }
  return m;
}

/** Drops loose crumbs, then orders triangles so that neighbours sit together in memory. */
export function tidy(m: Raw, crumbs = 0.002): Raw {
  const { pos, idx } = m, nv = pos.length / 3, nt = idx.length / 3, up = Uint32Array.from({ length: nv }, (_, i) => i);
  const root = (i: number) => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
  for (let i = 0; i < idx.length; i += 3) { const a = root(idx[i]); up[root(idx[i + 1])] = a; up[root(idx[i + 2])] = a; }
  const size = new Uint32Array(nv); let big = 0;
  for (let i = 0; i < idx.length; i += 3) { const r = root(idx[i]); if (++size[r] > size[big]) big = r; }
  const { min, max } = box([m]), f = 1023.99 / Math.max(1e-9, max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  const spread = (x: number) => { x = (x | (x << 16)) & 0x30000ff; x = (x | (x << 8)) & 0x300f00f; x = (x | (x << 4)) & 0x30c30c3; return (x | (x << 2)) & 0x9249249; };
  const key = new Uint32Array(nt); let ord = new Uint32Array(nt), n = 0;
  for (let t = 0; t < nt; t++) {
    if (size[root(idx[t * 3])] < size[big] * crumbs) continue;
    const v = idx[t * 3] * 3; key[t] = spread((pos[v] - min[0]) * f) | (spread((pos[v + 1] - min[1]) * f) << 1) | (spread((pos[v + 2] - min[2]) * f) << 2); ord[n++] = t;
  }
  ord = ord.subarray(0, n); let to = new Uint32Array(n);
  for (const sh of [6, 14, 22]) { const c = new Uint32Array(257); for (let i = 0; i < n; i++) c[((key[ord[i]] >>> sh) & 255) + 1]++; for (let i = 0; i < 256; i++) c[i + 1] += c[i]; for (let i = 0; i < n; i++) to[c[(key[ord[i]] >>> sh) & 255]++] = ord[i]; const q = ord; ord = to; to = q; }
  const ren = new Int32Array(nv).fill(-1), P = new Float32Array(pos.length), I = new Uint32Array(n * 3); let k = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) { const v = idx[ord[i] * 3 + j]; if (ren[v] < 0) { ren[v] = k; P[k * 3] = pos[v * 3]; P[k * 3 + 1] = pos[v * 3 + 1]; P[k * 3 + 2] = pos[v * 3 + 2]; k++; } I[i * 3 + j] = ren[v]; }
  return { pos: P.slice(0, k * 3), idx: I };
}

/** Keeps only the separate skins that pass a test on their signed volume; a sealed space inside counts as negative. */
export function pick(m: Raw, keep: (vol: number, big: number) => boolean): Raw {
  const { pos, idx } = m, up = Uint32Array.from({ length: pos.length / 3 }, (_, i) => i), root = (i: number) => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; }, vol = new Map<number, number>();
  for (let i = 0; i < idx.length; i += 3) { up[root(idx[i])] = root(idx[i + 1]); up[root(idx[i + 1])] = root(idx[i + 2]); }
  const { min } = box([m]);
  for (let i = 0; i < idx.length; i += 3) { const [a, b, c] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3], [ax, ay, az] = [pos[a] - min[0], pos[a + 1] - min[1], pos[a + 2] - min[2]], [bx, by, bz] = [pos[b] - min[0], pos[b + 1] - min[1], pos[b + 2] - min[2]], [cx, cy, cz] = [pos[c] - min[0], pos[c + 1] - min[1], pos[c + 2] - min[2]], r = root(idx[i]); vol.set(r, (vol.get(r) ?? 0) + (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6); }
  if (vol.size < 2) return m;
  const big = Math.max(...vol.values()), ok = new Set([...vol].filter(([, v]) => keep(v, big)).map(([k]) => k)); if (ok.size === vol.size) return m;
  const out: number[] = []; for (let i = 0; i < idx.length; i += 3) if (ok.has(root(idx[i]))) out.push(idx[i], idx[i + 1], idx[i + 2]);
  return tidy({ pos, idx: Uint32Array.from(out) }, 0);
}

const NONE: Raw = { pos: new Float32Array(0), idx: new Uint32Array(0) };
/** Combines A with B, then adds C, into one closed surface of about `target` triangles. */
export function solid(a: Raw, b: Raw | null, op: Op, target: number, cap: number, minCell = 0, c: Raw | null = null, round = false): Raw {
  const list = [a, b ?? NONE, c ?? NONE], sized = [op === 'common' && b ? b : a, ...(op === 'join' && b ? [b] : []), ...(c ? [c] : [])];
  const span = op !== 'common' || !b ? sized : (() => { const p = box([a]), q = box([b]), lo = p.min.map((x, k) => Math.max(x, q.min[k])), hi = p.max.map((x, k) => Math.max(lo[k], Math.min(x, q.max[k]))); return [{ pos: Float32Array.from([...lo, ...hi]), idx: b.idx }, ...(c ? [c] : [])]; })();
  const all = sized.reduce((s, m) => s + area(m), 0), aim = 3 * all / target; let cell = Math.max(minCell, Math.sqrt(aim)), m!: ReturnType<typeof extract>;
  // Parts that end up buried or cut away make the first guess too coarse, so it is corrected once.
  for (let pass = 0; pass < 2; pass++) {
    const g = grid(span, cell, cap); g.edges = new Edges(all / g.h / g.h * 1.6 + 1000, list);
    fill(g, list, op); repair(g); m = extract(g, round ? 0 : a.idx.length / 3);
    const got = m.idx.length / 3, next = Math.max(minCell, g.h * Math.sqrt(got / target));
    if (!got) throw new Error('Nothing is left after that change.');
    if (got > target * 0.75 || next > g.h * 0.93 || g.h > cell * 1.01) break;
    cell = next;
  }
  relax(m, 4); return pick(tidy(hone(m, 9)), (v, big) => v > 0 || v < -big * 0.01); // tiny sealed bubbles are never wanted
}

/** The inside wall of a hollow piece, `wall` below the surface, as its own closed surface. Null when too thin to hollow. */
export function inner(a: Raw, wall: number, cap: number): Raw | null {
  const g = grid([a], wall / 3, cap); fill(g, [a], 'join');
  const { n, s, t, h } = g, X = n[0], XY = n[0] * n[1], N = s.length, step = [1, X, XY], near = new Float32Array(N * 3).fill(1e6), d2 = new Float32Array(N).fill(1e12);
  const seed = (q: number, ax: number, v: number) => { if (v * v < d2[q]) { d2[q] = v * v; near[q * 3] = near[q * 3 + 1] = near[q * 3 + 2] = 0; near[q * 3 + ax] = v; } };
  for (let ax = 0; ax < 3; ax++) for (let q = 0; q < N - step[ax]; q++) if (s[q] !== s[q + step[ax]]) { const f = (t[ax][q] || 128) / 256; seed(q, ax, f); seed(q + step[ax], ax, f - 1); }
  const back: number[][] = [];
  for (let z = -1; z <= 0; z++) for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) if (z < 0 || y < 0 || (y === 0 && x < 0)) back.push([x, y, z, x + y * X + z * XY]);
  for (let pass = 0; pass < 2; pass++) for (const sg of [1, -1]) for (let i = 0; i < N; i++) {
    const q = sg > 0 ? i : N - 1 - i;
    if (!s[q]) continue; // inside nodes never touch the border, so neighbours always exist
    for (const [x, y, z, off] of back) { const r = (q + off * sg) * 3, vx = near[r] + x * sg, vy = near[r + 1] + y * sg, vz = near[r + 2] + z * sg, d = vx * vx + vy * vy + vz * vz; if (d < d2[q]) { d2[q] = d; near[q * 3] = vx; near[q * 3 + 1] = vy; near[q * 3 + 2] = vz; } }
  }
  const w = wall / h, S = new Uint8Array(N), dist = (q: number) => s[q] ? Math.sqrt(d2[q]) : -Math.sqrt(d2[q]); let any = false;
  for (let q = 0; q < N; q++) if (s[q] && dist(q) > w) { S[q] = 1; any = true; }
  if (!any) return null;
  for (let ax = 0; ax < 3; ax++) for (let q = 0; q < N - step[ax]; q++) if (S[q] !== S[q + step[ax]]) { const a0 = dist(q), a1 = dist(q + step[ax]); t[ax][q] = Math.max(1, Math.min(255, Math.round(256 * (w - a0) / (a1 - a0 || 1)))); }
  g.s = S; repair(g);
  return tidy(relax(extract(g), 3, 0.5), 0.02);
}
