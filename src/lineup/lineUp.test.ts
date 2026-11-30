// merge_ties port and the whole line-up on a made-up recording (synthetic tones, no real audio).
import { describe, expect, it } from "vitest";
import { lineUp, mergeTies, type TabNote } from "./index";

/** made-up melody: 70 notes on a scale, uneven spacing */
function tabNotes(): TabNote[] {
  const notes: TabNote[] = [], SC = [0, 2, 4, 5, 7, 9, 11];
  let s = 7, t = 0;
  for (let k = 0; k < 70; k++) {
    s = (s * 1103515245 + 12345) % 2147483648;
    const deg = s % 15, midi = 52 + SC[deg % 7] + 12 * Math.floor(deg / 7);
    notes.push({ start: Math.round(t * 1000) / 1000, duration: 0.3, midi, string: 2, fret: midi - 59 });
    t += 0.3 + ((s >> 8) % 5) * 0.08;
  }
  return notes;
}
const TAB = tabNotes();
const TAB_TOTAL = TAB[TAB.length - 1].start + 0.5;

/** plucked tones (3 partials) at audio time offset + ratio x tab time */
function render(sr: number, offset: number, ratio: number): Float32Array {
  const n = Math.trunc((offset + ratio * TAB_TOTAL + 1.0) * sr), y = new Float32Array(n);
  for (const nt of TAB) {
    const t0 = offset + ratio * nt.start, f = 440.0 * Math.pow(2, (nt.midi - 69) / 12);
    const i0 = Math.ceil(t0 * sr), i1 = Math.min(n, Math.floor((t0 + 0.5) * sr));
    for (let i = i0; i < i1; i++) {
      const u = i / sr - t0, env = Math.exp(-u / 0.15) * Math.min(1.0, u / 0.005);
      y[i] += 0.25 * env * (Math.sin(2 * Math.PI * f * u) + 0.5 * Math.sin(4 * Math.PI * f * u) + 0.25 * Math.sin(6 * Math.PI * f * u));
    }
  }
  return y;
}
const errors = (notes: TabNote[], offset: number, ratio: number) => notes.map((n, k) => Math.abs(n.start - (offset + ratio * TAB[k].start))).sort((a, b) => a - b);

describe("mergeTies (tab_to_notes.py merge_ties)", () => {
  it("extends tied notes, drops dead notes, keeps orphan ties as ordinary notes", () => {
    const raw: TabNote[] = [
      { start: 1.0, duration: 0.5, midi: 60, string: 2, fret: 1 },
      { start: 1.5, duration: 0.5, midi: 60, string: 2, fret: 1, technique: ["tie"] },
      { start: 2.05, duration: 0.25, midi: 60, string: 2, fret: 1, technique: ["tie", "vibrato"] },
      { start: 2.0, duration: 0.2, midi: 50, string: 4, fret: 0, technique: ["dead"] },
      { start: 5.0, duration: 0.5, midi: 62, string: 2, fret: 3, technique: ["tie", "bend"], bend: 1 },
      { start: 0.5, duration: 0.5, midi: 55, string: 3, fret: 0 },
    ];
    const { notes, ties, orphans } = mergeTies(raw);
    expect(ties).toBe(2); expect(orphans).toBe(1);
    expect(notes.map((n) => [n.start, n.duration, n.midi, n.technique ?? []])).toEqual([
      [0.5, 0.5, 55, []], [1.0, 1.3, 60, []], [5.0, 0.5, 62, ["bend"]],
    ]);
    expect(raw[0].duration).toBe(0.5);           // input left alone
    expect(mergeTies(notes).notes).toEqual(notes); // idempotent: merged notes pass through
  });
  it("does not tie across a gap", () => {
    const { notes, orphans } = mergeTies([
      { start: 1.0, duration: 0.5, midi: 60, string: 2, fret: 1 },
      { start: 1.7, duration: 0.5, midi: 60, string: 2, fret: 1, technique: ["tie"] },
    ]);
    expect(notes.length).toBe(2); expect(orphans).toBe(1);
  });
});

describe("lineUp on a made-up recording", () => {
  it("finds a 2.3 s offset at 44.1 kHz and moves the notes onto the recording's clock", () => {
    const prog: number[] = [];
    const r = lineUp({ tabNotes: TAB, tabTotalSeconds: TAB_TOTAL, audio: render(44100, 2.3, 1.0), sampleRate: 44100 }, (f) => prog.push(f));
    expect(r.notes.length).toBe(TAB.length);
    const e = errors(r.notes, 2.3, 1.0);
    expect(e[e.length >> 1]).toBeLessThan(0.05);
    expect(e[e.length - 1]).toBeLessThan(0.1);
    for (let i = 1; i < r.knots.length; i++) { expect(r.knots[i][0]).toBeGreaterThan(r.knots[i - 1][0]); expect(r.knots[i][1]).toBeGreaterThanOrEqual(r.knots[i - 1][1]); }
    expect(r.fit.ratio).toBeCloseTo(1.0, 2);
    expect(r.fit.offset).toBeCloseTo(2.33, 1);
    expect(r.confidence).toBeLessThanOrEqual(0.5);                       // capped: the check uses the same audio
    expect(r.warnings.some((w) => /weakly checked/.test(w))).toBe(true);
    expect(prog[0]).toBe(0); expect(prog[prog.length - 1]).toBe(1);
    for (let i = 1; i < prog.length; i++) expect(prog[i]).toBeGreaterThanOrEqual(prog[i - 1]);
  });
  it("is deterministic, follows a tempo ratio, and gives the same answer at 48 kHz as at 22.05 kHz", () => {
    const a = lineUp({ tabNotes: TAB, tabTotalSeconds: TAB_TOTAL, audio: render(22050, 1.1, 1.05), sampleRate: 22050 });
    const b = lineUp({ tabNotes: TAB, tabTotalSeconds: TAB_TOTAL, audio: render(22050, 1.1, 1.05), sampleRate: 22050 });
    expect(b.knots).toEqual(a.knots); expect(b.notes).toEqual(a.notes); expect(b.sections).toEqual(a.sections);
    const e = errors(a.notes, 1.1, 1.05);
    expect(e[e.length >> 1]).toBeLessThan(0.05);
    expect(e[e.length - 1]).toBeLessThan(0.1);
    const c = lineUp({ tabNotes: TAB, tabTotalSeconds: TAB_TOTAL, audio: render(48000, 1.1, 1.05), sampleRate: 48000 });
    const d = c.notes.map((n, i) => Math.abs(n.start - a.notes[i].start));
    expect(Math.max(...d)).toBeLessThan(0.06);
  });
  it("drops notes that fall outside the recording", () => {
    const sr = 22050, full = render(sr, 1.0, 1.0);
    const r = lineUp({ tabNotes: TAB, tabTotalSeconds: TAB_TOTAL, audio: full.slice(0, Math.trunc(20 * sr)), sampleRate: sr });
    expect(r.notes.length).toBeLessThan(TAB.length);
    expect(r.stats.dropped).toBe(TAB.length - r.notes.length);
    for (const n of r.notes) expect(n.start).toBeLessThan(20);
  });
  it("refuses a tab with fewer than three notes", () => {
    expect(() => lineUp({ tabNotes: TAB.slice(0, 2), tabTotalSeconds: 1, audio: render(22050, 0, 1), sampleRate: 22050 })).toThrow();
  });
});
