// Band-limited resampling (Kaiser-windowed sinc). Stands in for soxr ("soxr_hq"), which librosa uses in the Python
// reference: for librosa.load (device rate -> 22,050 Hz) and inside the CQT (halving the rate octave by octave).

function besselI0(x: number): number {
  let sum = 1, term = 1;
  const q = (x * x) / 4;
  for (let k = 1; k < 60; k++) {
    term *= q / (k * k);
    sum += term;
    if (term < sum * 1e-17) break;
  }
  return sum;
}

function kaiser(u: number, beta: number): number {
  // u in [-1, 1]
  if (u <= -1 || u >= 1) return 0;
  return besselI0(beta * Math.sqrt(1 - u * u)) / besselI0(beta);
}

function sinc(x: number): number {
  if (x === 0) return 1;
  const p = Math.PI * x;
  return Math.sin(p) / p;
}

function gcd(a: number, b: number): number {
  a = Math.abs(Math.round(a)); b = Math.abs(Math.round(b));
  while (b) { const t = a % b; a = b; b = t; }
  return a;
}

// ---------------------------------------------------------------- halving (inside the CQT)
const HB_HALF = 47;            // taps -47..47 (odd taps and the centre are non-zero)
const HB_BETA = 9.0;
let HB: { idx: Int32Array; w: Float64Array } | null = null;

function halfbandTaps(): { idx: Int32Array; w: Float64Array } {
  if (HB) return HB;
  const idx: number[] = [], w: number[] = [];
  for (let j = -HB_HALF; j <= HB_HALF; j++) {
    const v = 0.5 * sinc(0.5 * j) * kaiser(j / (HB_HALF + 1), HB_BETA);
    if (j === 0 || (j & 1) !== 0) { idx.push(j); w.push(v); }
  }
  const s = w.reduce((a, b) => a + b, 0);
  HB = { idx: Int32Array.from(idx), w: Float64Array.from(w.map((v) => v / s)) };
  return HB;
}

/** halve the sample rate: low-pass at a quarter of the input rate, keep every other sample (sample 0 stays at time 0).
 *  Output length ceil(n / 2), like librosa.resample(orig_sr=2, target_sr=1). `gain` multiplies the output. */
export function halve(x: Float32Array, gain = 1): Float32Array {
  const { idx, w } = halfbandTaps();
  const n = x.length, m = Math.ceil(n / 2);
  const out = new Float32Array(m);
  const nt = idx.length;
  for (let k = 0; k < m; k++) {
    const c = 2 * k;
    let s = 0;
    if (c - HB_HALF >= 0 && c + HB_HALF < n) {
      for (let t = 0; t < nt; t++) s += w[t] * x[c + idx[t]];
    } else {
      for (let t = 0; t < nt; t++) {
        const p = c + idx[t];
        if (p >= 0 && p < n) s += w[t] * x[p];
      }
    }
    out[k] = s * gain;
  }
  return out;
}

// ---------------------------------------------------------------- general rate change (device rate -> 22,050 Hz)
const RS_ZEROS = 16;     // zero crossings of the sinc on each side
const RS_BETA = 8.0;
const RS_ROLLOFF = 0.9;  // pass band up to 90 % of the lower Nyquist frequency

/** resample mono audio from srIn to srOut. Output length ceil(n * srOut / srIn) (as librosa.resample). */
export function resample(x: Float32Array, srIn: number, srOut: number): Float32Array {
  if (srIn === srOut) return x.slice();
  if (!(srIn > 0 && srOut > 0)) throw new Error("sample rates must be positive");
  const n = x.length;
  const ratio = srOut / srIn;
  const m = Math.ceil(n * ratio - 1e-9);
  const out = new Float32Array(m);
  const fc2 = Math.min(1, ratio) * RS_ROLLOFF;          // 2 x cut-off, in cycles per input sample
  const W = Math.ceil(RS_ZEROS / fc2);                   // kernel half-width in input samples
  const kern = (u: number) => fc2 * sinc(fc2 * u) * kaiser(u / (W + 1), RS_BETA);
  const g = Number.isInteger(srIn) && Number.isInteger(srOut) ? gcd(srIn, srOut) : 0;
  const up = g ? srOut / g : 0, down = g ? srIn / g : 0;
  const taps = 2 * W;
  if (g && up <= 2048) {
    // exact polyphase table: output m sits at input position m*down/up = base + p/up
    const table = new Float64Array(up * taps);
    for (let p = 0; p < up; p++) {
      const frac = p / up;
      let s = 0;
      for (let j = 0; j < taps; j++) { const v = kern(j - W + 1 - frac); table[p * taps + j] = v; s += v; }
      for (let j = 0; j < taps; j++) table[p * taps + j] /= s;
    }
    for (let k = 0; k < m; k++) {
      const num = k * down;
      const base = Math.floor(num / up), p = num - base * up;
      const n0 = base - W + 1, off = p * taps;
      let s = 0;
      if (n0 >= 0 && n0 + taps <= n) for (let j = 0; j < taps; j++) s += table[off + j] * x[n0 + j];
      else for (let j = 0; j < taps; j++) { const q = n0 + j; if (q >= 0 && q < n) s += table[off + j] * x[q]; }
      out[k] = s;
    }
    return out;
  }
  // irrational / awkward ratio: kernel table with fine steps, linear interpolation
  const OS = 1024;
  const tab = new Float64Array((W + 2) * OS + 2);
  for (let i = 0; i < tab.length; i++) tab[i] = kern(i / OS);
  const K = (u: number) => { const a = Math.abs(u) * OS, i = Math.floor(a), f = a - i; return i + 1 < tab.length ? tab[i] * (1 - f) + tab[i + 1] * f : 0; };
  for (let k = 0; k < m; k++) {
    const pos = k / ratio, base = Math.floor(pos);
    let s = 0, ws = 0;
    for (let q = base - W + 1; q <= base + W; q++) {
      const v = K(q - pos); ws += v;
      if (q >= 0 && q < n) s += v * x[q];
    }
    out[k] = ws ? s / ws : 0;
  }
  return out;
}
