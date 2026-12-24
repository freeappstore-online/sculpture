import { useEffect, useLayoutEffect, useState } from 'react';
import type { Tool } from '../engine/brush';
import { studio, useStudio } from '../lib/studio';
import { ORDER, TOOLS } from '../lib/words';
import { Icon, IconButton, Tabs, Upright, useMedia } from '../ui';
import { Canvas } from './Canvas';
import { MakePanel } from './Make';
import { ActionPanel, FigurePanel, LookPanel, Sheet, ToolPanel } from './Panels';
type Side = 'tool' | 'figure' | 'look';
const pick = (tool: Tool) => { studio.cutting(null); studio.set({ tool, invert: false }); studio.keepTools(); };
const SIZE = (v: number) => 6 + 214 * v ** 1.6, UN = (s: number) => ((s - 6) / 214) ** (1 / 1.6);
export function Workspace({ making }: { making: boolean }) {
  const v = useStudio(), wide = useMedia('(min-width: 1024px)'), short = useMedia('(max-height: 520px) and (min-width: 560px)'), [side, setSide] = useState<Side>('tool'), [sheet, setSheet] = useState<Side | null>(null), b = studio.brush, act = !!v.placing || !!v.cut;
  useEffect(() => { studio.set({ viewing: making }); if (making) { studio.cutting(null); setSheet(null); } studio.ring(null); }, [making]);
  const over = act ? v.cut ? 'cut' : 'add' : sheet; useLayoutEffect(() => studio.shade(wide || making ? null : document.querySelector('[data-cover]')), [over, wide, making, short]);
  useEffect(() => { studio.keepTools(); }, [v.tool, v.steady, v.detail, v.fingers, v.pressure, v.grain, v.tuning]);
  useEffect(() => { if (!v.figure && side === 'figure') setSide('tool'); if (!v.figure && sheet === 'figure') setSheet(null); }, [v.figure, side, sheet]);
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement; if (t.closest('input:not([type=range]), textarea, select, [role=dialog]') || e.altKey) return; const k = e.key.toLowerCase();
      if (e.metaKey || e.ctrlKey) { if (k === 'z') { e.preventDefault(); if (e.shiftKey) studio.redo(); else studio.undo(); } else if (k === 'y') { e.preventDefault(); studio.redo(); } return; }
      if (k === 'escape') { studio.cutting(null); setSheet(null); return; } if (k === 'home' || k === '0') { studio.frameAll(); return; } if (making) return;
      if (k === '[' || k === ']') studio.tune({ size: Math.min(220, Math.max(6, studio.brush.size * (k === ']' ? 1.12 : 1 / 1.12))) }); else if (k === 'enter' && studio.v.placing) void studio.setInPlace(); else if (k === 'enter' && studio.v.cut) void studio.cutNow(); else if (k === 'y') studio.set({ mirror: !studio.v.mirror }); else { const x = ORDER.find((n) => TOOLS[n].key === k); if (x) pick(x); }
    }; addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  }, [making]);
  const add = () => { setSheet(null); if (v.placing) studio.place(null); else studio.place('ball'); }, cut = () => { setSheet(null); studio.cutting(v.cut ? null : 'line'); };
  const titles: Record<Side, string> = { tool: TOOLS[v.tool].name, figure: 'Figure', look: 'Look' }, body = (s: Side) => s === 'tool' ? <ToolPanel /> : s === 'figure' ? <FigurePanel /> : <LookPanel />;
  const button = (key: string, icon: Parameters<typeof Icon>[0]['name'], name: string, on: boolean, press: () => void, hint: string) => <button key={key} type="button" aria-pressed={on} title={hint} onClick={press} className={`flex shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg border-0 text-xs leading-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent ${wide ? 'min-h-0 flex-1' : 'h-[3.4rem] w-[4rem]'} ${on ? 'bg-accent text-paper' : 'bg-transparent text-ink hover:bg-accent-soft'}`}><Icon name={icon} />{name}</button>;
  const tools = <>{ORDER.map((t) => button(t, t, TOOLS[t].name, !act && v.tool === t, () => { if (!wide && !act && v.tool === t) setSheet(sheet === 'tool' ? null : 'tool'); else pick(t); }, `${TOOLS[t].tip} Key ${TOOLS[t].key.toUpperCase()}`))}{button('add', 'add', 'Add form', !!v.placing, add, 'Add a ball, block, ring or other form')}{button('cut', 'cut', 'Cut', !!v.cut, cut, 'Cut a piece off')}</>;
  if (wide) return <div className="absolute inset-0 flex">
    {making ? null : <div role="toolbar" aria-label="Tools" className="grid w-[9.5rem] shrink-0 auto-rows-fr grid-cols-2 gap-1 overflow-y-auto border-r border-line bg-panel p-1.5">{tools}</div>}
    <Canvas>{making ? null : <Edge />}</Canvas>
    <aside aria-label={making ? 'Make' : 'Options'} className="flex w-[21rem] shrink-0 flex-col gap-3 border-l border-line bg-panel px-4 pb-4 pt-1">{making ? <MakePanel /> : act ? <div className="overflow-y-auto pt-3"><ActionPanel tight={false} /></div> : <><Tabs label="Options" value={side} options={[['tool', titles.tool], ...(v.figure ? [['figure', 'Figure']] as [Side, string][] : []), ['look', 'Look']]} onPick={setSide} /><div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">{body(side)}</div></>}</aside>
  </div>;
  if (making) return <div className={`absolute inset-0 flex ${short ? 'flex-row' : 'flex-col'}`}><Canvas /><div className={`flex min-h-0 flex-col bg-panel px-4 pb-3 ${short ? 'w-[min(24rem,58%)] border-l border-line' : 'h-[54%] border-t border-line sm:h-[46%]'}`}><MakePanel /></div></div>;
  return <div className="absolute inset-0 flex flex-col">
    <Canvas quiet={!!over}>
      {act || sheet ? null : <div data-panel className="absolute bottom-3 left-1 top-3 flex max-h-96 flex-col gap-3"><Upright label="Size" value={UN(b.size)} show={`${Math.round(b.size)}`} onChange={(x) => studio.tune({ size: SIZE(x) })} /><Upright label="Strength" value={b.strength} show={`${Math.round(b.strength * 100)}%`} onChange={(strength) => studio.tune({ strength })} /></div>}
      {act || sheet ? null : <div data-panel className="absolute bottom-3 right-1.5 top-3 flex flex-col flex-wrap-reverse content-start gap-1.5"><IconButton float icon="tune" label={`${titles.tool} options`} onClick={() => setSheet('tool')} /><IconButton float icon="look" label="Material, light and view" onClick={() => setSheet('look')} />{v.figure ? <IconButton float icon="figure" label="Figure" onClick={() => setSheet('figure')} /> : null}<IconButton float icon="mirror" label="Mirror left and right" on={v.mirror} onClick={() => studio.set({ mirror: !v.mirror })} /><IconButton float icon="invert" label="Reverse the tool" on={v.invert} onClick={() => studio.set({ invert: !v.invert })} /><IconButton float icon="view" label="Show the whole piece" onClick={() => studio.frameAll()} /></div>}
      {act ? <div data-panel data-cover className="absolute inset-x-0 bottom-0 z-10 max-h-[70%] overflow-y-auto rounded-t-2xl bg-popover p-3 shadow-lg landscape:left-auto landscape:right-0 landscape:max-h-full landscape:w-[min(24rem,56%)]"><ActionPanel tight /></div> : null}
    </Canvas>
    {short ? null : <div role="toolbar" aria-label="Tools" className="flex shrink-0 gap-1 overflow-x-auto overscroll-contain border-t border-line bg-panel px-1.5 py-1 [scrollbar-width:none]">{tools}</div>}
    {short && !sheet && !act ? <div role="toolbar" aria-label="Tools" className="absolute inset-x-28 bottom-1 z-10 flex gap-1 overflow-x-auto rounded-xl bg-popover p-1 shadow-sm [scrollbar-width:none]">{tools}</div> : null}
    {sheet && !act ? <Sheet title={titles[sheet]} onClose={() => setSheet(null)}>{body(sheet)}</Sheet> : null}
  </div>;
}
/** Quick switches at the edge of the canvas on a large screen. */
function Edge() { const v = useStudio(); return <div data-panel className="absolute right-3 top-3 flex flex-col gap-1.5"><IconButton float icon="mirror" label="Mirror left and right (Y)" on={v.mirror} onClick={() => studio.set({ mirror: !v.mirror })} /><IconButton float icon="view" label="Show the whole piece (0)" onClick={() => studio.frameAll()} /></div>; }
