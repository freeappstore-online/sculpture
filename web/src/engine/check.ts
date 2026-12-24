// Looks a piece over before it is printed: is it closed, how big, how thin, does it stand?
import { Mesh } from './mesh';
import { area, type Raw, volume } from './voxel';
export interface Report { closed: boolean; open: number; volume: number; area: number; shells: number; size: number[]; thin: number; thinnest: number; overhang: number; contact: number; stands: boolean; heat: Float32Array }
/** Every edge must be used once each way. Returns how many are not. */
export function openEdges(idx: Uint32Array, nv: number) {
  let bits = Math.ceil(Math.log2(idx.length * 2 + 16)); const key = new Float64Array(1 << bits), n = new Int8Array(1 << bits), m = (1 << bits) - 1; let bad = 0; bits = 0;
  for (let i = 0; i < idx.length; i += 3) for (let k = 0; k < 3; k++) { const a = idx[i + k], b = idx[i + ((k + 1) % 3)], q = Math.min(a, b) * nv + Math.max(a, b) + 1; let h = (Math.imul(a ^ b, 0x9e3779b1) ^ Math.imul(Math.min(a, b), 0x85ebca6b)) & m; while (key[h] && key[h] !== q) h = (h + 1) & m; key[h] = q; const s = a < b ? 1 : 4; if ((n[h] & s) !== 0) bad++; n[h] |= s; }
  for (let i = 0; i <= m; i++) if (key[i] && n[i] !== 5) bad++;
  return bad;
}
export function shells({ pos, idx }: Raw) { const up = Uint32Array.from({ length: pos.length / 3 }, (_, i) => i), root = (i: number) => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; }; for (let i = 0; i < idx.length; i += 3) { up[root(idx[i])] = root(idx[i + 1]); up[root(idx[i + 1])] = root(idx[i + 2]); } let n = 0; for (let i = 0; i < idx.length; i += 3) for (let k = 0; k < 3; k++) if (up[idx[i + k]] === idx[i + k]) { up[idx[i + k]] = 0xffffffff; n++; } return n; }
/** mm is the real length of one model unit. Lengths in the report are millimetres. */
export function inspect(raw: Raw, mm: number, wall: number, least = 45): Report {
  const m = new Mesh(raw.pos, raw.idx), { min, max } = m.bounds(), open = openEdges(raw.idx, m.nv), size = max.map((x, k) => (x - min[k]) * mm);
  const heat = new Float32Array(m.nv), known = new Uint8Array(m.nv), every = Math.max(1, Math.round(m.nv / 26000)), far = wall * 3 / mm, start = 0.002 * Math.max(...size) / mm; let thin = 0, seen = 0, low = Infinity;
  for (let v = 0; v < m.nv; v += every) { const o = v * 3, d = [-m.nrm[o], -m.nrm[o + 1], -m.nrm[o + 2]], h = m.ray([m.pos[o] + d[0] * start * 0.02, m.pos[o + 1] + d[1] * start * 0.02, m.pos[o + 2] + d[2] * start * 0.02], d, -1, start * 0.05, far); const t = h ? h.t * mm : Infinity; seen++; known[v] = 1; if (t < low) low = t; if (t < wall) { thin++; heat[v] = 0.5 + 0.5 * (1 - t / wall); } }
  if (every > 1) for (let pass = 0; pass < Math.ceil(Math.sqrt(every)) + 2; pass++) for (let i = 0; i < m.nt; i++) { const [a, b, c] = [m.idx[i * 3], m.idx[i * 3 + 1], m.idx[i * 3 + 2]]; for (const [x, y] of [[a, b], [b, c], [c, a]]) if (known[x] && !known[y]) { heat[y] = heat[x]; known[y] = 2; } }
  const cos = -Math.cos(least * Math.PI / 180), total = area(raw); let over = 0, contact = 0; const pts: number[][] = [], mid = [0, 0, 0]; let vol = 0;
  for (let i = 0; i < m.nt; i++) {
    const [a, b, c] = [0, 1, 2].map((k) => m.idx[i * 3 + k] * 3), p = m.pos, u = [0, 1, 2].map((k) => p[b + k] - p[a + k]), w = [0, 1, 2].map((k) => p[c + k] - p[a + k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1e-12;
    const s = (p[a] * n[0] + p[a + 1] * n[1] + p[a + 2] * n[2]) / 6; vol += s; for (let k = 0; k < 3; k++) mid[k] += s * (p[a + k] + p[b + k] + p[c + k]) / 4;
    const y = (Math.max(p[a + 1], p[b + 1], p[c + 1]) - min[1]) * mm; if (n[1] / l < cos) { if (y < Math.max(0.3, size[1] * 0.004)) { contact += l / 2; pts.push([p[a], p[a + 2]], [p[b], p[b + 2]], [p[c], p[c + 2]]); } else over += l / 2; }
  }
  const cx = mid[0] / vol, cz = mid[2] / vol, hull = convex(pts); let stands = hull.length > 2; for (let i = 0; i < hull.length; i++) { const a = hull[i], b = hull[(i + 1) % hull.length]; if ((b[0] - a[0]) * (cz - a[1]) - (b[1] - a[1]) * (cx - a[0]) < 0) stands = false; }
  return { closed: open === 0, open, volume: volume(raw) * mm ** 3, area: total * mm * mm, shells: shells(raw), size, thin: thin / seen, thinnest: low, overhang: over / total, contact: contact * mm * mm, stands, heat };
}
function convex(p: number[][]) { const s = p.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), half = (l: number[][]) => { const h: number[][] = []; for (const q of l) { while (h.length > 1 && (h[h.length - 1][0] - h[h.length - 2][0]) * (q[1] - h[h.length - 2][1]) - (h[h.length - 1][1] - h[h.length - 2][1]) * (q[0] - h[h.length - 2][0]) <= 0) h.pop(); h.push(q); } h.pop(); return h; }; return s.length < 3 ? [] : [...half(s), ...half(s.reverse())]; }
/** Closed outlines where a level plane at height y passes through the piece, as x, z pairs. */
export function section({ pos, idx }: Raw, y: number): number[][] {
  const nv = pos.length / 3, link = new Map<number, number>(), at = new Map<number, [number, number]>(), up = (v: number) => pos[v * 3 + 1] >= y;
  const cross = (a: number, b: number) => { const k = Math.min(a, b) * nv + Math.max(a, b); if (!at.has(k)) { const lo = Math.min(a, b), hi = Math.max(a, b), t = (y - pos[lo * 3 + 1]) / (pos[hi * 3 + 1] - pos[lo * 3 + 1]); at.set(k, [pos[lo * 3] + (pos[hi * 3] - pos[lo * 3]) * t, pos[lo * 3 + 2] + (pos[hi * 3 + 2] - pos[lo * 3 + 2]) * t]); } return k; };
  for (let i = 0; i < idx.length; i += 3) { let from = -1, to = -1; for (let k = 0; k < 3; k++) { const a = idx[i + k], b = idx[i + ((k + 1) % 3)]; if (up(a) && !up(b)) from = cross(a, b); else if (!up(a) && up(b)) to = cross(a, b); } if (from >= 0 && to >= 0) link.set(from, to); }
  const out: number[][] = [];
  while (link.size) { const s = link.keys().next().value as number, loop: number[] = []; let q: number | undefined = s; while (q !== undefined && link.has(q)) { loop.push(...at.get(q)!); const n: number = link.get(q)!; link.delete(q); q = n; } if (loop.length > 5) out.push(loop); }
  return out;
}
