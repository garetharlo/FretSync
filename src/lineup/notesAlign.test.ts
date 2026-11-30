// Port of tabs/test_notes_align.py (made-up data, same generators, same thresholds) plus an exact check against the
// Python reference on one made-up case (fixtures/pyref.json was produced by notes_align.py itself).
import { describe, expect, it } from "vitest";
import { anchorAlign, confirm, Heard, summarizeConfirmation, warp, type AlignNote } from "./notesAlign";
import { NumpyRng, pyRound, roundTo, seedSequenceState64 } from "./numpyish";
import ref from "./fixtures/pyref.json";

const SCALE = [0, 2, 4, 5, 7, 9, 11];

/** small seeded generator with the numpy Generator calls the Python tests use (different numbers, same distributions) */
class Rng {
  private s: number;
  constructor(seed: number) { this.s = seed >>> 0; }
  random(): number {           // mulberry32
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  integers(lo: number, hi: number): number { return lo + Math.floor(this.random() * (hi - lo)); }
  exponential(scale: number): number { return -Math.log(1 - this.random()) * scale; }
  normal(mu: number, sd: number): number { const u = 1 - this.random(), v = this.random(); return mu + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  uniform(a: number, b: number): number { return a + (b - a) * this.random(); }
  choice<T>(a: T[]): T { return a[this.integers(0, a.length)]; }
}

interface N extends AlignNote { duration: number; string: number; fret: number }

function makeTab(rng: Rng, t0: number, t1: number, density = 2.0, bendShare = 0.0): N[] {
  let t = t0, deg = 3;
  const notes: N[] = [];
  while (t < t1) {
    deg = Math.min(13, Math.max(0, deg + rng.integers(-3, 4)));
    const midi = 60 + SCALE[deg % 7] + 12 * Math.floor(deg / 7);
    const n: N = { start: roundTo(t, 3), duration: 0.3, midi, string: 1, fret: 5, technique: [] };
    if (rng.random() < bendShare) { n.bend = 1.0; n.technique = ["bend"]; }
    notes.push(n);
    t += Math.max(0.1, rng.exponential(1.0 / density) * 0.7 + 0.1);
  }
  return notes;
}

function heardFrom(notes: N[], f: (t: number) => number, rng: Rng, o: { miss?: number; extra?: number; octave?: number; jitter?: number; cover?: [number, number]; bendUp?: number } = {}): Heard {
  const miss = o.miss ?? 0, extra = o.extra ?? 0, octave = o.octave ?? 0, jitter = o.jitter ?? 0.03, cover = o.cover ?? [0, 300], bendUp = o.bendUp ?? 0;
  const on: number[] = [], pit: number[] = [];
  for (const n of notes) {
    if (rng.random() < miss) continue;
    let p = n.midi;
    if (n.bend && rng.random() < bendUp) p += rng.integers(1, 3);
    if (rng.random() < octave) p += 12 * rng.choice([-1, 1]);
    on.push(f(n.start) + rng.normal(0, jitter)); pit.push(p);
  }
  const nExtra = Math.trunc(extra * on.length);
  for (let i = 0; i < nExtra; i++) on.push(rng.uniform(cover[0], cover[1]));
  for (let i = 0; i < nExtra; i++) pit.push(rng.choice(SCALE) + 60 + 12 * rng.integers(-1, 2));
  const keepOn: number[] = [], keepP: number[] = [];
  for (let i = 0; i < on.length; i++) if (on[i] >= cover[0] && on[i] <= cover[1]) { keepOn.push(on[i]); keepP.push(pit[i]); }
  return new Heard(keepOn, keepP, cover);
}

const quantile = (a: number[], q: number) => {   // numpy percentile, linear
  const s = [...a].sort((x, y) => x - y), p = (s.length - 1) * q, i = Math.floor(p);
  return i + 1 < s.length ? s[i] + (s[i + 1] - s[i]) * (p - i) : s[i];
};

function check(name: string, notes: N[], heard: Heard, f: (t: number) => number, lo = -1e9, hi = 1e9, med = 0.08, p90 = 0.25) {
  const res = anchorAlign(notes, heard);
  const ts = notes.map((n) => n.start).filter((t) => t >= lo && t <= hi);
  const got = warp(res, ts);
  const e = ts.map((t, i) => Math.abs(got[i] - f(t)));
  const m = quantile(e, 0.5), p = quantile(e, 0.9);
  expect(m, `${name}: median error`).toBeLessThan(med);
  expect(p, `${name}: 90th percentile error`).toBeLessThan(p90);
  return res;
}

describe("note-anchored matcher (test_notes_align.py cases)", () => {
  it("constant offset +12.3 s", () => {
    const rng = new Rng(1), notes = makeTab(rng, 0, 200), f = (t: number) => t + 12.3;
    check("constant offset", notes, heardFrom(notes, f, rng), f);
  });
  it("tempo ratio 1.04", () => {
    const rng = new Rng(2), notes = makeTab(rng, 0, 200), f = (t: number) => 1.04 * t + 5.0;
    check("ratio", notes, heardFrom(notes, f, rng), f);
  });
  it("tempo change at 100 s (x1.15)", () => {
    const rng = new Rng(3), notes = makeTab(rng, 0, 220), f = (t: number) => (t < 100 ? t + 10.0 : t + 10.0 + 0.15 * (t - 100));
    check("tempo change", notes, heardFrom(notes, f, rng), f);
  });
  it("40% missing + 40% random extra", () => {
    const rng = new Rng(4), notes = makeTab(rng, 0, 220), f = (t: number) => 1.01 * t + 8.0;
    check("missing and extra", notes, heardFrom(notes, f, rng, { miss: 0.4, extra: 0.4 }), f);
  });
  it("30% octave errors, bends heard high", () => {
    const rng = new Rng(5), notes = makeTab(rng, 0, 220, 2.0, 0.2), f = (t: number) => t + 3.7;
    check("octave errors and bends", notes, heardFrom(notes, f, rng, { octave: 0.3, bendUp: 1.0 }), f);
  });
  it("tab covers only the middle", () => {
    const rng = new Rng(6), song = makeTab(rng, 0, 280, 2.5), f = (t: number) => t + 6.0;
    const tab = song.filter((n) => n.start >= 100 && n.start <= 200).map((n) => ({ ...n, start: roundTo(n.start - 100.0, 3) }));
    const heard = heardFrom(song, f, rng, { miss: 0.3, extra: 0.3, cover: [0, 290] });
    check("tab covers only the middle", tab, heard, (t) => t + 100.0 + 6.0);
  });
  it("tab longer than recording", () => {
    const rng = new Rng(7), tab = makeTab(rng, 0, 400), f = (t: number) => t - 120.0;
    const heard = heardFrom(tab.filter((n) => n.start >= 120 && n.start <= 320), f, rng, { miss: 0.3, extra: 0.3, cover: [0, 200] });
    check("tab longer than recording", tab, heard, f, 125, 315);
  });
  it("wrong song is unconfirmed", () => {
    const rng = new Rng(8), a = makeTab(rng, 0, 200), b = makeTab(rng, 0, 200);
    const heard = heardFrom(b, (t) => t + 5.0, rng, { miss: 0.2, extra: 0.4 });
    const res = anchorAlign(a, heard);
    const tm = warp(res, a.map((n) => n.start), true);
    const s = summarizeConfirmation(confirm(a, tm, heard).rows);
    expect(s.confidence).toBeLessThan(0.35);
  });
  it("confirmation, good case", () => {
    const rng = new Rng(9), notes = makeTab(rng, 0, 200), f = (t: number) => t + 7.0;
    const heard = heardFrom(notes, f, rng, { miss: 0.3, extra: 0.3, cover: [0, 215] });
    const res = anchorAlign(notes, heard);
    const s = summarizeConfirmation(confirm(notes, warp(res, notes.map((n) => n.start), true), heard).rows);
    expect(s.confidence).toBeGreaterThan(0.8);
  });
});

describe("exact agreement with notes_align.py on a made-up case", () => {
  const c = ref.align_case;
  it("map, check map, fit, matches, score and confirmation are identical", () => {
    const heard = new Heard(c.heard.on, c.heard.pitch, c.heard.cover as [number, number]);
    const res = anchorAlign(c.notes as AlignNote[], heard, { aDur: c.a_dur, tabTotal: c.tab_total });
    expect(res.map).toEqual(c.expect.map);
    expect(res.check_map).toEqual(c.expect.check_map);
    expect(res.ext_ratio).toBe(c.expect.ext_ratio);
    expect(res.ratio).toBe(c.expect.ratio);
    expect(res.offset).toBe(c.expect.offset);
    expect(res.matched).toBe(c.expect.matched);
    expect(res.score).toBeCloseTo(c.expect.score, 9);
    const tm = warp(res, c.notes.map((n) => n.start), true);
    const { rows } = confirm(c.notes as AlignNote[], tm, heard, 30, 4, 0.15, 0.15, 0.25, 60.0);
    expect(rows).toEqual(c.expect.rows);
    expect(summarizeConfirmation(rows)).toEqual(c.expect.summary);
  });
});

describe("numpy behaviours", () => {
  it("default_rng(12345): PCG64 state and permutations as numpy", () => {
    const r = new NumpyRng(12345);
    expect(seedSequenceState64(12345, 4).map(String)).toEqual(["13091511679009522556", "13538552136045918767", "7269824232120749972", "4520223790601600371"]);
    const fresh = new NumpyRng(12345);
    // state after seeding (numpy reports the state before the first draw)
    expect(fresh.state.toString()).toBe(ref.rng.state);
    expect(fresh.inc.toString()).toBe(ref.rng.inc);
    expect(Array.from(r.permutation(10))).toEqual(ref.rng.perms[0]);
    expect(Array.from(r.permutation(7))).toEqual(ref.rng.perms[1]);
    expect(Array.from(r.permutation(1000).slice(0, 25))).toEqual(ref.rng.perms[2]);
    expect(Array.from(r.permutation(3))).toEqual(ref.rng.perms[3]);
  });
  it("Python rounding", () => {
    expect(pyRound(2.5)).toBe(2); expect(pyRound(3.5)).toBe(4); expect(pyRound(-2.5)).toBe(-2); expect(pyRound(0.25 / 0.1)).toBe(2);
    expect(roundTo(0.3125, 3)).toBe(0.312); expect(roundTo(0.0625, 3)).toBe(0.062); expect(roundTo(0.1875, 3)).toBe(0.188);
    expect(roundTo(1.0005, 3)).toBe(1.0); /* 1.0005 is just below the tie in binary */ expect(roundTo(2.675, 2)).toBe(2.67);
    expect(roundTo(-0.3125, 3)).toBe(-0.312); expect(roundTo(12.34567, 3)).toBe(12.346);
  });
});
