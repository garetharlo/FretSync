// The few numpy / Python behaviours the port must reproduce exactly.

/** Python round(x) / np.round(x): halves go to the even neighbour */
export function pyRound(x: number): number {
  const r = Math.round(x);
  if (Math.abs(x % 1) === 0.5) return 2 * Math.round(x / 2);
  return r;
}

/** Python round(x, nd) (correctly rounded on the exact binary value) */
export function roundTo(x: number, nd: number): number {
  if (!Number.isFinite(x) || Math.abs(x) >= 1e21) return x;
  // an exact tie (e.g. 0.3125 to 3 places) goes to the even last digit, as Python does; toFixed would round it up
  const long = Math.abs(x).toFixed(nd + 30);
  const dot = long.indexOf(".");
  const rest = long.slice(dot + 1 + nd);
  let v: number;
  if (rest[0] === "5" && /^50*$/.test(rest)) {
    const lower = long.slice(0, dot + 1 + nd);                 // truncated
    const lastDigit = Number(lower[lower.length - 1] === "." ? lower[lower.length - 2] : lower[lower.length - 1]);
    const lo = parseFloat(lower), step = Math.pow(10, -nd);
    v = lastDigit % 2 === 0 ? lo : parseFloat((lo + step).toFixed(nd));
    if (x < 0) v = -v;
  } else v = parseFloat(x.toFixed(nd));
  return v === 0 ? 0 : v;
}

/** np.searchsorted(a, v, side) on an ascending array */
export function searchsorted(a: ArrayLike<number>, v: number, side: "left" | "right" = "left"): number {
  let lo = 0, hi = a.length;
  if (side === "left") { while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < v) lo = m + 1; else hi = m; } }
  else { while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] <= v) lo = m + 1; else hi = m; } }
  return lo;
}

/** np.interp(x, xp, fp) for one value (xp ascending) */
export function interp1(x: number, xp: ArrayLike<number>, fp: ArrayLike<number>): number {
  const n = xp.length;
  if (n === 1) return fp[0];
  if (x < xp[0]) return fp[0];
  if (x > xp[n - 1]) return fp[n - 1];
  if (x === xp[n - 1]) return fp[n - 1];
  const j = searchsorted(xp, x, "right") - 1;   // xp[j] <= x < xp[j+1]
  if (x === xp[j]) return fp[j];
  const slope = (fp[j + 1] - fp[j]) / (xp[j + 1] - xp[j]);
  let r = slope * (x - xp[j]) + fp[j];
  if (Number.isNaN(r)) {
    r = slope * (x - xp[j + 1]) + fp[j + 1];
    if (Number.isNaN(r) && fp[j] === fp[j + 1]) r = fp[j];
  }
  return r;
}

export function median(a: ArrayLike<number>, lo: number, hi: number): number {
  const s = Array.prototype.slice.call(a, lo, hi) as number[];
  s.sort((x, y) => x - y);
  const n = s.length;
  if (!n) return NaN;
  return n & 1 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2;
}

export function clip(x: number, lo: number, hi: number): number { return x < lo ? lo : x > hi ? hi : x; }

/** least-squares straight line y = r x + o (np.linalg.lstsq on [x, 1]) */
export function fitLine(x: ArrayLike<number>, y: ArrayLike<number>): [number, number] {
  const n = x.length;
  let mx = 0, my = 0;
  for (let i = 0; i < n; i++) { mx += x[i]; my += y[i]; }
  mx /= n; my /= n;
  let sxx = 0, sxy = 0;
  for (let i = 0; i < n; i++) { const dx = x[i] - mx; sxx += dx * dx; sxy += dx * (y[i] - my); }
  const r = sxy / sxx;
  return [r, my - r * mx];
}

// ---------------------------------------------------------------- numpy.random.default_rng(seed).permutation(n)
// SeedSequence -> PCG64 (XSL-RR 128/64) -> Generator.shuffle (Fisher-Yates with random_interval), as numpy 2.x.
const M32 = 0xffffffff;
function mul32(a: number, b: number): number { return Math.imul(a, b) >>> 0; }

export function seedSequenceState64(seed: number, nWords64: number): bigint[] {
  const INIT_A = 0x43b0d7e5, MULT_A = 0x931e8875, INIT_B = 0x8b51f9dd, MULT_B = 0x58f38ded;
  const MIX_MULT_L = 0xca01f9dd, MIX_MULT_R = 0x4973f715, XSHIFT = 16;
  // entropy -> uint32 words
  const ent: number[] = [];
  let s = BigInt(seed);
  if (s === 0n) ent.push(0);
  while (s > 0n) { ent.push(Number(s & 0xffffffffn)); s >>= 32n; }
  let hc = INIT_A;
  const hashmix = (v: number) => {
    v = (v ^ hc) >>> 0; hc = mul32(hc, MULT_A); v = mul32(v, hc); v = (v ^ (v >>> XSHIFT)) >>> 0; return v;
  };
  const mix = (x: number, y: number) => { let r = (mul32(MIX_MULT_L, x) - mul32(MIX_MULT_R, y)) >>> 0; r = (r ^ (r >>> XSHIFT)) >>> 0; return r; };
  const pool = [0, 0, 0, 0];
  for (let i = 0; i < 4; i++) pool[i] = hashmix(i < ent.length ? ent[i] : 0);
  for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) if (a !== b) pool[b] = mix(pool[b], hashmix(pool[a]));
  for (let a = 4; a < ent.length; a++) for (let b = 0; b < 4; b++) pool[b] = mix(pool[b], hashmix(ent[a]));
  let hb = INIT_B;
  const w32: number[] = [];
  for (let i = 0; i < nWords64 * 2; i++) {
    let v = pool[i % 4];
    v = (v ^ hb) >>> 0; hb = mul32(hb, MULT_B); v = mul32(v, hb); v = (v ^ (v >>> XSHIFT)) >>> 0;
    w32.push(v);
  }
  const out: bigint[] = [];
  for (let i = 0; i < nWords64; i++) out.push(BigInt(w32[2 * i]) | (BigInt(w32[2 * i + 1]) << 32n));
  return out;
}

const MASK64 = (1n << 64n) - 1n, MASK128 = (1n << 128n) - 1n;
const PCG_MULT = (2549297995355413924n << 64n) + 4865540595714422341n;

export class NumpyRng {
  state: bigint; inc: bigint;
  private hasU32 = false; private u32 = 0;
  constructor(seed: number) {
    const v = seedSequenceState64(seed, 4);
    const initstate = (v[0] << 64n) | v[1], initseq = (v[2] << 64n) | v[3];
    this.state = 0n; this.inc = ((initseq << 1n) | 1n) & MASK128;
    this.step(); this.state = (this.state + initstate) & MASK128; this.step();
  }
  private step() { this.state = (this.state * PCG_MULT + this.inc) & MASK128; }
  next64(): bigint {
    this.step();
    const s = this.state;
    const x = ((s >> 64n) ^ s) & MASK64, rot = Number(s >> 122n);
    return ((x >> BigInt(rot)) | (x << BigInt((64 - rot) & 63))) & MASK64;
  }
  next32(): number {
    if (this.hasU32) { this.hasU32 = false; return this.u32; }
    const v = this.next64();
    this.hasU32 = true; this.u32 = Number(v >> 32n);
    return Number(v & 0xffffffffn);
  }
  interval(max: number): number {
    if (max === 0) return 0;
    let mask = max;
    mask |= mask >>> 1; mask |= mask >>> 2; mask |= mask >>> 4; mask |= mask >>> 8; mask |= mask >>> 16;
    mask >>>= 0;
    if (max <= M32) { let v: number; do { v = (this.next32() & mask) >>> 0; } while (v > max); return v; }
    throw new Error("interval too large");
  }
  permutation(n: number): Int32Array {
    const a = new Int32Array(n);
    for (let i = 0; i < n; i++) a[i] = i;
    for (let i = n - 1; i >= 1; i--) { const j = this.interval(i); const t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
}
