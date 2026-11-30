// Port of tab_to_notes.py merge_ties(): tied notes extend the previous note (same string and pitch, ending where the
// tie starts); dead notes are dropped; a tie with nothing to tie to stays as an ordinary note.
import { roundTo } from "./numpyish";

export interface RawTabNote { start: number; duration: number; midi: number; string: number; fret: number; technique?: string[]; bend?: number }

export function mergeTies<T extends RawTabNote>(notes: T[]): { notes: T[]; ties: number; orphans: number } {
  const sorted = notes.map((n, i) => ({ n, i })).sort((a, b) => a.n.start - b.n.start || a.n.string - b.n.string || a.i - b.i).map((x) => x.n);
  const out: T[] = [];
  const last = new Map<string, T>();
  let ties = 0, orphans = 0;
  for (let n of sorted) {
    const tech = n.technique ?? [];
    if (tech.includes("dead")) continue;
    const key = `${n.string}|${n.midi}`;
    if (tech.includes("tie")) {
      const p = last.get(key);
      if (p !== undefined && n.start <= p.start + p.duration + 0.06) {
        p.duration = roundTo(n.start + n.duration - p.start, 3);
        ties++;
        continue;
      }
      orphans++;
      n = { ...n, technique: tech.filter((t) => t !== "tie") };
    }
    const c = { ...n, ...(n.technique ? { technique: [...n.technique] } : {}) } as T;
    out.push(c); last.set(key, c);
  }
  return { notes: out, ties, orphans };
}
