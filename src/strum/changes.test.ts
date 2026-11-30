import {describe, expect, it} from 'vitest';
import {renderExerciseAudio, mixMetronomeTick, type GuitarSoundEvent} from '../audio/guitarSynth';
import {OnsetDetector} from './onsets';
import {ChangeCounter} from './changes';

// A short "minute" of 6 seconds after a four-click count-in, as the app plays it with the mic on (no click during the minute).
const RATE = 48000, BEAT = 60 / 70, LEAD = .4, START = LEAD + 4 * BEAT, END = START + 6;
const COUNT_IN = [0, 1, 2, 3].map(beat => LEAD + beat * BEAT);
const A = [45, 52, 57, 61, 64], D = [50, 57, 62, 66];

/** Strums alternate between A and D. `delay` is the speaker-to-mic delay; `rattle` adds a second hit just after some strums. */
function take(strums: number[], {delay = 0, rattle = [] as number[], clicks = true, gain = .5} = {}) {
  const samples = new Float32Array(Math.ceil((END + 2) * RATE));
  const events: GuitarSoundEvent[] = [];
  strums.forEach((at, n) => {
    const chord = n % 2 ? D : A;
    chord.forEach((midi, i) => events.push({midi, at: delay + at + i * .008, duration: 1.2, gain}));
    if (rattle.includes(n)) chord.forEach((midi, i) => events.push({midi, at: delay + at + .14 + i * .006, duration: .8, gain: gain * .8}));
  });
  renderExerciseAudio(samples, RATE, events, 440);
  if (clicks) for (const at of COUNT_IN) mixMetronomeTick(samples, RATE, {midi: 84, at: delay + at, duration: .075, tone: 'tick', gain: .39}, 440);
  return samples;
}

/** Feed the take in 512-sample pieces as the worklet does; returns the live counts at each second and the final count. */
function count(samples: Float32Array, fallbackDelay = 0) {
  const detector = new OnsetDetector(RATE), counter = new ChangeCounter(COUNT_IN, START, END, fallbackDelay);
  const live: number[] = [];
  for (let start = 0; start < samples.length; start += 512) {
    const now = (start + 512) / RATE;
    for (const onset of detector.push(samples.subarray(start, start + 512), start / RATE)) counter.hear(onset);
    if (Math.floor(now) !== Math.floor(now - 512 / RATE)) live.push(counter.count(now));
  }
  return {final: counter.count(Infinity), live, calibration: counter.calibration};
}

const every = (gap: number, from = START + .05) => Array.from({length: Math.floor((END - from) / gap) + 1}, (_, i) => from + i * gap).filter(t => t < END);

describe('counting one-minute chord changes from the microphone', () => {
  it('counts one change per strum and ignores the count-in clicks', () => {
    const strums = every(.9);
    const {final, calibration} = count(take(strums));
    expect(calibration?.heardClicks).toBe(true);
    expect(final).toBe(strums.length);
  });

  it('counts fast changes (three a second)', () => {
    const strums = every(1 / 3);
    expect(count(take(strums)).final).toBe(strums.length);
  });

  it('a strum that rattles or is played in two halves counts once', () => {
    const strums = every(1);
    expect(count(take(strums, {rattle: [1, 3, 4]})).final).toBe(strums.length);
  });

  it('strums before the minute starts or after it ends are not counted', () => {
    const strums = [START - .5, ...every(1), END + .3, END + .9];
    expect(count(take(strums)).final).toBe(strums.length - 3);
  });

  it('counts a first strum played a little ahead of the beat', () => {
    const strums = [START - .1, ...every(1, START + .9)];
    expect(count(take(strums, {delay: .05})).final).toBe(strums.length);
  });

  it('allows for the delay between speaker and microphone', () => {
    const strums = every(.8, START + .02);
    const {final, calibration} = count(take(strums, {delay: .15}));
    expect(calibration?.delay).toBeCloseTo(.15, 1);
    expect(final).toBe(strums.length);
  });

  it('uses the device delay figure when the clicks are not heard (headphones)', () => {
    const strums = every(.8, START + .02);
    const {final, calibration} = count(take(strums, {delay: .1, clicks: false}), .1);
    expect(calibration?.heardClicks).toBe(false);
    expect(final).toBe(strums.length);
  });

  it('counts gentle strums', () => {
    const strums = every(.9);
    expect(count(take(strums, {gain: .15})).final).toBe(strums.length);
  });

  it('the live count only goes up while playing', () => {
    const {live, final} = count(take(every(.7)));
    for (let i = 1; i < live.length; i++) expect(live[i]).toBeGreaterThanOrEqual(live[i - 1]);
    expect(live.at(-1)).toBe(final);
  });

  it('silence counts nothing', () => {
    expect(count(take([])).final).toBe(0);
  });
});
