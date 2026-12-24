import { useEffect, useRef } from 'react';
import { studio, useStudio } from '../lib/studio';
import { Button, IconButton } from '../ui';
/** The 3D view with the tool ring, the cutting outline and messages over it. */
export function Canvas({ children, quiet }: { children?: React.ReactNode; quiet?: boolean }) {
  const box = useRef<HTMLDivElement>(null), can = useRef<HTMLCanvasElement>(null), ring = useRef<SVGSVGElement>(null), v = useStudio();
  useEffect(() => {
    const off = studio.attach(can.current!, box.current!), s = ring.current!, [a, b] = [...s.querySelectorAll('ellipse')];
    studio.ring = (r) => { s.style.display = r ? '' : 'none'; if (!r) return; const tilt = Math.max(0.16, Math.abs(r.n[2])), turn = Math.atan2(-r.n[1], r.n[0]) * 180 / Math.PI; for (const e of [a, b]) { e.setAttribute('rx', String(r.on ? r.r * tilt : r.r)); e.setAttribute('ry', String(r.r)); e.setAttribute('transform', `translate(${r.x} ${r.y}) rotate(${r.on && tilt < 0.999 ? turn : 0})`); } s.style.opacity = r.on ? '1' : '0.5'; };
    void studio.begin(); return () => { off(); studio.ring = () => {}; };
  }, []);
  const c = v.cut, area = c ? studio.area(c) : [];
  return <div ref={box} role="application" aria-label="Sculpting view" className={`relative min-h-0 min-w-0 flex-1 touch-none select-none overflow-hidden bg-stage ${v.placing || v.cut ? 'cursor-crosshair' : 'cursor-none'}`}>
    <canvas ref={can} className="absolute inset-0 block h-full w-full" />
    {v.photo ? <img src={v.photo} alt="" className="pointer-events-none absolute inset-0 h-full w-full object-contain" style={{ opacity: v.photoAlpha }} /> : null}
    <svg ref={ring} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" style={{ display: 'none' }}><ellipse fill="none" className="stroke-scrim" strokeWidth="3" /><ellipse fill="none" className="stroke-white" strokeWidth="1.3" /></svg>
    {c && c.pts.length > 1 ? <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full"><path d={`${c.kind === 'lasso' && c.swap ? 'M-9 -9H9999V9999H-9z' : ''}M${area.map((p) => p.map((q) => q.toFixed(1)).join(' ')).join('L')}Z`} fillRule="evenodd" className="fill-danger opacity-35" /><path d={`M${c.pts.map((p) => p.join(' ')).join('L')}${c.kind === 'lasso' ? 'Z' : ''}`} fill="none" className="stroke-white" strokeWidth="2" strokeDasharray="6 4" /></svg> : null}
    {children}
    {v.tip && !v.viewing && !quiet ? <p data-panel className="absolute left-1/2 top-3 m-0 flex w-max max-w-[calc(100%-7.5rem)] -translate-x-1/2 items-center rounded-2xl bg-popover py-1 pl-4 text-base leading-snug shadow-lg">{v.tip}<IconButton icon="close" label="Close the hint" onClick={() => studio.set({ tip: '' })} /></p> : null}
    {v.busy ? <div data-panel role="status" className="absolute inset-0 flex cursor-default items-center justify-center bg-scrim"><div className="flex flex-col items-center gap-3 rounded-2xl bg-popover px-7 py-5 text-center shadow-lg"><span className="h-8 w-8 animate-spin rounded-full border-3 border-line border-t-accent motion-reduce:animate-none" /><span className="text-base font-semibold">{v.busy}</span>{v.ready ? <Button onClick={() => studio.cancel()}>Stop</Button> : null}</div></div> : null}
    {v.trouble ? <div data-panel role="alert" className="absolute inset-0 flex cursor-default items-center justify-center bg-paper p-6 text-center text-base">{v.trouble === 'webgl' ? 'This browser can’t show 3D here. Try a recent version of Chrome, Edge, Firefox or Safari, with graphics acceleration turned on.' : 'The 3D view was paused by this device. It comes back by itself in a moment, and your work is safe.'}</div> : null}
  </div>;
}
