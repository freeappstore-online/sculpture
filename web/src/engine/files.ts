// Reading and writing 3D files. Print files are in millimetres with the piece standing on the bed.
import type { Raw } from './voxel';
import { openEdges } from './check';
const enc = new TextEncoder();
/** Turns the piece from y-up to the printer's z-up, in millimetres, centred on the bed. */
export function standing({ pos, idx }: Raw, mm: number): Raw {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < pos.length; i++) { const k = i % 3; lo[k] = Math.min(lo[k], pos[i]); hi[k] = Math.max(hi[k], pos[i]); }
  const cx = (lo[0] + hi[0]) / 2, cz = (lo[2] + hi[2]) / 2, o = new Float32Array(pos.length); for (let i = 0; i < pos.length; i += 3) { o[i] = (pos[i] - cx) * mm; o[i + 1] = -(pos[i + 2] - cz) * mm; o[i + 2] = (pos[i + 1] - lo[1]) * mm; } return { pos: o, idx };
}
export function stl(raw: Raw, mm: number): Blob {
  const { pos, idx } = standing(raw, mm), n = idx.length / 3, b = new ArrayBuffer(84 + n * 50), d = new DataView(b); new Uint8Array(b).set(enc.encode('Sculpture, millimetres')); d.setUint32(80, n, true);
  for (let t = 0, o = 84; t < n; t++, o += 50) { const p = [0, 1, 2].map((k) => idx[t * 3 + k] * 3), u = [0, 1, 2].map((k) => pos[p[1] + k] - pos[p[0] + k]), v = [0, 1, 2].map((k) => pos[p[2] + k] - pos[p[0] + k]), c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...c) || 1; for (let k = 0; k < 3; k++) { d.setFloat32(o + k * 4, c[k] / l, true); for (let j = 0; j < 3; j++) d.setFloat32(o + 12 + j * 12 + k * 4, pos[p[j] + k], true); } }
  return new Blob([b], { type: 'model/stl' });
}
const pieces = (n: number, line: (i: number) => string) => { const out: string[] = []; for (let i = 0; i < n; i += 20000) { let s = ''; for (let k = i, e = Math.min(n, i + 20000); k < e; k++) s += line(k); out.push(s); } return out; };
const r4 = (x: number) => String(Math.round(x * 1e4) / 1e4);
export function obj(raw: Raw, mm: number): Blob { const { pos: p, idx: q } = standing(raw, mm); return new Blob(['# Sculpture, millimetres, z up\no sculpture\n', ...pieces(p.length / 3, (i) => `v ${r4(p[i * 3])} ${r4(p[i * 3 + 1])} ${r4(p[i * 3 + 2])}\n`), ...pieces(q.length / 3, (i) => `f ${q[i * 3] + 1} ${q[i * 3 + 1] + 1} ${q[i * 3 + 2] + 1}\n`)], { type: 'model/obj' }); }
export async function threemf(raw: Raw, mm: number, name: string): Promise<Blob> {
  const { pos: p, idx: q } = standing(raw, mm), safe = name.replace(/[<>&"]/g, ' ');
  const model = new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><metadata name="Title">${safe}</metadata><metadata name="Application">Sculpture</metadata><resources><object id="1" type="model" name="${safe}"><mesh><vertices>`, ...pieces(p.length / 3, (i) => `<vertex x="${r4(p[i * 3])}" y="${r4(p[i * 3 + 1])}" z="${r4(p[i * 3 + 2])}"/>`), '</vertices><triangles>', ...pieces(q.length / 3, (i) => `<triangle v1="${q[i * 3]}" v2="${q[i * 3 + 1]}" v3="${q[i * 3 + 2]}"/>`), '</triangles></mesh></object></resources><build><item objectid="1"/></build></model>']);
  return zip([['[Content_Types].xml', new Blob(['<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'])], ['_rels/.rels', new Blob(['<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'])], ['3D/3dmodel.model', model]], 'model/3mf');
}
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
export async function zip(list: [string, Blob][], type: string): Promise<Blob> {
  const parts: BlobPart[] = [], dir: BlobPart[] = []; let at = 0, len = 0;
  for (const [name, blob] of list) {
    const raw = new Uint8Array(await blob.arrayBuffer()), small = typeof CompressionStream === 'undefined' ? null : await squeeze(blob, 'deflate-raw'), body = small ?? raw, n = enc.encode(name); let c = 0xffffffff; for (let i = 0; i < raw.length; i++) c = CRC[(c ^ raw[i]) & 255] ^ (c >>> 8); c = (c ^ 0xffffffff) >>> 0;
    const head = (sig: number, extra: number) => { const b = new Uint8Array(extra ? 46 : 30), d = new DataView(b.buffer); d.setUint32(0, sig, true); let o = 4; if (extra) { d.setUint16(4, 20, true); o = 6; } d.setUint16(o, 20, true); d.setUint16(o + 4, small ? 8 : 0, true); d.setUint16(o + 8, 0x21, true); d.setUint32(o + 10, c, true); d.setUint32(o + 14, body.length, true); d.setUint32(o + 18, raw.length, true); d.setUint16(o + 22, n.length, true); if (extra) d.setUint32(42, at, true); return b; };
    dir.push(head(0x02014b50, 1), n); len += 46 + n.length; const h = head(0x04034b50, 0); parts.push(h, n, body as BlobPart); at += h.length + n.length + body.length;
  }
  const e = new Uint8Array(22), d = new DataView(e.buffer); d.setUint32(0, 0x06054b50, true); d.setUint16(8, list.length, true); d.setUint16(10, list.length, true); d.setUint32(12, len, true); d.setUint32(16, at, true); return new Blob([...parts, ...dir, e], { type });
}
export const squeeze = async (b: Blob, how: 'gzip' | 'deflate-raw') => new Uint8Array(await new Response(b.stream().pipeThrough(new CompressionStream(how))).arrayBuffer());
export const expand = async (b: Blob) => new Uint8Array(await new Response(b.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
export function glb(raw: Raw, mm: number, nrm: Float32Array, color: number[], rough: number, metal: number): Blob {
  const k = mm / 1000, nv = raw.pos.length / 3, pos = raw.pos.map((x) => x * k), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; pos.forEach((x, i) => { lo[i % 3] = Math.min(lo[i % 3], x); hi[i % 3] = Math.max(hi[i % 3], x); });
  const a = nv * 12, json = JSON.stringify({ asset: { version: '2.0', generator: 'Sculpture' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: 'Sculpture' }], meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0 }] }], materials: [{ pbrMetallicRoughness: { baseColorFactor: [...color, 1], roughnessFactor: rough, metallicFactor: metal } }], accessors: [{ bufferView: 0, componentType: 5126, count: nv, type: 'VEC3', min: lo, max: hi }, { bufferView: 1, componentType: 5126, count: nv, type: 'VEC3' }, { bufferView: 2, componentType: 5125, count: raw.idx.length, type: 'SCALAR' }], bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: a, target: 34962 }, { buffer: 0, byteOffset: a, byteLength: a, target: 34962 }, { buffer: 0, byteOffset: a * 2, byteLength: raw.idx.length * 4, target: 34963 }], buffers: [{ byteLength: a * 2 + raw.idx.length * 4 }] });
  const j = enc.encode(json.padEnd(Math.ceil(json.length / 4) * 4)), bin = a * 2 + raw.idx.length * 4; return new Blob([Uint32Array.from([0x46546c67, 2, 28 + j.length + bin, j.length, 0x4e4f534a]), j, Uint32Array.from([bin, 0x004e4942]), pos as BlobPart, nrm.subarray(0, nv * 3) as BlobPart, raw.idx as BlobPart], { type: 'model/gltf-binary' });
}

/** Reads an STL or OBJ file and joins corners that share a place. `whole` says whether it is already closed. */
export async function read(file: File): Promise<{ raw: Raw; whole: boolean }> {
  const buf = await file.arrayBuffer(), d = new DataView(buf), out: number[] = []; let idx: number[] | null = null;
  if (/\.obj$/i.test(file.name)) { idx = []; for (const line of new TextDecoder().decode(buf).split('\n')) { const w = line.trim().split(/\s+/); if (w[0] === 'v') out.push(+w[1], +w[2], +w[3]); else if (w[0] === 'f') { const f = w.slice(1).map((x) => { const i = parseInt(x, 10); return i < 0 ? out.length / 3 + i : i - 1; }); for (let k = 2; k < f.length; k++) idx.push(f[0], f[k - 1], f[k]); } } }
  else if (buf.byteLength > 84 && 84 + d.getUint32(80, true) * 50 === buf.byteLength) { const n = d.getUint32(80, true); for (let t = 0, o = 96; t < n; t++, o += 50) for (let k = 0; k < 9; k++) out.push(d.getFloat32(o + k * 4, true)); }
  else for (const m of new TextDecoder().decode(buf).matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)) out.push(+m[1], +m[2], +m[3]);
  if (out.length < 36 || out.some((x) => !Number.isFinite(x))) throw new Error('That file has no 3D model this app can read. Try an STL or OBJ file.');
  let lo = Infinity, hi = -Infinity; for (const x of out) { if (x < lo) lo = x; if (x > hi) hi = x; } const g = 1e6 / (hi - lo || 1), seen = new Map<string, number>(), pos: number[] = [], ren = new Uint32Array(out.length / 3), up = !idx || new TextDecoder().decode(buf.slice(0, 64)).includes('z up');
  for (let v = 0; v < ren.length; v++) { const [x, y, z] = [out[v * 3], out[v * 3 + 1], out[v * 3 + 2]], k = `${Math.round(x * g)},${Math.round(y * g)},${Math.round(z * g)}`; let i = seen.get(k); if (i === undefined) { seen.set(k, i = pos.length / 3); if (up) pos.push(x, z, -y); else pos.push(x, y, z); } ren[v] = i; }
  const tri: number[] = [], src = idx ?? Array.from(ren.keys()); for (let i = 0; i < src.length; i += 3) { const a = ren[src[i]], b = ren[src[i + 1]], c = ren[src[i + 2]]; if (a !== b && b !== c && a !== c && c !== undefined) tri.push(a, b, c); }
  const raw = { pos: Float32Array.from(pos), idx: Uint32Array.from(tri) }; return { raw, whole: openEdges(raw.idx, pos.length / 3) === 0 };
}
/** Hands a finished file to the person: the share sheet on phones that allow it, otherwise a download. */
export async function save(blob: Blob, name: string, share = false) {
  const f = new File([blob], name, { type: blob.type }); if (share && navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; } }
  const a = document.createElement('a'), u = URL.createObjectURL(blob); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000);
}
