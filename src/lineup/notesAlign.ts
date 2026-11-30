// Port of notes_align.py: note-anchored alignment of a tab to heard notes (pitch classes on a time grid, Viterbi over
// the offset d = audio time - tab time), the time map, and the confirmation check.  Constants and the order of the
// floating-point operations follow the Python so the results agree to the last digit wherever the inputs agree.
import { clip, fitLine, interp1, median, NumpyRng, pyRound, roundTo, searchsorted } from "./numpyish";

export const TOL_CONFIRM = 0.15;
export const MIN_RATIO_LOSS = 0.25;
export const EDGE_KEEP = 12.0;
export const CHECK_HALF = 6.0;
export const ANY_CREDIT = 0.35;
export const OUT_PEN = 0.25;

export interface AlignNote { start: number; midi: number; bend?: number | null; technique?: string[] }

const isBent = (n: AlignNote) => !!n.bend || (n.technique ?? []).includes("bend");
const mod12 = (x: number) => ((x % 12) + 12) % 12;

// ------------------------------------------------------------------ heard notes
export class Heard {
  on: Float64Array; pitch: Int32Array; pc: Int32Array; cover: [number, number]; source: string;
  constructor(on: ArrayLike<number>, pitch: ArrayLike<number>, cover: [number, number], source = "") {
    const n = on.length;
    const o = Array.from({ length: n }, (_, i) => i).sort((a, b) => on[a] - on[b] || a - b);   // stable
    this.on = Float64Array.from(o, (i) => on[i]);
    this.pitch = Int32Array.from(o, (i) => Math.trunc(pitch[i]));
    this.pc = Int32Array.from(this.pitch, mod12);
    this.cover = [cover[0], cover[1]]; this.source = source;
  }
  get length() { return this.on.length; }
}

// ------------------------------------------------------------------ tab events
export interface Events { t: Float64Array; pcs: [number, boolean][][]; owner: Map<number, number> }

export function makeEvents(tab: AlignNote[], pitchShift = 0, merge = 0.035, maxpc = 4): Events {
  const order = Array.from({ length: tab.length }, (_, i) => i).sort((a, b) => tab[a].start - tab[b].start || a - b);
  const evT: [number, number, number][] = [], evPc: Map<number, boolean>[] = [];
  const owner = new Map<number, number>();
  let cur = -1;
  for (const i of order) {
    const n = tab[i];
    const tech = n.technique ?? [];
    if (tech.includes("dead") || tech.includes("ghost")) continue;
    const bent = isBent(n);
    const pc = mod12(Math.trunc(n.midi) + pitchShift);
    if (cur < 0 || n.start - evT[cur][0] > merge) { evT.push([n.start, n.start, 1]); evPc.push(new Map()); cur = evT.length - 1; }
    else { evT[cur][1] += n.start; evT[cur][2] += 1; }
    evPc[cur].set(pc, (evPc[cur].get(pc) ?? false) || bent);
    owner.set(i, cur);
  }
  const t = Float64Array.from(evT, (a) => a[1] / a[2]);
  const pcs = evPc.map((d) => [...d.entries()].sort((a, b) => a[0] - b[0]).slice(0, maxpc));
  return { t, pcs, owner };
}

// ------------------------------------------------------------------ the grid of match scores
/** scipy.ndimage.uniform_filter1d(x, size, mode="constant") (same running-sum arithmetic) */
export function uniformFilterConstant(x: Float64Array, size: number): Float64Array {
  const n = x.length, out = new Float64Array(n);
  const s1 = size >> 1, s2 = size - s1 - 1;
  const at = (i: number) => (i < 0 || i >= n ? 0 : x[i]);
  let tmp = 0;
  for (let l = -s1; l <= s2; l++) tmp += at(l);
  tmp /= size;
  if (n) out[0] = tmp;
  for (let l = 1; l < n; l++) { tmp += (at(l + s2) - at(l - s1 - 1)) / size; out[l] = tmp; }
  return out;
}

export class Grid {
  dt: number; padLo: number; G: number; total: number; cover: Uint8Array;
  M = new Map<string, Float32Array>();
  constructor(heard: Heard, dt: number, tol: number, q: number, aEnd: number, padLo: number, padHi: number, rateWin = 30.0, usesBend = true) {
    this.dt = dt; this.padLo = padLo;
    const G = Math.ceil(aEnd / dt) + 2;
    this.G = G;
    const total = padLo + G + padHi;
    const r = pyRound(tol / dt);
    const [c0, c1] = heard.cover;
    const cov = new Uint8Array(G);
    const ca = Math.max(0, Math.floor(c0 / dt)), cb = Math.max(0, Math.min(G, Math.ceil(c1 / dt) + 1));
    for (let g = ca; g < cb; g++) cov[g] = 1;
    this.cover = cov;
    const onset: Float64Array[] = Array.from({ length: 12 }, () => new Float64Array(G));
    for (let i = 0; i < heard.length; i++) {
      const g = pyRound(heard.on[i] / dt);
      if (g >= 0 && g < G) onset[heard.pc[i]][g] += 1;
    }
    const H: Float64Array[] = Array.from({ length: 12 }, () => new Float64Array(G));
    const wj: number[] = [];
    for (let j = -r; j <= r; j++) wj.push(1.0 - (0.35 * Math.abs(j)) / Math.max(r, 1));
    for (let c = 0; c < 12; c++) {
      const b = onset[c], h = H[c];
      for (let g = 0; g < G; g++) {
        if (!(b[g] > 0)) continue;
        for (let j = -r; j <= r; j++) { const p = g + j; if (p >= 0 && p < G && wj[j + r] > h[p]) h[p] = wj[j + r]; }
      }
    }
    const win = Math.max(3, Math.trunc(rateWin / dt));
    const sum0 = new Float64Array(G);
    for (let g = 0; g < G; g++) { let s = 0; for (let c = 0; c < 12; c++) s += onset[c][g]; sum0[g] = s; }
    const tot = uniformFilterConstant(sum0, win);
    for (let g = 0; g < G; g++) tot[g] /= dt;
    const hist = new Float64Array(12);
    let hs = 0;
    for (let c = 0; c < 12; c++) { let s = 0; for (let g = 0; g < G; g++) s += onset[c][g]; hist[c] = s + 1.0; hs += hist[c]; }
    const share = Float64Array.from(hist, (v) => (0.7 * v) / hs + 0.3 / 12);
    const part = new Float64Array(G);
    for (let g = 0; g < G; g++) {
      let hany = 0; for (let c = 0; c < 12; c++) if (H[c][g] > hany) hany = H[c][g];
      const pa = clip(1.0 - Math.exp(-tot[g] * 2 * tol), 0.06, 0.9), qa = pa + (1 - pa) * 0.5;
      part[g] = ANY_CREDIT * Math.log(qa / pa) * hany;
    }
    for (const bent of usesBend ? [false, true] : [false]) {
      for (let c = 0; c < 12; c++) {
        const arr = new Float32Array(total).fill(-OUT_PEN);
        for (let g = 0; g < G; g++) {
          let h: number, rt: number;
          if (bent) {
            h = Math.max(Math.max(H[c][g], H[(c + 1) % 12][g]), H[(c + 2) % 12][g]);
            rt = share[c] * tot[g] + share[(c + 1) % 12] * tot[g] + share[(c + 2) % 12] * tot[g];
          } else { h = H[c][g]; rt = share[c] * tot[g]; }
          const p = clip(1.0 - Math.exp(-rt * 2 * tol), 0.06, 0.85);
          const qe = p + (1 - p) * q;
          const lm = Math.log(qe / p), ln = Math.log((1 - qe) / (1 - p));
          const m = cov[g] ? (h > 0 ? lm * h : Math.max(part[g], ln)) : -OUT_PEN;
          arr[padLo + g] = m;
        }
        this.M.set(`${c}|${bent ? 1 : 0}`, arr);
      }
    }
    this.total = total;
  }

  /** float32 sum over the event's pitch classes, positions g0 .. g0+n-1 */
  slice(pcs: [number, boolean][], g0: number, n: number): Float32Array {
    let s: Float32Array | null = null;
    for (const [pc, bent] of pcs) {
      const a = this.M.get(`${pc}|${bent ? 1 : 0}`) ?? this.M.get(`${pc}|0`)!;
      const o = g0 + this.padLo;
      if (!s) { s = new Float32Array(n); for (let i = 0; i < n; i++) { const p = o + i; s[i] = p >= 0 && p < this.total ? a[p] : -OUT_PEN; } }
      else for (let i = 0; i < n; i++) { const p = o + i; s[i] = s[i] + (p >= 0 && p < this.total ? a[p] : -OUT_PEN); }
    }
    return s ?? new Float32Array(n);
  }
}

// ------------------------------------------------------------------ sliding maxima (scipy.ndimage.maximum_filter1d)
/** centred window of `size` (odd), mode "reflect" (d c b a | a b c d | d c b a) */
function maxFilterReflect(x: Float64Array, size: number, out: Float64Array): Float64Array {
  const n = x.length, h = size >> 1;
  const at = (i: number) => {
    while (i < 0 || i >= n) i = i < 0 ? -i - 1 : 2 * n - i - 1;
    return x[i];
  };
  slidingMax((i) => at(i), -h, n + h, size, (i, v) => { out[i] = v; }, n);
  return out;
}

/** window [i, i+size-1], mode "nearest" */
function maxFilterRight(x: Float64Array, size: number, out: Float64Array): Float64Array {
  const n = x.length;
  slidingMax((i) => x[i < n ? i : n - 1], 0, n + size - 1, size, (i, v) => { out[i] = v; }, n);
  return out;
}

/** monotone-deque sliding max over the virtual sequence get(lo .. hi-1); window k covers get(lo+k .. lo+k+size-1) */
function slidingMax(get: (i: number) => number, lo: number, hi: number, size: number, put: (k: number, v: number) => void, nOut: number) {
  const len = hi - lo;
  const vals = new Float64Array(len);
  for (let i = 0; i < len; i++) vals[i] = get(lo + i);
  const dq = new Int32Array(len);
  let head = 0, tail = 0;
  for (let i = 0; i < len; i++) {
    while (tail > head && vals[dq[tail - 1]] <= vals[i]) tail--;
    dq[tail++] = i;
    const k = i - size + 1;
    if (k >= 0) {
      while (dq[head] < k) head++;
      if (k < nOut) put(k, vals[dq[head]]);
    }
  }
}

// ------------------------------------------------------------------ the dynamic programme
type Fn = (x: number) => number;

export function dp(t: Float64Array, pcs: [number, boolean][][], grid: Grid, dLo: number, dn: number, lam: Float64Array, jump: number, slack: number,
  prior: Fn | null = null, band: Fn | null = null, refRatio: number | null = null, gamma = 0.0, onStep?: (k: number) => void): { total: number; path: Int32Array } {
  const dt = grid.dt, K = t.length;
  const gLo = pyRound(dLo / dt);
  const Vs = new Float32Array(K * dn);
  const idx = new Float64Array(dn); for (let i = 0; i < dn; i++) idx[i] = i;
  const dgrid = new Float64Array(dn); for (let i = 0; i < dn; i++) dgrid[i] = dLo + idx[i] * dt;
  const S = (k: number): Float64Array => {
    const g0 = pyRound(t[k] / dt) + gLo;
    const sl = grid.slice(pcs[k], g0, dn);
    const s = Float64Array.from(sl);
    if (prior) {
      const pv = prior(t[k]), bv = band!(t[k]);
      for (let i = 0; i < dn; i++) s[i] = s[i] - 1e3 * (Math.abs(dgrid[i] - pv) > bv ? 1 : 0);
    }
    if (gamma && refRatio) {
      const a = t[k] + dLo, b = refRatio * t[k];
      for (let i = 0; i < dn; i++) s[i] = s[i] - gamma * Math.abs((a + idx[i] * dt) - b);
    }
    return s;
  };
  let V = S(0);
  Vs.set(V, 0);
  const f = new Float64Array(dn), tmp = new Float64Array(dn), h2 = new Float64Array(dn), g = new Float64Array(dn), pm = new Float64Array(dn);
  for (let k = 1; k < K; k++) {
    const c = lam[k] * dt;
    const reach = Math.trunc(jump / c) + 2;
    const dtk = t[k] - t[k - 1];
    const sb = Math.trunc((slack * dtk) / dt);
    const m = Math.trunc((MIN_RATIO_LOSS * dtk) / dt);
    if (sb > 0) maxFilterReflect(V, 2 * sb + 1, f); else f.set(V);
    // h = cummax(f + c idx) - c idx
    let run = -Infinity;
    for (let i = 0; i < dn; i++) { const v = f[i] + c * idx[i]; if (v > run) run = v; g[i] = run - c * idx[i]; }
    const mm = Math.min(m, reach);
    const sz = 2 * Math.floor((mm + 1) / 2) + 1;
    for (let i = 0; i < dn; i++) tmp[i] = f[i] - c * idx[i];
    if (sz > 1) { maxFilterRight(tmp, sz, h2); for (let i = 0; i < dn; i++) h2[i] = h2[i] + c * idx[i]; }
    else for (let i = 0; i < dn; i++) h2[i] = tmp[i] + c * idx[i];
    for (let i = 0; i < dn; i++) if (h2[i] > g[i] || Number.isNaN(h2[i])) g[i] = h2[i];
    run = -Infinity;
    for (let i = 0; i < dn; i++) { if (V[i] > run) run = V[i]; pm[i] = run; }
    const mj = Math.trunc((0.9 * dtk) / dt);
    for (let i = 0; i < dn; i++) { const v = pm[Math.min(i + mj, dn - 1)] - jump; if (v > g[i]) g[i] = v; }
    const s = S(k);
    const nv = new Float64Array(dn);
    for (let i = 0; i < dn; i++) nv[i] = g[i] + s[i];
    V = nv;
    Vs.set(V, k * dn);
    if (onStep) onStep(k);
  }
  let e = 0;
  for (let i = 1; i < dn; i++) if (V[i] > V[e]) e = i;
  const total = V[e];
  const path = new Int32Array(K); path[K - 1] = e;
  for (let k = K - 1; k > 0; k--) {
    const c = lam[k] * dt;
    const dtk = t[k] - t[k - 1];
    const sb = Math.trunc((slack * dtk) / dt);
    const m = Math.trunc((MIN_RATIO_LOSS * dtk) / dt);
    const mj = Math.trunc((0.9 * dtk) / dt);
    let best = -Infinity, bi = 0;
    const off = (k - 1) * dn;
    for (let i = 0; i < dn; i++) {
      let cost = Math.min(c * Math.max(0.0, Math.abs(idx[i] - e) - sb), jump);
      cost = idx[i] <= e + m + 1 ? cost : (idx[i] <= e + mj + 1 ? jump : 1e9);
      cost = Math.min(cost, idx[i] <= e + mj + 1 ? jump : 1e9);
      const v = Vs[off + i] - cost;
      if (v > best) { best = v; bi = i; }
    }
    e = bi; path[k - 1] = e;
  }
  return { total, path };
}

// ------------------------------------------------------------------ matching pairs and the final map
export function matchPairs(tab: AlignNote[], tmap: ArrayLike<number>, heard: Heard, tol = TOL_CONFIRM): [number, number][] {
  const byc: Int32Array[] = [];
  const byt: Float64Array[] = [];
  for (let c = 0; c < 12; c++) {
    const ix: number[] = [];
    for (let j = 0; j < heard.length; j++) if (heard.pc[j] === c) ix.push(j);
    byc.push(Int32Array.from(ix)); byt.push(Float64Array.from(ix, (j) => heard.on[j]));
  }
  const cd: number[] = [], ci: number[] = [], cj: number[] = [];
  for (let i = 0; i < tab.length; i++) {
    const ta = tmap[i], n = tab[i];
    const offs = isBent(n) ? [0, 1, 2] : [0];
    for (const off of offs) {
      const c = mod12(Math.trunc(n.midi) + off);
      const arr = byc[c], tt = byt[c];
      if (!arr.length) continue;
      const lo = searchsorted(tt, ta - tol, "left"), hi = searchsorted(tt, ta + tol, "right");
      for (let q = lo; q < hi; q++) { cd.push(Math.abs(tt[q] - ta) + 0.01 * off); ci.push(i); cj.push(arr[q]); }
    }
  }
  const order = Array.from({ length: cd.length }, (_, k) => k).sort((a, b) => cd[a] - cd[b] || ci[a] - ci[b] || cj[a] - cj[b]);
  const ut = new Uint8Array(tab.length), uh = new Uint8Array(heard.length);
  const out: [number, number][] = [];
  for (const k of order) {
    const i = ci[k], j = cj[k];
    if (ut[i] || uh[j]) continue;
    ut[i] = 1; uh[j] = 1; out.push([i, j]);
  }
  return out;
}

export function smoothPath(t: ArrayLike<number>, d: ArrayLike<number>, half = 3.0, segBreak = 1.5): Float64Array {
  const n = t.length;
  const edges = [0];
  for (let i = 0; i < n - 1; i++) if (Math.abs(d[i + 1] - d[i]) > segBreak + 0.1 * (t[i + 1] - t[i])) edges.push(i + 1);
  edges.push(n);
  const out = Float64Array.from(d);
  for (let e = 0; e + 1 < edges.length; e++) {
    const a = edges[e], b = edges[e + 1];
    const tt = Array.prototype.slice.call(t, a, b) as number[], dd = Array.prototype.slice.call(d, a, b) as number[];
    for (let k = 0; k < tt.length; k++) {
      const lo = searchsorted(tt, tt[k] - half, "left"), hi = searchsorted(tt, tt[k] + half, "right");
      out[a + k] = median(dd, lo, hi);
    }
  }
  return out;
}

function pathToKnots(t: ArrayLike<number>, d: ArrayLike<number>, minGap = 0.05): [number[], number[]] {
  const kt: number[] = [], ka: number[] = [];
  for (let i = 0; i < t.length; i++) {
    if (i === 0 || t[i] - t[i - 1] > minGap) { kt.push(t[i]); ka.push(t[i] + d[i]); }
  }
  for (let i = 1; i < ka.length; i++) if (ka[i - 1] > ka[i] || Number.isNaN(ka[i - 1])) ka[i] = ka[i - 1];
  return [kt, ka];
}

export function warpKnots(kt: ArrayLike<number>, ka: ArrayLike<number>, t: number, extRatio = 1.0): number {
  const n = kt.length;
  if (t < kt[0]) return ka[0] + (t - kt[0]) * extRatio;
  if (t > kt[n - 1]) return ka[n - 1] + (t - kt[n - 1]) * extRatio;
  return interp1(t, kt, ka);
}

export interface AnchorResult {
  map: [number, number][]; ext_ratio: number; score: number; events: number; matched: number; ratio: number; offset: number;
  path_t: Float64Array; path_d: Float64Array; cover: [number, number]; check_map: [number, number][]; fine_used: boolean;
}

export interface AnchorOptions {
  aEnd?: number; pitchShift?: number; aDur?: number; tabTotal?: number; gamma?: number; dt?: number; tol?: number;
  jump?: number; q?: number; slack?: number; refine?: boolean; smooth?: number; onProgress?: (f: number) => void;
}

export function anchorAlign(tab: AlignNote[], heard: Heard, o: AnchorOptions = {}): AnchorResult {
  const pitchShift = o.pitchShift ?? 0, gamma = o.gamma ?? 0.003, dt = o.dt ?? 0.1, tol = o.tol ?? 0.25, jump = o.jump ?? 12.0;
  const q = o.q ?? 0.45, slack = o.slack ?? 0.06, refine = o.refine ?? true, smooth = o.smooth ?? 0.5;
  const { t, pcs } = makeEvents(tab, pitchShift);
  if (t.length < 3) throw new Error("too few tab notes to line up");
  let hmax = 0; for (let i = 0; i < heard.length; i++) if (heard.on[i] > hmax) hmax = heard.on[i];
  const aEnd = o.aEnd || Math.max(heard.cover[1], heard.length ? hmax : 0) + 1.0;
  const usesBend = pcs.some((p) => p.some(([, b]) => b));
  let tLo = Infinity, tHi = -Infinity; for (const x of t) { if (x < tLo) tLo = x; if (x > tHi) tHi = x; }
  const K = t.length;
  const lam = new Float64Array(K), lam2 = new Float64Array(K);
  for (let k = 0; k < K; k++) {
    const dens = (searchsorted(t, t[k] + 5.0, "right") - searchsorted(t, t[k] - 5.0, "left")) / 10.0;
    const stiff = clip(dens / 2.5, 1.0, 2.5);
    lam[k] = 2.0 * stiff; lam2[k] = 3.0 * stiff;
  }
  const aDur = o.aDur, tabTotal = o.tabTotal;
  const ratioOk = !!aDur && !!tabTotal && 0.8 <= aDur / tabTotal && aDur / tabTotal <= 1.4;
  const refRatio = ratioOk ? aDur! / tabTotal! : 1.0;
  const prog = o.onProgress;

  const run = (dt_: number, tol_: number, lam_: Float64Array, prior_: Fn | null, band_: Fn | null, dLo: number, dHi: number, p0: number, p1: number) => {
    const padLo = Math.trunc(Math.abs(dLo) / dt_) + Math.trunc(tHi / dt_) + 10;
    const padHi = Math.trunc(Math.max(dHi, 0) / dt_) + Math.trunc(tHi / dt_) + 10;
    const grid = new Grid(heard, dt_, tol_, q, aEnd, padLo, padHi, 30.0, usesBend);
    const dn = pyRound((dHi - dLo) / dt_) + 1;
    const r = dp(t, pcs, grid, dLo, dn, lam_, jump, slack, prior_, band_, refRatio, gamma, prog ? (k) => { if (k % 50 === 0) prog(p0 + ((p1 - p0) * k) / K); } : undefined);
    return { total: r.total, pd: Float64Array.from(r.path, (e) => dLo + e * dt_) };
  };

  const dLo = -tHi - 5.0, dHi = aEnd - tLo + 5.0;
  const first = run(dt, tol, lam, null, null, dLo, dHi, 0, 0.75);
  let total = first.total, pd: Float64Array = first.pd;
  let fineUsed = false;
  if (refine) {
    const pd1 = Float64Array.from(pd);
    const p2: Fn = (x) => interp1(x, t, pd1), b2: Fn = () => 1.0;
    let mn = Infinity, mx = -Infinity; for (const v of pd1) { if (v < mn) mn = v; if (v > mx) mx = v; }
    const r2 = run(0.05, 0.15, lam2, p2, b2, mn - 1.6, mx + 1.6, 0.75, 1.0);
    if (r2.total > total - 600.0) { pd = r2.pd; total = r2.total; fineUsed = true; }
  }
  pd = smoothPath(t, pd, smooth);
  let [kt, ka] = pathToKnots(t, pd);
  let [ckT, ckA] = pathToKnots(t, smoothPath(t, pd, CHECK_HALF));
  const ta = tab.map((n) => n.start);
  const tm = ta.map((x) => interp1(x, kt, ka));
  const prs = matchPairs(tab, tm, heard, TOL_CONFIRM);
  if (prs.length) {
    let lo = Infinity, hi = -Infinity;
    for (const [i] of prs) { if (ta[i] < lo) lo = ta[i]; if (ta[i] > hi) hi = ta[i]; }
    lo -= EDGE_KEEP; hi += EDGE_KEEP;
    if (hi - lo >= 20.0) {
      const kk = kt.map((x, i) => (x >= lo && x <= hi ? i : -1)).filter((i) => i >= 0);
      if (kk.length >= 3) { kt = kk.map((i) => kt[i]); ka = kk.map((i) => ka[i]); }
      const kc = ckT.map((x, i) => (x >= lo && x <= hi ? i : -1)).filter((i) => i >= 0);
      if (kc.length >= 3) { ckT = kc.map((i) => ckT[i]); ckA = kc.map((i) => ckA[i]); }
    }
  }
  const [rFit, oFit] = kt.length < 3 ? [1.0, kt.length ? ka[0] - kt[0] : 0.0] : fitLine(kt, ka);
  let ext: number;
  if (ratioOk) ext = clip(aDur! / tabTotal!, 0.9, 1.15);
  else ext = kt[kt.length - 1] - kt[0] >= 100 ? clip(rFit, 0.97, 1.03) : 1.0;
  return {
    map: kt.map((x, i) => [roundTo(x, 3), roundTo(ka[i], 3)]), ext_ratio: roundTo(ext, 5), score: total, events: K, matched: prs.length,
    ratio: roundTo(rFit, 5), offset: roundTo(oFit, 3), path_t: t, path_d: pd, cover: heard.cover,
    check_map: ckT.map((x, i) => [roundTo(x, 3), roundTo(ckA[i], 3)]), fine_used: fineUsed,
  };
}

/** tab seconds -> audio seconds; check=true uses the stiff map the confirmation judges */
export function warp(res: { map: [number, number][]; check_map?: [number, number][]; ext_ratio?: number; ratio?: number }, t: ArrayLike<number>, check = false): Float64Array {
  const m = check && res.check_map ? res.check_map : res.map;
  const kt = m.map((p) => p[0]), ka = m.map((p) => p[1]);
  const er = res.ext_ratio ?? res.ratio ?? 1.0;
  return Float64Array.from(t as ArrayLike<number>, (x) => warpKnots(kt, ka, x, er));
}

// ------------------------------------------------------------------ confirmation
export interface Section { start: number; end: number; tab_notes: number; share: number | null; chance: number | null; status: "confirmed" | "unconfirmed" | "unchecked" }

export function confirm(tab: AlignNote[], tmap: ArrayLike<number>, heard: Heard, win = 30.0, minNotes = 4, tol = TOL_CONFIRM, relMargin = 0.15, floor = 0.25, dur?: number): { rows: Section[]; matched: Uint8Array } {
  const N = tab.length;
  const [c0, c1] = heard.cover;
  const matched = new Uint8Array(N);
  for (const [i] of matchPairs(tab, tmap, heard, tol)) matched[i] = 1;
  const rng = new NumpyRng(12345);
  const chance = new Float64Array(N);
  for (let s = 0; s < 8; s++) {
    const perm = rng.permutation(heard.length);
    const hs = new Heard(Float64Array.from(heard.on), Int32Array.from(perm, (p) => heard.pitch[p]), heard.cover);
    const m = new Uint8Array(N);
    for (const [i] of matchPairs(tab, tmap, hs, tol)) m[i] = 1;
    for (let i = 0; i < N; i++) chance[i] += m[i];
  }
  for (let i = 0; i < N; i++) chance[i] /= 8;
  let tmax = 0, tmin = 0;
  if (N) { tmax = -Infinity; tmin = Infinity; for (let i = 0; i < N; i++) { if (tmap[i] > tmax) tmax = tmap[i]; if (tmap[i] < tmin) tmin = tmap[i]; } }
  let hi = Math.max(tmax, c1);
  if (dur) hi = dur;
  const w0 = Math.floor(Math.min(tmin, c0) / win) * win;
  let w = Math.max(0.0, w0);
  const rows: Section[] = [];
  const lim = dur ? dur : 1e12;
  while (w < hi) {
    const a = w, b = w + win;
    let nAll = 0, n = 0, ms = 0, cs = 0;
    for (let i = 0; i < N; i++) {
      const x = tmap[i];
      if (x >= a && x < b && x < lim) {
        nAll++;
        if (x >= c0 && x <= c1) { n++; ms += matched[i]; cs += chance[i]; }
      }
    }
    if (nAll >= minNotes || n >= minNotes) {
      if (n >= minNotes) {
        const share = ms / n, ch = cs / n;
        const ok = share >= Math.max(floor, ch + relMargin);
        rows.push({ start: roundTo(a, 1), end: roundTo(b, 1), tab_notes: n, share: roundTo(share, 3), chance: roundTo(ch, 3), status: ok ? "confirmed" : "unconfirmed" });
      } else rows.push({ start: roundTo(a, 1), end: roundTo(b, 1), tab_notes: nAll, share: null, chance: null, status: "unchecked" });
    }
    w += win;
  }
  return { rows, matched };
}

export function summarizeConfirmation(rows: Section[]) {
  const chk = rows.filter((r) => r.status !== "unchecked");
  const nconf = chk.filter((r) => r.status === "confirmed").length;
  const tot = rows.reduce((s, r) => s + r.tab_notes, 0);
  const confNotes = rows.filter((r) => r.status === "confirmed").reduce((s, r) => s + r.tab_notes, 0);
  return {
    windows_checked: chk.length, windows_confirmed: nconf, windows_unchecked: rows.length - chk.length,
    confirmed_fraction_checked: roundTo(chk.length ? nconf / chk.length : 0.0, 3), confidence: roundTo(tot ? confNotes / tot : 0.0, 2),
  };
}
