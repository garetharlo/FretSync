// FretSync line-up engine: a Guitar Pro tab's notes lined up with a recording, in the browser (no server, no Python).
// TypeScript port of the laptop tools' audio-only path (tabs/tab_to_notes.py with --audio-method notes and no heard
// notes): align.audio_heard_notes -> notes_align.anchor_align -> the time map -> notes_align.confirm.
// Pure computation, no DOM: runs in a Web Worker or in Node.
import { mergeTies, type RawTabNote } from "./mergeTies";
import { roundTo } from "./numpyish";
import { anchorAlign, confirm, Heard, summarizeConfirmation, warp, type AlignNote, type Section } from "./notesAlign";
import { resample } from "./resample";
import { audioHeardNotes, SR } from "./salience";

export { mergeTies } from "./mergeTies";
export { resample } from "./resample";

export interface TabNote { start: number; duration: number; midi: number; string: number; fret: number; technique?: string[]; bend?: number }
/** a note heard in the recording by a note finder (e.g. Basic Pitch), recording seconds; only start and pitch are used */
export interface HeardNote { start: number; midi: number }
export interface LineUpInput {
  tabNotes: TabNote[]; tabTotalSeconds: number; audio: Float32Array; sampleRate: number;
  /** optional notes heard in the recording (tab_to_notes.py --heard). With 20 or more, they replace the rough audio
   *  peaks and the check counts as independent (no 0.5 cap); with fewer, the audio-only path is used, as in the Python. */
  heard?: HeardNote[];
  /** recording seconds the heard notes were listened over (the file's `covers`); default the whole recording */
  heardCover?: [number, number];
}
export interface LineUpSection { start: number; end: number; tabNotes: number; share: number | null; chance: number | null; status: string }
export interface LineUpResult {
  knots: [number, number][];
  extRatio: number;
  notes: TabNote[];
  confidence: number;
  sections: LineUpSection[];
  unconfirmed: [number, number][];
  /** stretches with no heard notes at all (only possible with a heardCover shorter than the recording) */
  unchecked: [number, number][];
  method: "heard notes" | "rough notes read from the audio";
  fit: { ratio: number; offset: number };
  warnings: string[];
  stats: { tabNotes: number; tiesMerged: number; kept: number; dropped: number; heardNotes: number; events: number; matched: number; score: number; finePass: boolean; seconds: number };
}

/** the audio-only line-up is only weakly checked: the Python caps its confidence at UNCHECKED_CAP + 0.1 */
export const UNCHECKED_CAP = 0.4;

function mergeAdjacent(rows: Section[], status: string): [number, number][] {
  const out: [number, number][] = [];
  for (const r of rows) {
    if (r.status !== status) continue;
    if (out.length && Math.abs(out[out.length - 1][1] - r.start) < 1e-6) out[out.length - 1][1] = r.end;
    else out.push([r.start, r.end]);
  }
  return out;
}

const fmt = (x: number) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, "0")}`;

/**
 * Line the tab up with the recording.
 * tabNotes: the tab's notes in tab seconds (raw from the Guitar Pro reader is fine: ties are merged and dead notes
 * dropped here, exactly as tab_to_notes.py does; already-merged notes pass through unchanged).
 * audio: mono samples at sampleRate (any rate; resampled to 22,050 Hz inside).
 * onProgress: called with 0..1 as the work goes on.
 * Throws when the method cannot run (fewer than 3 tab events, or fewer than 20 rough notes heard in the recording:
 * there the Python falls back to its chroma/DTW aligner, which is not part of this port).
 */
export function lineUp(input: LineUpInput, onProgress?: (fraction: number) => void): LineUpResult {
  const t0 = Date.now();
  const report = (f: number) => { if (onProgress) onProgress(Math.max(0, Math.min(1, f))); };
  report(0);
  const { notes, ties } = mergeTies(input.tabNotes as RawTabNote[]);
  const dur = input.audio.length / input.sampleRate;
  // heard notes given (tab_to_notes.py --heard, as notes_align.heard_from_json reads a {start, midi} file): fewer than 20 are ignored
  let heard: Heard | null = null;
  if (input.heard) {
    const cv = input.heardCover ?? [0, dur];
    const h = new Heard(input.heard.map((n) => n.start), input.heard.map((n) => Math.trunc(n.midi)), [cv[0], cv[1]], "heard notes");
    if (h.length >= 20) heard = h;
  }
  const heardIsAudio = heard === null;
  if (heard === null) {
    // (the 22,050 Hz copy is only referenced inside audioHeardNotes, so it can be freed as soon as the notes are read)
    heard = audioHeardNotes(input.sampleRate === SR ? input.audio : resample(input.audio, input.sampleRate, SR), (f) => report(0.04 + 0.36 * f));
    if (heard.length < 20) throw new Error(`too few notes heard in the recording to line the tab up (${heard.length})`);
  }
  report(0.42);
  const res = anchorAlign(notes as AlignNote[], heard, {
    aEnd: Math.max(dur, heard.cover[1]) + 1.0, aDur: dur, tabTotal: input.tabTotalSeconds,
    onProgress: (f) => report(0.42 + 0.5 * f),
  });
  report(0.92);
  const st = notes.map((n) => n.start), en = notes.map((n) => n.start + n.duration);
  const ast = warp(res, st), aen = warp(res, en);
  const outn: TabNote[] = [];
  for (let i = 0; i < notes.length; i++) {
    const n = notes[i], s = ast[i];
    if (s < 0 || s >= dur) continue;
    const e = Math.min(aen[i], dur);
    const rec: TabNote = { start: roundTo(s, 3), duration: roundTo(Math.max(0.03, e - s), 3), midi: Math.trunc(n.midi), string: Math.trunc(n.string), fret: Math.trunc(n.fret) };
    const tech = (n.technique ?? []).filter((t) => t !== "tie" && t !== "dead");
    if (tech.length) rec.technique = tech;
    if (n.bend) rec.bend = n.bend;
    outn.push(rec);
  }
  const order = outn.map((r, i) => ({ r, i })).sort((a, b) => a.r.start - b.r.start || b.r.string - a.r.string || a.i - b.i);
  const sortedNotes = order.map((x) => x.r);
  // ---- the honest check (against the heard notes; with rough audio peaks it is a weak one)
  const placedT = warp(res, st, true);
  const placed: AlignNote[] = notes.map((n, i) => ({ start: placedT[i], midi: Math.trunc(n.midi), bend: n.bend ?? null, technique: n.technique ?? [] }));
  const { rows } = confirm(placed, placedT, heard, 30.0, 4, 0.15, 0.15, 0.25, dur);
  const csum = summarizeConfirmation(rows);
  // rough peaks from the same audio are a weak check: capped as the Python caps it; independent heard notes are not capped
  const confidence = heardIsAudio ? roundTo(Math.min(csum.confidence, UNCHECKED_CAP + 0.1), 2) : csum.confidence;
  const unconf = mergeAdjacent(rows, "unconfirmed"), unchecked = mergeAdjacent(rows, "unchecked");
  const warnings: string[] = [];
  if (!res.fine_used) warnings.push("The fine pass of the search did not fit; the coarse result was kept.");
  if (heardIsAudio) warnings.push("No machine-heard notes exist for this recording: the line-up rests on the audio alone and is only weakly checked.");
  if (unchecked.length) warnings.push("Not checked (no heard notes): " + unchecked.map(([a, b]) => `${fmt(a)}-${fmt(b)}`).join(", "));
  if (unconf.length) warnings.push("Timing not confirmed: " + unconf.map(([a, b]) => `${fmt(a)}-${fmt(b)}`).join(", "));
  if (confidence < 0.3) warnings.push("Confidence is low; check by ear.");
  report(1);
  return {
    knots: res.map, extRatio: res.ext_ratio, notes: sortedNotes, confidence,
    sections: rows.map((r) => ({ start: r.start, end: r.end, tabNotes: r.tab_notes, share: r.share, chance: r.chance, status: r.status })),
    unconfirmed: unconf, unchecked, method: heardIsAudio ? "rough notes read from the audio" : "heard notes", fit: { ratio: res.ratio, offset: res.offset }, warnings,
    stats: { tabNotes: notes.length, tiesMerged: ties, kept: sortedNotes.length, dropped: notes.length - sortedNotes.length, heardNotes: heard.length, events: res.events, matched: res.matched, score: res.score, finePass: res.fine_used, seconds: (Date.now() - t0) / 1000 },
  };
}
