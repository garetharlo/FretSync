// Web Worker wrapper for lineUp (optional; the caller may write its own).
// Use from the app:  new Worker(new URL("../lineup/lineup.worker.ts", import.meta.url), { type: "module" })
//   post   {id, input: LineUpInput}          (transfer input.audio.buffer to avoid a copy)
//   get    {id, progress}  ...  then  {id, result}  or  {id, error}
import { lineUp, type LineUpInput } from "./index";

interface WorkerScope { postMessage(m: unknown): void; onmessage: ((e: { data: { id: unknown; input: LineUpInput } }) => void) | null }
const ctx = self as unknown as WorkerScope;

ctx.onmessage = (e) => {
  const { id, input } = e.data;
  let last = -1;
  try {
    const result = lineUp(input, (f) => { if (f - last >= 0.01 || f === 1) { last = f; ctx.postMessage({ id, progress: f }); } });
    ctx.postMessage({ id, result });
  } catch (err) {
    ctx.postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
