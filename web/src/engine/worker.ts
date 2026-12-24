import { type Job, run } from './jobs';
self.onmessage = async (e: MessageEvent<Job>) => {
  try { const r = await run(e.data), t: Transferable[] = []; if (r.raw) t.push(r.raw.pos.buffer, r.raw.idx.buffer); if (r.report) t.push(r.report.heat.buffer); (self as unknown as Worker).postMessage(r, t); }
  catch (x) { self.postMessage({ error: x instanceof RangeError ? 'This device ran out of memory for that. Try a lower detail.' : (x as Error).message }); }
};
