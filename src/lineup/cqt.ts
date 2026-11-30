// Constant-Q magnitude spectrogram, built the way librosa.cqt (1.0) builds it, so the numbers match the Python reference:
// 36 bins per octave from C2, hop 1024 at 22,050 Hz; per octave (top first) Hann-windowed complex-exponential filters
// (L1-normalised, length Q*sr/f), their FFT basis with the smallest 1 % of magnitude dropped, applied to a centred STFT
// (zero padding, rectangular window); then the signal is halved (low-pass + decimate, gain sqrt 2) for the next octave
// down.  Finally |C| / sqrt(filter length at 22,050 Hz).  The only intended difference: librosa halves with soxr;
// this module uses its own Kaiser half-band filter (flat far beyond the top filter of the next octave).
import { FFT } from "./fft";
import { halve } from "./resample";

export interface CqtOptions { sr: number; hop: number; fmin: number; nBins: number; binsPerOctave: number }

/** returns magnitudes, bin-major: out[b * frames + t] (bins low to high, as librosa) */
export function cqtMagnitude(y: Float32Array, o: CqtOptions, onProgress?: (f: number) => void): { mag: Float32Array; frames: number } {
  const { sr, hop, fmin, nBins, binsPerOctave: bpo } = o;
  const freqs = new Float64Array(nBins);
  for (let k = 0; k < nBins; k++) freqs[k] = fmin * Math.pow(2, k / bpo);
  // librosa.filters._relative_bandwidth
  const logf = Array.from(freqs, (f) => Math.log2(f));
  const alpha = new Float64Array(nBins);
  for (let k = 0; k < nBins; k++) {
    let b: number;
    if (k === 0) b = 1 / (logf[1] - logf[0]);
    else if (k === nBins - 1) b = 1 / (logf[k] - logf[k - 1]);
    else b = 2 / (logf[k + 1] - logf[k - 1]);
    alpha[k] = (Math.pow(2, 2 / b) - 1) / (Math.pow(2, 2 / b) + 1);
  }
  const nOct = Math.ceil(nBins / bpo);
  const nFilt = Math.min(bpo, nBins);
  let myY = y, mySr = sr, myHop = hop;
  const resp: { lo: number; hi: number; data: Float32Array; frames: number }[] = [];
  for (let i = 0; i < nOct; i++) {
    const hi = nBins - nFilt * i, lo = Math.max(0, nBins - nFilt * (i + 1));
    const bins = hi - lo;
    // ---- filters at the current rate (librosa.filters.wavelet, pad_fft=True, norm=1)
    const Q = new Float64Array(bins), len = new Float64Array(bins);
    let maxLen = 0;
    for (let j = 0; j < bins; j++) {
      Q[j] = 1 / alpha[lo + j];
      len[j] = (Q[j] * mySr) / freqs[lo + j];
      if (len[j] > maxLen) maxLen = len[j];
    }
    const nfft = Math.pow(2, Math.ceil(Math.log2(maxLen)));
    const fft = new FFT(nfft);
    const half = nfft / 2;
    const basis: { k: Int32Array; re: Float64Array; im: Float64Array }[] = [];
    const scaleOct = Math.sqrt(sr / mySr);
    for (let j = 0; j < bins; j++) {
      const L = len[j], f = freqs[lo + j];
      const a0 = Math.floor(-L / 2), a1 = Math.floor(L / 2);
      const n = a1 - a0;
      const re = new Float64Array(nfft), im = new Float64Array(nfft);
      const lpad = Math.floor((nfft - n) / 2);
      let l1 = 0;
      const tr = new Float64Array(n), ti = new Float64Array(n);
      for (let q = 0; q < n; q++) {
        const ph = ((a0 + q) * 2 * Math.PI * f) / mySr;
        const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * q) / n);   // scipy 'hann', periodic
        tr[q] = Math.cos(ph) * w; ti[q] = Math.sin(ph) * w;
        l1 += Math.hypot(tr[q], ti[q]);
      }
      const g = L / nfft / l1;
      for (let q = 0; q < n; q++) { re[lpad + q] = tr[q] * g; im[lpad + q] = ti[q] * g; }
      fft.forward(re, im);
      // librosa.util.sparsify_rows(quantile=0.01) over bins 0..nfft/2
      const mags = new Float64Array(half + 1);
      let tot = 0;
      for (let k = 0; k <= half; k++) { mags[k] = Math.hypot(re[k], im[k]); tot += mags[k]; }
      const sorted = Float64Array.from(mags).sort();
      let cum = 0, ti0 = 0;
      for (let k = 0; k <= half; k++) { cum += sorted[k] / tot; if (!(cum < 0.01)) { ti0 = k; break; } }
      const thresh = sorted[ti0];
      const ks: number[] = [], br: number[] = [], bi: number[] = [];
      for (let k = 0; k <= half; k++) if (mags[k] >= thresh) { ks.push(k); br.push(re[k] * scaleOct); bi.push(im[k] * scaleOct); }
      basis.push({ k: Int32Array.from(ks), re: Float64Array.from(br), im: Float64Array.from(bi) });
    }
    // ---- centred STFT (zero padded, rectangular window), two real frames per complex FFT
    const frames = 1 + Math.floor(myY.length / myHop);
    const data = new Float32Array(bins * frames);
    const re = new Float64Array(nfft), im = new Float64Array(nfft);
    const pad = nfft / 2, ny = myY.length;
    for (let t = 0; t < frames; t += 2) {
      const two = t + 1 < frames;
      const s0 = t * myHop - pad, s1 = (t + 1) * myHop - pad;
      for (let q = 0; q < nfft; q++) {
        const p0 = s0 + q, p1 = s1 + q;
        re[q] = p0 >= 0 && p0 < ny ? myY[p0] : 0;
        im[q] = two && p1 >= 0 && p1 < ny ? myY[p1] : 0;
      }
      fft.forward(re, im);
      for (let j = 0; j < bins; j++) {
        const b = basis[j];
        let ar = 0, ai = 0, cr = 0, ci = 0;
        for (let z = 0; z < b.k.length; z++) {
          const k = b.k[z], nk = (nfft - k) & (nfft - 1);
          // spectra of the two real frames: A = (X[k] + conj X[N-k]) / 2, B = (X[k] - conj X[N-k]) / 2i
          const xr = re[k], xi = im[k], yr = re[nk], yi = -im[nk];
          const Ar = 0.5 * (xr + yr), Ai = 0.5 * (xi + yi);
          const Br = 0.5 * (xi - yi), Bi = -0.5 * (xr - yr);
          const wr = b.re[z], wi = b.im[z];
          ar += wr * Ar - wi * Ai; ai += wr * Ai + wi * Ar;
          cr += wr * Br - wi * Bi; ci += wr * Bi + wi * Br;
        }
        data[j * frames + t] = Math.hypot(ar, ai);
        if (two) data[j * frames + t + 1] = Math.hypot(cr, ci);
      }
    }
    resp.push({ lo, hi, data, frames });
    if (onProgress) onProgress((i + 1) / nOct);
    if (i < nOct - 1) {
      const fMaxNext = freqs[lo - 1];
      if (myHop % 2 === 0 && fMaxNext <= mySr / 5) {
        myHop /= 2; mySr /= 2;
        myY = halve(myY, Math.SQRT2);        // librosa.resample(..., scale=True) divides by sqrt(1/2)
      }
    }
  }
  const frames = Math.min(...resp.map((r) => r.frames));
  const mag = new Float32Array(nBins * frames);
  for (const r of resp) {
    for (let j = 0; j < r.hi - r.lo; j++) {
      const b = r.lo + j;
      const L = (1 / alpha[b]) * sr / freqs[b];
      const sc = 1 / Math.sqrt(L);
      for (let t = 0; t < frames; t++) mag[b * frames + t] = r.data[j * r.frames + t] * sc;
    }
  }
  return { mag, frames };
}
