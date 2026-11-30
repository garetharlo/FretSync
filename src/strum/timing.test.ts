import {describe, expect, it} from 'vitest';
import {renderExerciseAudio, mixMetronomeTick, type GuitarSoundEvent} from '../audio/guitarSynth';
import {OnsetDetector, type Onset} from './onsets';
import {calibrate, formatError, StrumScorer, summarise, verdict, type StrumResult} from './timing';

// The take starts LEAD seconds after the microphone opens, as it does in the app.
const RATE = 48000, BPM = 90, EIGHTH = 60 / BPM / 2, LEAD = .4, INTRO = LEAD + 4 * 60 / BPM;
const A_CHORD = [45, 52, 57, 61, 64];
const PATTERN = 'd.du.udu';
const COUNT_IN = [0, 1, 2, 3].map(beat => LEAD + beat * 60 / BPM);
const BEATS = [0, 1, 2, 3, 4, 5, 6, 7].map(beat => INTRO + beat * 60 / BPM);

function rng(seed: number) { let s = seed >>> 0 || 1; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }

/** Two bars of the pattern: the strums that should be played, in seconds from the start of the take. */
const expected = [0, 1].flatMap(bar => [...PATTERN].flatMap((c, i) => c === '.' ? [] : [{index: bar * 8 + i, time: INTRO + (bar * 8 + i) * EIGHTH, dir: c}]));

interface Take {late?: Record<number, number>; missing?: number[]; clicks?: boolean; delay?: number; noise?: number; gain?: Record<number, number>}
/** What the microphone hears: the player's strums (with mistakes), maybe the app's clicks, all arriving `delay` seconds late. */
function take({late = {}, missing = [], clicks = true, delay = 0, noise = 0, gain = {}}: Take) {
  const samples = new Float32Array(Math.ceil((INTRO + 16 * EIGHTH + 1.5) * RATE));
  const events: GuitarSoundEvent[] = [];
  for (const strum of expected) {
    if (missing.includes(strum.index)) continue;
    const notes = strum.dir === 'd' ? A_CHORD : [...A_CHORD].reverse().slice(0, 3);
    notes.forEach((midi, i) => events.push({midi, at: delay + strum.time + (late[strum.index] ?? 0) + i * .005, duration: .8, gain: gain[strum.index] ?? (strum.dir === 'd' ? .55 : .4)}));
  }
  renderExerciseAudio(samples, RATE, events, 440);
  if (clicks) for (const at of [...COUNT_IN, ...BEATS]) mixMetronomeTick(samples, RATE, {midi: 84, at: delay + at, duration: .075, tone: 'tick', gain: .39}, 440);
  const random = rng(5);
  if (noise) for (let i = 0; i < samples.length; i++) samples[i] += (random() * 2 - 1) * noise;
  return samples;
}

/** Run a take through the detector piece by piece, as the audio worklet delivers it, scoring as it goes. */
function listen(samples: Float32Array, fallbackDelay = 0) {
  const detector = new OnsetDetector(RATE), scorer = new StrumScorer();
  scorer.addStrums(expected);
  scorer.addClicks(BEATS);
  const results: StrumResult[] = [];
  // 512-sample pieces as the worklet sends them; the scorer only learns of a piece once all of it has arrived.
  // Passing a piece from the audio thread to the page takes a little longer again (about 15 ms here).
  const inFlight: {onset: Onset; at: number}[] = [];
  for (let start = 0; start < samples.length; start += 512) {
    const now = (start + 512) / RATE;
    for (const onset of detector.push(samples.subarray(start, start + 512), start / RATE)) inFlight.push({onset, at: now + .015});
    while (inFlight.length && inFlight[0].at <= now) scorer.hear(inFlight.shift()!.onset);
    if (!scorer.calibration && now > INTRO + .36) scorer.calibration = calibrate(COUNT_IN, scorer.heard, fallbackDelay);
    results.push(...scorer.settle(now));
  }
  inFlight.forEach(({onset}) => scorer.hear(onset));
  results.push(...scorer.settle(Infinity));
  return {results, calibration: scorer.calibration!};
}

const notOnTime = (results: StrumResult[], except: number[] = []) =>
  results.filter(r => !except.includes(r.index) && r.verdict !== 'on').map(r => `${r.index} ${r.verdict} ${r.error === null ? '' : formatError(r.error)}`);

describe('strum timing from the microphone', () => {
  it('a perfect take is on time everywhere', () => {
    const {results, calibration} = listen(take({}));
    expect(calibration.heardClicks).toBe(true);
    expect(results).toHaveLength(expected.length);
    expect(notOnTime(results)).toEqual([]);
  });

  it('measures a strum played 80 ms late and one 40 ms early', () => {
    const {results} = listen(take({late: {5: .08, 11: -.04}}));
    const late = results.find(r => r.index === 5)!, early = results.find(r => r.index === 11)!;
    expect(late.verdict).toBe('late');
    expect(late.error!).toBeGreaterThan(.065);
    expect(late.error!).toBeLessThan(.095);
    expect(early.verdict).toBe('early');
    expect(early.error!).toBeGreaterThan(-.055);
    expect(early.error!).toBeLessThan(-.025);
    expect(notOnTime(results, [5, 11])).toEqual([]);
  });

  it('a missed strum on the beat is not covered up by the click', () => {
    // Strum 0 and strum 8 fall on beat 1, exactly where the click sounds.
    const {results} = listen(take({missing: [0, 8, 6]}));
    for (const index of [0, 6, 8]) expect(results.find(r => r.index === index)!.verdict).toBe('missed');
    expect(results.filter(r => r.verdict === 'missed')).toHaveLength(3);
  });

  it('hears a strum 110 ms late, even though it reaches the scorer some time after it happened', () => {
    const {results} = listen(take({late: {5: .11}}));
    const late = results.find(r => r.index === 5)!;
    expect(late.verdict).toBe('late');
    expect(late.error!).toBeGreaterThan(.095);
    expect(notOnTime(results, [5])).toEqual([]);
  });

  it('a gentle strum right on the beat is not mistaken for the click', () => {
    // Strums 2, 6, 8, 10 and 14 fall on beats, with the click; play them softly.
    const {results} = listen(take({gain: {2: .15, 6: .15, 8: .15, 10: .15, 14: .15}}));
    expect(notOnTime(results)).toEqual([]);
  });

  it('allows for the delay from speaker to microphone, measured on the count-in', () => {
    const {results, calibration} = listen(take({delay: .15, late: {3: .08}}));
    expect(calibration.delay).toBeGreaterThan(.13);
    expect(calibration.delay).toBeLessThan(.17);
    expect(results.find(r => r.index === 3)!.verdict).toBe('late');
    expect(notOnTime(results, [3])).toEqual([]);
  });

  it('with headphones (no clicks heard) it uses the delay the browser reports', () => {
    const {results, calibration} = listen(take({clicks: false, delay: .05}), .05);
    expect(calibration.heardClicks).toBe(false);
    expect(calibration.delay).toBe(.05);
    expect(notOnTime(results)).toEqual([]);
  });

  // Noise at .02 is about 17 dB below the guitar. Louder (.03, 14 dB) starts losing quiet up-strums.
  it('copes with steady room noise about 17 dB below the guitar', () => {
    const {results} = listen(take({noise: .02, late: {5: .08}}));
    expect(results.find(r => r.index === 5)!.verdict).toBe('late');
    expect(notOnTime(results, [5])).toEqual([]);
  });

  it('silence scores every strum as missed and hears nothing', () => {
    const {results, calibration} = listen(new Float32Array(RATE * 6), .02);
    expect(calibration.heardClicks).toBe(false);
    expect(results.every(r => r.verdict === 'missed')).toBe(true);
  });

  it('words and numbers for the strip', () => {
    expect(verdict(null)).toBe('missed');
    expect(verdict(.02)).toBe('on');
    expect(verdict(-.05)).toBe('early');
    expect(verdict(.05)).toBe('late');
    expect(formatError(.078)).toBe('+78');
    expect(formatError(-.042)).toBe('−42');
    const summary = summarise([{index: 0, time: 0, error: .01, verdict: 'on'}, {index: 1, time: 1, error: null, verdict: 'missed'}, {index: 2, time: 2, error: .07, verdict: 'late'}]);
    expect(summary).toMatchObject({played: 3, onTime: 1, late: 1, missed: 1, early: 0});
    expect(summary.average).toBeCloseTo(.04);
  });
});

describe('a long loop', () => {
  it('keeps scoring correctly and does not keep growing', () => {
    const scorer = new StrumScorer();
    scorer.calibration = {delay: .02, heardClicks: false};
    const results: StrumResult[] = [];
    for (let pass = 0; pass < 500; pass++) {
      const strums = [0, 1, 2, 3].map(i => ({index: i, time: pass + i * .25}));
      scorer.addStrums(strums);
      scorer.addClicks([pass]);
      for (const strum of strums) if (strum.index !== 2) scorer.hear({time: strum.time + .02 + (strum.index === 3 ? .07 : 0), strength: 50});
      results.push(...scorer.settle(pass + 1));
    }
    results.push(...scorer.settle(Infinity));
    expect(results).toHaveLength(2000);
    expect(results.filter(r => r.index === 0 || r.index === 1).every(r => r.verdict === 'on')).toBe(true);
    expect(results.filter(r => r.index === 2).every(r => r.verdict === 'missed')).toBe(true);
    expect(results.filter(r => r.index === 3).every(r => r.verdict === 'late')).toBe(true);
    const inside = scorer as unknown as {strums: unknown[]; clicks: unknown[]; heard: unknown[]};
    expect(inside.strums.length).toBeLessThan(10);
    expect(inside.clicks.length).toBeLessThan(10);
    expect(inside.heard.length).toBeLessThan(10);
  });
});
