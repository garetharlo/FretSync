// FFT, resampling, CQT and salience / heard-note front end, checked against plain maths and against librosa / align.py
// numbers for made-up signals (fixtures/pyref.json).
import { describe, expect, it } from "vitest";
import { dft, FFT } from "./fft";
import { halve, resample } from "./resample";
import { cqtMagnitude } from "./cqt";
import { audioSalience, heardFromSalience, runningMedian, SR } from "./salience";
import ref from "./fixtures/pyref.json";

function tone(n: number, sr: number, parts: [number, number][]): Float32Array {
  const y = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (const [a, f] of parts) s += a * Math.sin((2 * Math.PI * f * i) / sr); y[i] = s; }
  return y;
}

/** the made-up melody of fixtures/make_fixtures.py (float32 wav), sample for sample */
function melody(): Float32Array {
  const n = Math.trunc(12.0 * SR), y = new Float64Array(n);
  const seq = [45, 52, 57, 60, 64, 62, 59, 55, 50, 57, 61, 64, 69, 67, 64, 60, 57, 52, 48, 55, 59, 62, 66, 69];
  seq.forEach((m, k) => {
    const t0 = 0.3 + 0.48 * k, f = 440.0 * Math.pow(2, (m - 69) / 12);
    for (let i = 0; i < n; i++) {
      const tt = i / SR;
      if (!(tt >= t0 && tt < t0 + 1.2)) continue;
      const u = tt - t0;
      const env = Math.exp(-u / 0.35) * Math.min(1.0, u / 0.005);
      y[i] += 0.25 * env * (Math.sin(2 * Math.PI * f * u) + 0.5 * Math.sin(2 * Math.PI * 2 * f * u) + 0.25 * Math.sin(2 * Math.PI * 3 * f * u));
    }
  });
  return Float32Array.from(y);
}

describe("FFT", () => {
  it("matches a plain DFT", () => {
    for (const n of [2, 8, 64, 256]) {
      const re = new Float64Array(n), im = new Float64Array(n);
      for (let i = 0; i < n; i++) { re[i] = Math.sin(i * 1.7) + 0.3 * Math.cos(i * i * 0.01); im[i] = 0.5 * Math.cos(i * 0.3); }
      const d = dft(re, im);
      new FFT(n).forward(re, im);
      for (let k = 0; k < n; k++) { expect(re[k]).toBeCloseTo(d.re[k], 9); expect(im[k]).toBeCloseTo(d.im[k], 9); }
    }
  });
  it("rejects sizes that are not powers of two", () => { expect(() => new FFT(12)).toThrow(); });
});

describe("resampling", () => {
  const rms = (y: Float32Array, a: number, b: number) => { let s = 0; for (let i = a; i < b; i++) s += y[i] * y[i]; return Math.sqrt(s / (b - a)); };
  it("44.1 kHz and 48 kHz -> 22.05 kHz keep an in-band tone and its timing", () => {
    for (const sr of [44100, 48000]) {
      const x = tone(sr, sr, [[0.5, 1000]]);
      const y = resample(x, sr, SR);
      expect(y.length).toBe(Math.ceil((x.length * SR) / sr));
      const want = tone(y.length, SR, [[0.5, 1000]]);
      let err = 0; for (let i = 2000; i < y.length - 2000; i++) err = Math.max(err, Math.abs(y[i] - want[i]));
      expect(err).toBeLessThan(2e-3);
    }
  });
  it("removes what would alias (a 15 kHz tone at 44.1 kHz)", () => {
    const y = resample(tone(44100, 44100, [[0.5, 15000]]), 44100, SR);
    expect(rms(y, 2000, y.length - 2000)).toBeLessThan(1e-3);
  });
  it("halving keeps the CQT band flat and blocks the alias band", () => {
    const keep = halve(tone(22050, 22050, [[0.5, 4200]]));           // 0.19 of the input rate: top filter of the next octave
    expect(rms(keep, 500, keep.length - 500) / (0.5 / Math.SQRT2)).toBeCloseTo(1, 3);
    const gone = halve(tone(22050, 22050, [[0.5, 7000]]));           // 0.32: would alias into the CQT band
    expect(rms(gone, 500, gone.length - 500)).toBeLessThan(2e-5);
    expect(halve(new Float32Array(7)).length).toBe(4);
  });
  it("same rate is a copy", () => { const x = tone(100, SR, [[1, 50]]); const y = resample(x, SR, SR); expect(Array.from(y)).toEqual(Array.from(x)); expect(y).not.toBe(x); });
});

describe("constant-Q transform (librosa.cqt layout)", () => {
  it("matches librosa magnitudes for a two-tone signal", () => {
    const y = tone(Math.trunc(2.0 * SR), SR, [[0.5, 440.0], [0.3, 110.0]]);
    const y32 = Float32Array.from(y);
    const { mag, frames } = cqtMagnitude(y32, { sr: SR, hop: 1024, fmin: 440 * Math.pow(2, (36 - 69) / 12), nBins: 216, binsPerOctave: 36 });
    expect(frames).toBe(ref.cqt.frames);
    for (const [b, f, v] of ref.cqt.points) {
      const got = mag[b * frames + f];
      // top octave (no rate halving): as librosa to single precision.  Lower octaves go through the rate halving, where
      // this module's half-band filter stands in for soxr: inside the signal within 0.5 %; in the first/last frames,
      // where the long low filters overlap the abrupt start/end of this made-up signal, soxr's edge handling differs
      // (up to ~8 % here; real recordings start and end quietly).
      const tol = b >= 180 ? 1e-4 : f === 20 ? 5e-3 : 0.1;
      expect(Math.abs(got - v) / v, `bin ${b} frame ${f}: ${got} vs ${v}`).toBeLessThan(tol);
    }
  });
});

describe("salience and heard notes (align.py)", () => {
  it("running median = scipy median_filter(mode='nearest')", () => {
    const x = Float64Array.from({ length: 200 }, (_, i) => Math.sin(i * 0.37) * 10 + (i % 7));
    const got = runningMedian(x, 43);
    for (let i = 0; i < x.length; i++) {
      const w: number[] = [];
      for (let j = i - 21; j <= i + 21; j++) w.push(x[Math.min(x.length - 1, Math.max(0, j))]);
      w.sort((a, b) => a - b);
      expect(got[i]).toBe(w[21]);
    }
  });
  it("melody: salience and heard notes as align.py", () => {
    const { sal, P, T } = audioSalience(melody());
    expect([P, T]).toEqual(ref.melody_sal.shape);
    for (const [p, f, v] of ref.melody_sal.points) expect(Math.abs(sal[p * T + f] - v), `sal ${p},${f}`).toBeLessThan(Math.max(2e-3 * v, 1e-4));
    const h = heardFromSalience(sal, P, T);
    const want = ref.melody_heard;
    expect(h.cover[1]).toBeCloseTo(want.cover[1], 9);
    const key = (on: number, p: number) => `${Math.round(on / (1024 / SR))}|${p}`;
    const ws = new Set(want.on.map((o, i) => key(o, want.pitch[i])));
    let common = 0; for (let i = 0; i < h.length; i++) if (ws.has(key(h.on[i], h.pitch[i]))) common++;
    expect(h.length).toBe(want.on.length);
    expect(common).toBe(want.on.length);
  });
});
