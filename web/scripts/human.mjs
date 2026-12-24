// Packs the human base model into public/human.bin at build time.
// Source: MakeHuman core assets (base mesh, targets, skeleton, face poses), released under CC0 1.0.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const COMMIT = '1f508f6083b2f823dab15de924b3bde72e08d77c';
const ROOT = `https://raw.githubusercontent.com/makehumancommunity/makehuman/${COMMIT}/makehuman/data/`;
const DIGEST = '4d56492e70eb60fdf4d7357fca8516b474d6e52268057cd50cf40c364373721b';
const OUT = new URL('../public/human.bin', import.meta.url);
const CACHE = new URL('../node_modules/.cache/human/', import.meta.url);
if (existsSync(OUT) && !process.argv.includes('--force')) process.exit(0);

const T = 'targets/';
const macro = [];
for (const s of ['female', 'male']) for (const a of ['young', 'old']) {
  for (const e of ['african', 'asian', 'caucasian']) macro.push([`${e}-${s}-${a}`, [`${T}macrodetails/${e}-${s}-${a}.target`]]);
  if (a === 'young') for (const m of ['min', 'average', 'max']) for (const w of ['min', 'average', 'max'])
    macro.push([`${s}-${m}-${w}`, [`${T}macrodetails/universal-${s}-young-${m}muscle-${w}weight.target`]]);
}
const pair = (key, group, name, lo = 'decr', hi = 'incr') => [[`${key}-`, lo], [`${key}+`, hi]].map(([k, end]) =>
  [k, name[1] === '-' ? ['l', 'r'].map((s) => `${T}${group}/${s}${name.slice(1)}-${end}.target`) : [`${T}${group}/${name}-${end}.target`]]);
const detail = [
  ['oval', [`${T}head/head-oval.target`]], ['round', [`${T}head/head-round.target`]], ['square', [`${T}head/head-square.target`]],
  ...pair('lines', 'head', 'head-age'), ...pair('temple', 'forehead', 'forehead-temple'), ...pair('forehead', 'forehead', 'forehead-scale-vert'),
  ...pair('brow', 'eyebrows', 'eyebrows-trans', 'backward', 'forward'), ...pair('eyes', 'eyes', 'l-eye-scale'), ...pair('lids', 'eyes', 'l-eye-height2'),
  ...pair('tilt', 'eyes', 'l-eye-corner1', 'down', 'up'), ...pair('noseWide', 'nose', 'nose-scale-horiz'), ...pair('noseLong', 'nose', 'nose-scale-vert'),
  ...pair('noseDeep', 'nose', 'nose-scale-depth'), ...pair('hump', 'nose', 'nose-hump'), ...pair('tip', 'nose', 'nose-point', 'down', 'up'),
  ...pair('mouth', 'mouth', 'mouth-scale-horiz'), ...pair('lipUp', 'mouth', 'mouth-upperlip-volume'), ...pair('lipLow', 'mouth', 'mouth-lowerlip-volume'),
  ...pair('chin', 'chin', 'chin-prominent'), ...pair('jaw', 'chin', 'chin-width'), ...pair('cheekbones', 'cheek', 'l-cheek-bones'),
  ...pair('cheeks', 'cheek', 'l-cheek-volume'), ...pair('ears', 'ears', 'l-ear-scale'), ...pair('neck', 'neck', 'neck-scale-horiz'),
];
const LR = (...n) => n.flatMap((x) => [`Left${x}`, `Right${x}`]);
const faces = {
  smile: ['MouthLeftPullUp', 'MouthRightPullUp', ...LR('CheekUp')], sad: ['MouthLeftPullDown', 'MouthRightPullDown', ...LR('InnerBrowUp')],
  open: ['JawDrop'], shut: LR('UpperLidClosed'), raise: LR('InnerBrowUp', 'OuterBrowUp'), frown: [...LR('BrowDown'), 'NoseWrinkler'],
  kiss: ['LipsKiss'], left: LR('EyeturnLeft'), right: LR('EyeturnRight'),
};

const sums = new Map();
async function get(path) {
  const file = new URL(path.replaceAll('/', '_'), CACHE);
  let buf;
  if (existsSync(file)) buf = readFileSync(file);
  for (let i = 0; !buf; i++) {
    try {
      const r = await fetch(ROOT + path);
      if (!r.ok) throw new Error(`${r.status} ${path}`);
      buf = Buffer.from(await r.arrayBuffer());
      mkdirSync(CACHE, { recursive: true });
      writeFileSync(file, buf);
    } catch (e) { if (i > 3) throw e; await new Promise((r) => setTimeout(r, 800 * (i + 1))); }
  }
  sums.set(path, createHash('sha256').update(buf).digest('hex'));
  return buf.toString('utf8');
}
const names = [...macro, ...detail], paths = [...new Set(names.flatMap((n) => n[1]))], text = {};
for (let i = 0; i < paths.length; i += 12) await Promise.all(paths.slice(i, i + 12).map(async (p) => { text[p] = await get(p); }));
const [obj, skelT, weightT, unitT, unitB] = await Promise.all(['3dobjs/base.obj', 'rigs/default.mhskel', 'rigs/default_weights.mhw', 'poseunits/face-poseunits.json', 'poseunits/face-poseunits.bvh'].map(get));
const digest = createHash('sha256').update([...sums].sort().map((e) => e.join(' ')).join('\n')).digest('hex');
if (digest !== DIGEST) throw new Error(`Human base model changed: ${digest}`);

// ── Base mesh: body, eyes and the skirt helper, plus the vertices that place the joints ──
const P = [], groups = { body: [], 'helper-l-eye': [], 'helper-r-eye': [], 'helper-skirt': [] };
let g = '';
for (const l of obj.split('\n')) {
  const w = l.trim().split(/\s+/);
  if (w[0] === 'v') P.push(+w[1], +w[2], +w[3]);
  else if (w[0] === 'g') g = w[1];
  else if (w[0] === 'f' && groups[g]) groups[g].push(...w.slice(1).map((x) => parseInt(x) - 1));
}
// ── Any opening left in the body (the throat, the backs of the eye sockets) is closed with four-sided faces ──
{
  const q = groups.body, seen = new Set(), next = new Map(); for (let f = 0; f < q.length; f += 4) for (let k = 0; k < 4; k++) seen.add(q[f + k] + ',' + q[f + ((k + 1) & 3)]);
  for (const e of seen) { const [a, b] = e.split(',').map(Number); if (!seen.has(b + ',' + a)) next.set(b, a); }
  while (next.size) { const s0 = next.keys().next().value, ring = [s0]; for (let v = next.get(s0); v !== s0; v = next.get(v)) ring.push(v); for (const v of ring) next.delete(v); console.log('closed an opening of', ring.length); if (ring.length & 1) throw new Error('An opening has an odd rim.'); for (let i = 1; i + 2 < ring.length; i += 2) q.push(ring[0], ring[i], ring[i + 1], ring[i + 2]); }
}
// ── The bag behind the lips: skin around the mouth that no light from outside can reach. The app closes it off ──
const lips = new Set(); for (const [name, files] of names) if (/^lip/.test(name)) for (const f of files) for (const l of text[f].split('\n')) if (l && l[0] !== '#') lips.add(parseInt(l));
const bagged = (() => {
  const q = groups.body, at = [...lips], lo = [0, 1, 2].map((k) => Math.min(...at.map((v) => P[v * 3 + k]))), hi = [0, 1, 2].map((k) => Math.max(...at.map((v) => P[v * 3 + k]))), mid = lo.map((x, k) => (x + hi[k]) / 2);
  const near = [...new Set(q)].filter((v) => Math.hypot(P[v * 3] - mid[0], P[v * 3 + 1] - mid[1], P[v * 3 + 2] - mid[2]) < 2.2), tri = [];
  for (let f = 0; f < q.length; f += 4) if (Math.hypot(...mid.map((m, k) => P[q[f] * 3 + k] - m)) < 5) tri.push([q[f], q[f + 1], q[f + 2]], [q[f], q[f + 2], q[f + 3]]);
  const p = (v) => [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]], sub = (a, b) => a.map((x, k) => x - b[k]), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const T = tri.map((t) => { const a = p(t[0]), e = sub(p(t[1]), a), f = sub(p(t[2]), a); return { t, a, e, f }; }), dirs = []; for (let i = 0; i < 90; i++) { const z = 1 - (i + 0.5) / 45, a = i * 2.39996, r = Math.sqrt(1 - z * z); dirs.push([Math.cos(a) * r, Math.sin(a) * r, z]); }
  const hidden = new Set(near.filter((v) => !dirs.some((d) => !T.some(({ t, a, e, f }) => { if (t.includes(v)) return false; const h = cross(d, f), k = dot(e, h); if (Math.abs(k) < 1e-9) return false; const s = sub(p(v), a), u = dot(s, h) / k; if (u < 0 || u > 1) return false; const c = cross(s, e), w = dot(d, c) / k; return w >= 0 && u + w <= 1 && dot(f, c) / k > 1e-4; }))));
  const ring = new Map(); for (let f = 0; f < q.length; f += 4) for (let k = 0; k < 4; k++) for (const [a, b] of [[q[f + k], q[f + ((k + 1) & 3)]], [q[f + ((k + 1) & 3)], q[f + k]]]) if (hidden.has(a) && hidden.has(b)) { if (!ring.has(a)) ring.set(a, []); ring.get(a).push(b); }
  let best = []; const seen = new Set(); for (const v of hidden) if (!seen.has(v)) { const part = [v]; seen.add(v); for (const a of part) for (const b of ring.get(a) ?? []) if (!seen.has(b)) { seen.add(b); part.push(b); } if (part.length > best.length) best = part; }
  // The bag only meets the outer skin at the lips, so everything joined to it behind them belongs to it too.
  const inside = new Set(best), link = new Map(); for (let f = 0; f < q.length; f += 4) for (let k = 0; k < 4; k++) { const v = q[f + k]; if (!link.has(v)) link.set(v, []); link.get(v).push(q[f + ((k + 1) & 3)], q[f + ((k + 3) & 3)]); }
  for (const v of inside) for (const u of link.get(v)) if (P[u * 3 + 2] < lo[2] - 0.05) inside.add(u); best = [...inside];
  if (best.length > 900) throw new Error('The inside of the mouth leaks out.');
  if (best.length < 40) throw new Error('The inside of the mouth was not found.');
  const ext = [0, 1, 2].map((k) => [Math.min(...best.map((v) => P[v * 3 + k])), Math.max(...best.map((v) => P[v * 3 + k]))].map((x) => x.toFixed(2)).join('…')); console.log(`mouth: ${best.length} of ${hidden.size} hidden points, ${ext.join(' | ')}; lips ${lo.map((x) => x.toFixed(2))} | ${hi.map((x) => x.toFixed(2))}`);
  return best;
})();
const skel = JSON.parse(skelT), weights = JSON.parse(weightT).weights;
const bones = [], id = {};
const add = (n) => { if (n in id) return; const b = skel.bones[n]; if (b.parent) add(b.parent); id[n] = bones.length; bones.push({ n, p: b.parent ? id[b.parent] : -1, h: skel.joints[b.head], t: skel.joints[b.tail] }); };
Object.keys(skel.bones).forEach(add);
const isFace = (n) => { for (let b = n; b; b = skel.bones[b].parent) if (b === 'head') return n !== 'head'; return false; };
const keep = new Set(Object.values(groups).flat());
for (const b of bones) if (!isFace(b.n)) for (const v of [...b.h, ...b.t]) keep.add(v);
const list = [...keep].sort((a, b) => a - b), map = new Map(list.map((v, i) => [v, i])), N = list.length;

// ── Skin weights on every bone, then the face poses baked into shapes ──
const W = Array.from({ length: P.length / 3 }, () => []);
for (const [b, a] of Object.entries(weights)) for (const [v, w] of a) if (w > 0) W[v].push([id[b], w]);
const mean = (js) => [0, 1, 2].map((k) => js.reduce((s, v) => s + P[v * 3 + k], 0) / js.length);
const mul = (a, b) => [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]));
const app = (m, v) => [0, 1, 2].map((r) => m[r * 3] * v[0] + m[r * 3 + 1] * v[1] + m[r * 3 + 2] * v[2]);
const rot = (ax, deg) => { const c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180); return ax === 'X' ? [1, 0, 0, 0, c, -s, 0, s, c] : ax === 'Y' ? [c, 0, s, 0, 1, 0, -s, 0, c] : [c, -s, 0, s, c, 0, 0, 0, 1]; };
const chan = []; let joint = '';
const [head, motion] = unitB.split('MOTION');
for (const l of head.split('\n')) {
  const w = l.trim().split(/\s+/);
  if (w[0] === 'ROOT' || w[0] === 'JOINT') joint = w[1];
  if (w[0] === 'CHANNELS') for (const c of w.slice(2)) chan.push([joint, c]);
}
const frames = motion.trim().split('\n').slice(2).map((l) => l.trim().split(/\s+/).map(Number)), order = JSON.parse(unitT).framemapping;
const toYup = [1, 0, 0, 0, 0, 1, 0, -1, 0], toZup = [1, 0, 0, 0, 0, -1, 0, 1, 0]; // (x,y,z) -> (x,z,-y) and back
function bake(units) {
  const local = bones.map(() => [1, 0, 0, 0, 1, 0, 0, 0, 1]);
  for (const u of units) {
    const f = frames[order.indexOf(u)], m = {};
    chan.forEach(([j, c], i) => { if (c.endsWith('rotation') && f[i]) m[j] = mul(m[j] ?? [1, 0, 0, 0, 1, 0, 0, 0, 1], rot(c[0], f[i])); });
    for (const j in m) if (j in id && isFace(j)) local[id[j]] = mul(local[id[j]], mul(mul(toYup, m[j]), toZup));
  }
  const R = [], O = [];
  bones.forEach((b, i) => {
    const h = mean(b.h);
    if (b.p < 0) { R[i] = local[i]; O[i] = h; return; }
    const ph = mean(bones[b.p].h), d = app(R[b.p], h.map((x, k) => x - ph[k]));
    R[i] = mul(R[b.p], local[i]); O[i] = O[b.p].map((x, k) => x + d[k]);
  });
  const out = new Map();
  for (const v of list) {
    let s = 0; const d = [0, 0, 0], p = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]];
    for (const [b, w] of W[v]) { const q = app(R[b], p.map((x, k) => x - mean(bones[b].h)[k])); s += w; for (let k = 0; k < 3; k++) d[k] += w * (q[k] + O[b][k]); }
    if (s) out.set(v, d.map((x, k) => x / s - p[k]));
  }
  return out;
}

// ── Write: a JSON header, then byte planes (smooth numbers squeeze well that way) ──
const parts = [], header = { n: N, groups: {}, bones: [], shapes: [] };
let size = 0;
const put = (arr) => { const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength), s = arr.BYTES_PER_ELEMENT, o = Buffer.alloc(b.length), n = arr.length; for (let i = 0; i < n; i++) for (let k = 0; k < s; k++) o[k * n + i] = b[i * s + k]; parts.push(o); const at = size; size += o.length; return [at, n]; };
header.pos = put(Int16Array.from(list.flatMap((v) => [0, 1, 2].map((k) => Math.round(P[v * 3 + k] * 2000)))));
for (const k in groups) header.groups[k.replace('helper-', '')] = put(Uint16Array.from(groups[k].map((v) => map.get(v))));
header.groups.mouth = put(Uint16Array.from(bagged.map((v) => map.get(v))));
const small = bones.filter((b) => !isFace(b.n)), sid = Object.fromEntries(small.map((b, i) => [b.n, i]));
header.bones = small.map((b) => [b.n, b.p < 0 ? -1 : sid[bones[b.p].n], b.h.map((v) => map.get(v)), b.t.map((v) => map.get(v))]);
const si = new Uint8Array(N * 4), sw = new Uint8Array(N * 4);
list.forEach((v, i) => {
  const m = new Map();
  for (const [b, w] of W[v]) { const n = isFace(bones[b].n) ? 'head' : bones[b].n; m.set(sid[n], (m.get(sid[n]) ?? 0) + w); }
  const top = [...m].sort((a, b) => b[1] - a[1]).slice(0, 4), s = top.reduce((a, t) => a + t[1], 0) || 1;
  top.forEach(([b, w], k) => { si[i * 4 + k] = b; sw[i * 4 + k] = Math.round(w / s * 255); });
});
header.skin = [put(si), put(sw)];
const shape = (name, d) => {
  const at = [], q = [[], [], []]; let last = 0;
  for (const [v, x] of [...d].filter(([v]) => map.has(v)).sort((a, b) => a[0] - b[0])) {
    const r = x.map((y) => Math.round(y * 1000)); if (!r.some(Boolean)) continue;
    const i = map.get(v); at.push(i - last); last = i; r.forEach((y, k) => q[k].push(y));
  }
  header.shapes.push([name, put(Uint16Array.from(at)), put(Int16Array.from(q.flat()))]);
};
for (const [name, files] of names) {
  const d = new Map();
  for (const f of files) for (const l of text[f].split('\n')) { if (!l || l[0] === '#') continue; const w = l.trim().split(/\s+/).map(Number), o = d.get(w[0]) ?? [0, 0, 0]; d.set(w[0], o.map((x, k) => x + w[k + 1])); }
  shape(name, d);
}
for (const k in faces) shape(k, bake(faces[k]));
const h = Buffer.from(JSON.stringify(header)), len = Buffer.alloc(4);
len.writeUInt32LE(h.length);
mkdirSync(new URL('.', OUT), { recursive: true });
const packed = gzipSync(Buffer.concat([len, h, ...parts]), { level: 9 });
writeFileSync(OUT, packed);
console.log(`human.bin: ${N} vertices, ${header.shapes.length} shapes, ${(packed.length / 1024).toFixed(0)} KB`);
