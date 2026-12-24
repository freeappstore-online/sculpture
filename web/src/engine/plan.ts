// Working drawings for making the piece by hand: a PDF with measured views and full-size layer templates.
import { Camera } from './camera';
import { section, inspect } from './check';
import { zip } from './files';
import { MATERIALS } from './looks';
import { length, weight } from './measure';
import type { Renderer } from './render';
import { box, type Raw } from './voxel';
export interface Plan { name: string; mm: number; paper: 'A4' | 'Letter'; views: boolean; layers: boolean; sheet: number }
const enc = new TextEncoder(), n2 = (x: number) => String(Math.round(x * 100) / 100), PT = 72 / 25.4;
const plain = (s: string) => s.normalize('NFKD').replace(/[^\x20-\x7e]/g, '').replace(/([\\()])/g, '\\$1');
/** A small PDF writer. Everything is placed in millimetres from the lower left corner. */
class Pdf {
  private obj: (Uint8Array | null)[] = [null, null, null, null]; private pages: number[] = []; private s: string[] = []; private pics: [string, number][] = [];
  constructor(public w: number, public h: number) {}
  private add(b: Uint8Array) { this.obj.push(b); return this.obj.length; }
  put(...s: string[]) { this.s.push(...s); }
  line(x0: number, y0: number, x1: number, y1: number) { this.put(`${n2(x0)} ${n2(y0)} m ${n2(x1)} ${n2(y1)} l S`); }
  pen(w: number, grey: number, dash = '') { this.put(`${w} w ${grey} G [${dash}] 0 d`); }
  text(s: string, x: number, y: number, size = 3.2, bold = false, side: 'l' | 'c' | 'r' = 'l', up = false) { const t = plain(s), k = side === 'l' ? 0 : this.wide(t, size) * (side === 'c' ? 0.5 : 1); this.put(`BT /${bold ? 'B' : 'F'} ${size} Tf ${up ? `0 1 -1 0 ${n2(x)} ${n2(y - k)}` : `1 0 0 1 ${n2(x - k)} ${n2(y)}`} Tm 0 g (${t}) Tj ET`); }
  wide(t: string, size: number) { let w = 0; for (const c of t) w += /[ .,:;'il|!()[\]]/.test(c) ? 0.27 : /[mwMW]/.test(c) ? 0.86 : /[A-Z]/.test(c) ? 0.69 : 0.54; return w * size; }
  async image(c: HTMLCanvasElement, x: number, y: number, w: number, h: number) {
    const b = new Uint8Array(await (await new Promise<Blob>((ok, no) => c.toBlob((q) => q ? ok(q) : no(new Error('The drawing could not be made.')), 'image/jpeg', 0.9))).arrayBuffer());
    const id = this.add(join([enc.encode(`<</Type/XObject/Subtype/Image/Width ${c.width}/Height ${c.height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${b.length}>>stream\n`), b, enc.encode('\nendstream')])); this.pics.push([`I${id}`, id]); this.put(`q ${n2(w)} 0 0 ${n2(h)} ${n2(x)} ${n2(y)} cm /I${id} Do Q`);
  }
  async page() {
    const raw = enc.encode(`${PT} 0 0 ${PT} 0 0 cm 1 J 1 j\n${this.s.join('\n')}`), z = typeof CompressionStream === 'undefined' ? null : new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer()), d = z ?? raw;
    const c = this.add(join([enc.encode(`<<${z ? '/Filter/FlateDecode' : ''}/Length ${d.length}>>stream\n`), d, enc.encode('\nendstream')]));
    this.pages.push(this.add(enc.encode(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${n2(this.w * PT)} ${n2(this.h * PT)}]/Contents ${c} 0 R/Resources<</Font<</F 3 0 R/B 4 0 R>>/XObject<<${this.pics.map(([k, i]) => `/${k} ${i} 0 R`).join('')}>>>>>>`))); this.s = []; this.pics = [];
  }
  get count() { return this.pages.length; }
  end() {
    this.obj[0] = enc.encode('<</Type/Catalog/Pages 2 0 R/ViewerPreferences<</PrintScaling/None>>>>'); this.obj[1] = enc.encode(`<</Type/Pages/Count ${this.pages.length}/Kids[${this.pages.map((p) => `${p} 0 R`).join(' ')}]>>`);
    this.obj[2] = enc.encode('<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>'); this.obj[3] = enc.encode('<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold/Encoding/WinAnsiEncoding>>');
    const out: Uint8Array[] = [enc.encode('%PDF-1.5\n')]; let at = out[0].length, x = `xref\n0 ${this.obj.length + 1}\n0000000000 65535 f \n`; this.obj.forEach((b, i) => { x += `${String(at).padStart(10, '0')} 00000 n \n`; const p = join([enc.encode(`${i + 1} 0 obj\n`), b!, enc.encode('\nendobj\n')]); out.push(p); at += p.length; });
    out.push(enc.encode(`${x}trailer<</Size ${this.obj.length + 1}/Root 1 0 R>>\nstartxref\n${at}\n%%EOF`)); return new Blob(out as BlobPart[], { type: 'application/pdf' });
  }
}
const join = (l: Uint8Array[]) => { const o = new Uint8Array(l.reduce((s, b) => s + b.length, 0)); let at = 0; for (const b of l) { o.set(b, at); at += b.length; } return o; };
const RATIOS = [20, 10, 5, 4, 3, 2, 1.5, 1, 2 / 3, 0.5, 0.4, 1 / 3, 0.25, 0.2, 0.15, 0.1, 0.08, 1 / 15, 0.05, 0.04, 1 / 30, 0.02, 0.01, 0.005, 0.002], ratio = (r: number) => r >= 1 ? `${r}:1` : `1:${Math.round(10 / r) / 10}`;
/** Full-size outlines of the piece cut into level sheets, lowest first, in millimetres from the piece's centre line. */
export function layers(raw: Raw, mm: number, sheet: number) {
  const { min, max } = box([raw]), h = (max[1] - min[1]) * mm, n = Math.max(1, Math.round(h / sheet)), cx = (min[0] + max[0]) / 2, cz = (min[2] + max[2]) / 2, out: number[][][] = [];
  for (let i = 0; i < n; i++) out.push(section(raw, min[1] + (max[1] - min[1]) * (i + 0.5) / n).map((l) => { const o: number[] = []; for (let k = 0; k < l.length; k += 2) { const x = (l[k] - cx) * mm, y = -(l[k + 1] - cz) * mm, e = o.length; if (!e || Math.hypot(x - o[e - 2], y - o[e - 1]) > 0.25) o.push(x, y); } return o; }).filter((l) => l.length > 6));
  return out;
}
const trace = (l: number[][], dx: number, dy: number) => l.map((p) => { let s = `${n2(p[0] + dx)} ${n2(p[1] + dy)} m`; for (let k = 2; k < p.length; k += 2) s += ` ${n2(p[k] + dx)} ${n2(p[k + 1] + dy)} l`; return `${s} h`; }).join('\n');
export async function drawings(r: Renderer, raw: Raw, o: Plan): Promise<Blob> {
  const { min, max } = box([raw]), size = max.map((x, k) => (x - min[k]) * o.mm), mid = max.map((x, k) => (x + min[k]) / 2) as [number, number, number], info = inspect(raw, o.mm, 0.1), [W, H] = o.paper === 'A4' ? [210, 297] : [215.9, 279.4], M = 12, d = new Pdf(W, H), px = (mm: number) => Math.max(8, Math.min(1500, Math.round(mm * 8)));
  const LOOKS = { material: 'plaster', light: 'even', turn: 0, follow: true, ao: true, shadow: false, facets: false, ground: false, clip: null, exposure: 1 };
  const foot = (s: string) => { d.text(s, M, 7, 2.6); d.text(String(d.count + 1), W - M, 7, 2.6, false, 'r'); };
  if (o.views) {
    d.text(o.name || 'Sculpture', M, H - 21, 8, true); d.text(`${length(size[1])} high, ${length(size[0])} wide, ${length(size[2])} deep`, M, H - 28, 3.8);
    const cam = new Camera(); cam.w = 1200; cam.ht = 1200; cam.yaw = 0.55; cam.pitch = 0.16; cam.fit(min as [number, number, number], max as [number, number, number], 0.92, 0.92); const s = Math.min(W - M * 2, H - 130); await d.image(r.shot(cam, { ...LOOKS, light: 'gallery', ground: true, shadow: true }, 1200, 1200), (W - s) / 2, H - 34 - s, s, s);
    let y = H - 44 - s; d.text('Weight in different materials', M, y, 4, true); d.text(`${n2(info.volume / 1000)} cubic cm of material`, W - M, y, 3.2, false, 'r'); y -= 6.5; const list = ['clay', 'plaster', 'wax', 'marble', 'limestone', 'granite', 'bronze', 'wood']; list.forEach((k, i) => { const x = M + (i % 4) * (W - M * 2) / 4, q = y - Math.floor(i / 4) * 11; d.text(MATERIALS[k].name, x, q, 3); d.text(weight(info.volume, MATERIALS[k].density), x, q - 4.4, 3.6, true); });
    foot('Clay is weighed wet. It shrinks by roughly a tenth as it dries and is fired.'); await d.page();
    const sides: [string, number, number, number, number][] = [['Front', 0, 0, size[0], size[1]], ['Left side', Math.PI / 2, 0, size[2], size[1]], ['Back', Math.PI, 0, size[0], size[1]], ['Right side', -Math.PI / 2, 0, size[2], size[1]], ['Top, front edge at the bottom', 0, Math.PI / 2, size[0], size[2]]];
    // The largest scale that puts two views on a page; when a much larger one fits a single view, that is used instead.
    const wide = Math.max(size[0], size[2]), tall = Math.max(size[1], size[2]), ways = [[2, 1], [1, 2], [2, 2], [1, 1]].map(([c, r]) => ({ c, r, k: RATIOS.find((q) => wide * q <= (W - M * 2) / c - 24 && tall * q <= (H - 38) / r - 24) ?? 0.001 })).sort((p, q) => q.k * Math.sqrt(q.c * q.r) - p.k * Math.sqrt(p.c * p.r))[0], { c: cols, r: rows, k } = ways, cw = (W - M * 2) / cols, ch = tall * k + 24;
    const grid = [10, 20, 50, 100, 200, 500, 1000, 2000].find((g) => g * k >= 4) ?? 5000; let slot = 0;
    for (const [name, yaw, pitch, vw, vh] of sides) {
      if (!slot) d.text(`Measured views, ${ratio(k)}, grid squares ${length(grid)}`, M, H - 16, 4.2, true);
      const w = vw * k, h = vh * k, x0 = M + (slot % cols) * cw + (cw - w) / 2, y0 = H - 30 - Math.floor(slot / cols) * ch - (pitch ? h : tall * k), c = new Camera(); Object.assign(c, { yaw, pitch, at: mid, flat: true, h: vh / o.mm / 2, w: 1, ht: 1, size: Math.hypot(...size) / o.mm }); const f = Math.min(1, 1500 / Math.max(px(w), px(h))); await d.image(r.shot(c, LOOKS, Math.round(px(w) * f), Math.round(px(h) * f)), x0, y0, w, h);
      d.pen(0.08, 0.55); for (let g = 0; g <= vh + 0.01; g += grid) { d.line(x0 - 2, y0 + g * k, x0 + w + 2, y0 + g * k); d.text(String(g / 10), x0 - 3, y0 + g * k - 0.8, 2.4, false, 'r'); } for (let g = 0; g <= vw / 2; g += grid) for (const q of g ? [-g, g] : [0]) d.line(x0 + w / 2 + q * k, y0 - 2, x0 + w / 2 + q * k, y0 + h + 2);
      d.pen(0.2, 0); d.line(x0, y0 - 5, x0 + w, y0 - 5); d.line(x0, y0 - 6.5, x0, y0 - 3.5); d.line(x0 + w, y0 - 6.5, x0 + w, y0 - 3.5); d.text(length(vw), x0 + w / 2, y0 - 9, 3.2, true, 'c'); d.line(x0 + w + 5, y0, x0 + w + 5, y0 + h); d.line(x0 + w + 3.5, y0, x0 + w + 6.5, y0); d.line(x0 + w + 3.5, y0 + h, x0 + w + 6.5, y0 + h); d.text(length(vh), x0 + w + 8.6, y0 + h / 2, 3.2, true, 'c', true); d.text(name, x0, y0 + h + 4, 3.6, true);
      if (++slot === cols * rows || pitch) { foot('Heights are in centimetres from the ground.'); await d.page(); slot = 0; }
    }
  }
  if (o.layers) {
    const all = layers(raw, o.mm, o.sheet), F = { w: W - M * 2, h: H - 34 }; let x = 0, y = 0, row = 0, open = false;
    const head = () => { d.text(`${all.length} layers of ${n2(size[1] / all.length)} mm, full size`, M, H - 14, 4, true); d.text('Print at 100%. Bold: cut. Dashed: where the next layer goes.', M, H - 19, 2.8); d.pen(0.3, 0); d.line(W - M - 50, H - 15, W - M, H - 15); d.line(W - M - 50, H - 16.5, W - M - 50, H - 13.5); d.line(W - M, H - 16.5, W - M, H - 13.5); d.text('This line is 50 mm', W - M - 25, H - 19, 2.6, false, 'c'); foot(o.name || 'Sculpture'); open = true; }, shut = async () => { if (open) await d.page(); open = false; x = y = row = 0; };
    const draw = (i: number, dx: number, dy: number) => { if (all[i + 1]?.length) { d.pen(0.12, 0.45, '1.2 1'); d.put(trace(all[i + 1], dx, dy), 'S'); } d.pen(0.35, 0); d.put(trace(all[i], dx, dy), 'S'); d.pen(0.15, 0.3); d.line(dx - 3, dy, dx + 3, dy); d.line(dx, dy - 3, dx, dy + 3); };
    for (let i = 0; i < all.length; i++) {
      if (!all[i].length) continue; let a = 0, b = 0, c = 0, e = 0; for (const l of [...all[i], ...(all[i + 1] ?? [])]) for (let k = 0; k < l.length; k += 2) { a = Math.min(a, l[k]); c = Math.max(c, l[k]); b = Math.min(b, l[k + 1]); e = Math.max(e, l[k + 1]); } a -= 1; b -= 5; c += 1; e += 1; const w = c - a, h = e - b;
      if (w <= F.w && h <= F.h) { if (x + w > F.w) { x = 0; y += row + 3; row = 0; } if (open && y + h > F.h) await shut(); if (!open) head(); const X = M + x, Y = H - 23 - y - h; draw(i, X - a, Y - b); d.text(`Layer ${i + 1}`, X + 1, Y + 1, 3, true); x += w + 3; row = Math.max(row, h); continue; }
      await shut(); const nx = Math.ceil(w / F.w), ny = Math.ceil(h / F.h); for (let v = 0; v < ny; v++) for (let u = 0; u < nx; u++) { head(); d.pen(0.1, 0.6); d.put(`${M} ${H - 23 - F.h} ${n2(F.w)} ${n2(F.h)} re S q ${M} ${H - 23 - F.h} ${n2(F.w)} ${n2(F.h)} re W n`); draw(i, M - a - u * F.w, H - 23 - e + v * F.h); d.put('Q'); d.text(`Layer ${i + 1}, sheet ${String.fromCharCode(65 + v)}${u + 1} of ${String.fromCharCode(64 + ny)}${nx}`, M + 2, H - 23 - F.h + 2, 3, true); await shut(); }
    }
    await shut();
  }
  return d.end();
}
/** One full-size SVG for each layer, for a laser cutter or a CNC router. */
export function cutfiles(raw: Raw, o: Plan) {
  const all = layers(raw, o.mm, o.sheet), s = box([raw]), w = (s.max[0] - s.min[0]) * o.mm + 10, h = (s.max[2] - s.min[2]) * o.mm + 10, path = (l: number[][]) => l.map((p) => { let q = ''; for (let k = 0; k < p.length; k += 2) q += `${k ? 'L' : 'M'}${n2(p[k])} ${n2(-p[k + 1])}`; return `${q}Z`; }).join('');
  return zip(all.map((l, i): [string, Blob] => [`layer-${String(i + 1).padStart(3, '0')}.svg`, new Blob([`<svg xmlns="http://www.w3.org/2000/svg" width="${n2(w)}mm" height="${n2(h)}mm" viewBox="${n2(-w / 2)} ${n2(-h / 2)} ${n2(w)} ${n2(h)}"><g fill="none" stroke-width="0.1">${all[i + 1]?.length ? `<path stroke="#00f" d="${path(all[i + 1])}"/>` : ''}<path stroke="#f00" d="${path(l)}"/><text x="0" y="0" font-size="5" text-anchor="middle" stroke="#00f">${i + 1}</text></g></svg>`])]), 'application/zip');
}
