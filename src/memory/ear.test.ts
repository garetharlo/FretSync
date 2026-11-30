import {describe, expect, it} from 'vitest';
import {DEFAULT_SETTINGS, soundingTuning} from '../app/settings';
import {CHORDS, mod} from '../theory/music';
import {answerPage, earQuestion, EAR_LEVELS, semitonesBetween, type EarLevel} from './ear';
import {memoryNeck} from './game';

function seeded(seed: number) {
  let state = seed >>> 0 || 1;
  return () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
}

const setups = [
  {name: 'standard', settings: DEFAULT_SETTINGS},
  {name: 'drop D with capo 2', settings: {...DEFAULT_SETTINGS, tuningName: 'Drop D', capo: 2}},
  {name: 'standard with capo 12', settings: {...DEFAULT_SETTINGS, capo: 12}},
];
const levels = Object.keys(EAR_LEVELS) as EarLevel[];

describe.each(setups)('ear training, $name', ({settings}) => {
  const board = memoryNeck(settings);
  const tuning = soundingTuning(settings);
  const onBoard = (spot: {string: number; fret: number; midi: number}) =>
    board.some(other => other.string === spot.string && other.fret === spot.fret && other.midi === spot.midi);

  it.each(levels)('intervals on %s: played notes match the answer and sit on the board', level => {
    const random = seeded(7);
    for (let i = 0; i < 300; i++) {
      const q = earQuestion('interval', level, board, tuning, settings.capo, random)!;
      const [first, second] = q.spots;
      expect(semitonesBetween(first.midi, second.midi)).toBe(Number(q.answer));
      expect(q.events.map(event => event.midi)).toEqual([first.midi, second.midi]);
      expect(q.choices.map(choice => choice.id)).toContain(q.answer);
      expect(q.spots.every(onBoard)).toBe(true);
      if (level !== 'hard') expect(second.midi).toBeGreaterThan(first.midi);
      // The second note stays near the first, so the shape is easy to see.
      expect(Math.abs(second.fret - first.fret)).toBeLessThanOrEqual(4);
    }
  });

  it.each(levels)('chord types on %s: the strummed notes spell the chord named', level => {
    const random = seeded(11);
    for (let i = 0; i < 150; i++) {
      const q = earQuestion('chord', level, board, tuning, settings.capo, random)!;
      expect(q.events.map(event => event.midi)).toEqual(q.spots.map(spot => spot.midi));
      const fromRoot = new Set(q.spots.map(spot => mod(spot.pc - q.root!)));
      const formula = new Set(CHORDS[q.answer].intervals.map(mod));
      // Every note belongs to the chord, the root is there, and so are the notes that decide the type.
      for (const pc of fromRoot) expect(formula.has(pc)).toBe(true);
      for (const pc of formula) if (pc !== 7) expect(fromRoot.has(pc)).toBe(true);
      expect(new Set(q.spots.map(spot => spot.string)).size).toBe(q.spots.length);
      expect(q.spots.every(onBoard)).toBe(true);
      expect(q.choices.map(choice => choice.id)).toContain(q.answer);
      expect(q.choices).toHaveLength({easy: 2, medium: 3, hard: 5}[level]);
      expect(q.spots.length).toBeGreaterThanOrEqual(3);
    }
  });

  it.each(levels)('higher or lower on %s: direction and gap follow the level', level => {
    const random = seeded(3);
    const [low, high] = {easy: [5, 12], medium: [2, 5], hard: [1, 2]}[level];
    const seen = new Set<string>();
    for (let i = 0; i < 300; i++) {
      const q = earQuestion('direction', level, board, tuning, settings.capo, random)!;
      const [a, b] = q.events.map(event => event.midi);
      const gap = Math.abs(b - a);
      seen.add(q.answer);
      if (q.answer === 'same') expect(gap).toBe(0);
      else {
        expect(Math.sign(b - a)).toBe(q.answer === 'up' ? 1 : -1);
        expect(gap).toBeGreaterThanOrEqual(low);
        expect(gap).toBeLessThanOrEqual(high);
      }
      expect(q.spots.every(onBoard)).toBe(true);
    }
    expect(seen).toEqual(new Set(['up', 'down', 'same']));
  });
});

describe('odd setups never freeze', () => {
  const odd = [
    {name: 'all six strings the same note', customTuning: [40, 40, 40, 40, 40, 40], capo: 0},
    {name: 'strings tuned high to low', customTuning: [64, 59, 55, 50, 45, 40], capo: 0},
    {name: 'whole-tone gaps, capo 12', customTuning: [40, 42, 44, 46, 48, 50], capo: 12},
    {name: 'lowest and highest allowed notes', customTuning: [28, 28, 88, 88, 28, 88], capo: 12},
  ];
  it.each(odd)('$name: every test answers quickly with a valid question or none', ({customTuning, capo}) => {
    const settings = {...DEFAULT_SETTINGS, tuningName: 'Custom', customTuning, capo};
    const board = memoryNeck(settings);
    const tuning = soundingTuning(settings);
    const started = Date.now();
    for (const mode of ['interval', 'chord', 'direction'] as const) for (const level of levels) {
      const q = earQuestion(mode, level, board, tuning, capo, seeded(1));
      if (!q) continue;
      expect(q.choices.map(choice => choice.id)).toContain(q.answer);
      expect(q.events.map(event => event.midi)).toEqual(
        q.mode === 'direction' && q.answer === 'same' ? [q.spots[0].midi, q.spots[0].midi] : q.spots.map(spot => spot.midi));
    }
    expect(Date.now() - started).toBeLessThan(5000);
  });
});

describe('phone fret page after an answer', () => {
  const spot = (fret: number) => ({string: 0, fret, midi: 40 + fret, name: 'E', pc: 4});
  it('opens the page holding most of the played notes', () => {
    expect(answerPage([spot(0), spot(7), spot(8)], 6)).toBe(1);
    expect(answerPage([spot(2), spot(3), spot(9)], 6)).toBe(0);
  });
  it('follows the first note on a tie', () => {
    expect(answerPage([spot(8), spot(3)], 6)).toBe(1);
    expect(answerPage([spot(3), spot(8)], 6)).toBe(0);
  });
  it('two-note questions never straddle the phone page split', () => {
    const board = memoryNeck(DEFAULT_SETTINGS);
    const tuning = soundingTuning(DEFAULT_SETTINGS);
    const random = seeded(9);
    for (let i = 0; i < 400; i++) for (const mode of ['interval', 'direction'] as const) {
      const q = earQuestion(mode, 'hard', board, tuning, 0, random)!;
      expect(new Set(q.spots.map(s => s.fret > 6)).size).toBe(1);
    }
  });
});
