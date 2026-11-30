// Port of align.py audio_salience() and audio_heard_notes(): per-semitone "what is new" salience from the CQT, and
// rough heard notes = its peaks (about 4 per second).
import { cqtMagnitude } from "./cqt";
import { Heard } from "./notesAlign";

export const SR = 22050;
export const HOP = 1024;
export const FR = HOP / SR;
export const PMIN = 40, PMAX = 88;
const FMIN_C2 = 440 * Math.pow(2, (36 - 69) / 12);
const f32 = Math.fround;

/** running median over `size` frames (centred, edges repeat the end values = scipy median_filter mode "nearest") */
export function runningMedian(x: Float64Array, size: number): Float64Array {
  const n = x.length, out = new Float64Array(n), h = size >> 1;
  if (!n) return out;
  const at = (i: number) => x[i < 0 ? 0 : i >= n ? n - 1 : i];
  const win = new Float64Array(size);
  for (let j = 0; j < size; j++) win[j] = at(j - h);
  win.sort();
  const find = (v: number) => { let lo = 0, hi = size; while (lo < hi) { const m = (lo + hi) >> 1; if (win[m] < v) lo = m + 1; else hi = m; } return lo; };
  const mid = size >> 1, odd = size & 1;
  for (let i = 0; i < n; i++) {
    out[i] = odd ? win[mid] : 0.5 * (win[mid - 1] + win[mid]);
    if (i + 1 < n) {
      const rem = at(i - h), add = at(i + 1 + h);
      if (rem !== add) {
        let p = find(rem);                         // remove
        win.copyWithin(p, p + 1); win[size - 1] = Infinity;
        p = find(add);                             // insert
        win.copyWithin(p + 1, p, size - 1); win[p] = add;
      }
    }
  }
  return out;
}

/** salience (PMAX-PMIN+1) x frames, pitch-major, float32 values as numpy computes them */
export function audioSalience(y22050: Float32Array, onProgress?: (f: number) => void): { sal: Float32Array; P: number; T: number } {
  const nb = 36 * 6;
  const { mag, frames: T } = cqtMagnitude(y22050, { sr: SR, hop: HOP, fmin: FMIN_C2, nBins: nb, binsPerOctave: 36 }, onProgress);
  const L = new Float32Array(mag.length);
  for (let i = 0; i < mag.length; i++) L[i] = f32(Math.log1p(f32(mag[i] * 20)));
  const nsemi = nb / 3;
  const nov: Float64Array[] = [];
  const row = new Float64Array(T);
  for (let i = 0; i < nsemi; i++) {
    const b0 = Math.max(0, 3 * i - 1), b1 = 3 * i + 2;
    for (let t = 0; t < T; t++) {
      let m = -Infinity;
      for (let b = b0; b < b1; b++) { const v = L[b * T + t]; if (v > m) m = v; }
      row[t] = m;
    }
    const bg = runningMedian(row, 43);
    const nv = new Float64Array(T);
    for (let t = 0; t < T; t++) nv[t] = Math.max(row[t] - bg[t], 0);
    nov.push(nv);
  }
  const P = PMAX - PMIN + 1;
  const sal = new Float32Array(P * T);
  const parts: [number, number][] = [[0, 1.0], [12, 0.7], [19, 0.5], [24, 0.35]];
  for (let k = 0; k < P; k++) {
    const i = PMIN + k - 36;
    for (const [off, w] of parts) {
      if (i + off >= 0 && i + off < nsemi) {
        const nv = nov[i + off];
        for (let t = 0; t < T; t++) sal[k * T + t] = f32(sal[k * T + t] + w * nv[t]);
      }
    }
  }
  return { sal, P, T };
}

function maxFilterNearest(src: Float32Array, rows: number, cols: number, hr: number, hc: number): Float32Array {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
  for (let r = 0; r < rows; r++) {
    const o = r * cols;
    for (let c = 0; c < cols; c++) {
      let m = -Infinity;
      for (let d = -hc; d <= hc; d++) { const cc = c + d < 0 ? 0 : c + d >= cols ? cols - 1 : c + d; const v = src[o + cc]; if (v > m) m = v; }
      tmp[o + c] = m;
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let m = -Infinity;
      for (let d = -hr; d <= hr; d++) { const rr = r + d < 0 ? 0 : r + d >= rows ? rows - 1 : r + d; const v = tmp[rr * cols + c]; if (v > m) m = v; }
      out[r * cols + c] = m;
    }
  }
  return out;
}

/** align.py audio_heard_notes: peaks of the salience, ~per_second per 10 s block, octave overtones skipped */
export function heardFromSalience(sal: Float32Array, P: number, T: number, perSecond = 4.0, a0 = 0): Heard {
  const mx = maxFilterNearest(sal, P, T, 1, 3);
  const ps: number[] = [], ts: number[] = [], val: number[] = [];
  for (let p = 0; p < P; p++) {
    for (let t = 0; t < T; t++) {
      const v = sal[p * T + t];
      const low = p >= 12 ? sal[(p - 12) * T + t] : 0;
      if (v >= f32(mx[p * T + t] - 1e-9) && v > 0 && v >= f32(0.8 * low)) { ps.push(p); ts.push(t); val.push(v); }
    }
  }
  const keep = new Uint8Array(val.length).fill(1);
  const k = Math.trunc(perSecond * 10);
  const blocks = new Map<number, number[]>();
  for (let i = 0; i < ts.length; i++) {
    const b = Math.floor((ts[i] * FR) / 10);
    let a = blocks.get(b); if (!a) { a = []; blocks.set(b, a); } a.push(i);
  }
  for (const idx of blocks.values()) {
    if (idx.length > k) {
      const order = idx.map((_, j) => j).sort((x, y) => val[idx[x]] - val[idx[y]] || x - y);   // stable (numpy: quicksort)
      for (let j = 0; j < order.length - k; j++) keep[idx[order[j]]] = 0;
    }
  }
  const on: number[] = [], pitch: number[] = [];
  for (let i = 0; i < ts.length; i++) if (keep[i]) { on.push(a0 + ts[i] * FR); pitch.push(ps[i] + PMIN); }
  return new Heard(on, pitch, [a0, a0 + T * FR], "audio peaks");
}

export function audioHeardNotes(y22050: Float32Array, onProgress?: (f: number) => void): Heard {
  const { sal, P, T } = audioSalience(y22050, onProgress);
  return heardFromSalience(sal, P, T);
}
