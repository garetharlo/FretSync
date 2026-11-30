import {CHORDS, KEYS, mod, pitchClass} from '../theory/music';
import {voicings} from '../theory/voicings';
import type {GuitarSoundEvent} from '../audio/guitarSynth';
import {PHONE_FRET_LIMIT} from './board';
import {positionKey, soundPositions, type Spot} from './game';

export const EAR_MODES = {interval: 'Intervals', chord: 'Chord types', direction: 'Higher or lower'} as const;
export type EarMode = keyof typeof EAR_MODES;
export const EAR_LEVELS = {easy: 'Easy', medium: 'Medium', hard: 'Hard'} as const;
export type EarLevel = keyof typeof EAR_LEVELS;
export type EarChoice = {id: string; label: string};
export type EarQuestion = {
  mode: EarMode;
  /** Where the played notes sit on the board, in playing order. Shown once the question is answered. */
  spots: Spot[];
  answer: string;
  /** Plain words for the answer, e.g. "Perfect 5th, A to E". */
  explain: string;
  choices: EarChoice[];
  events: GuitarSoundEvent[];
  seconds: number;
  /** Pitch class of the chord root, for chord questions. */
  root?: number;
};

export const INTERVALS: EarChoice[] = [
  {id: '1', label: 'Minor 2nd'}, {id: '2', label: 'Major 2nd'}, {id: '3', label: 'Minor 3rd'},
  {id: '4', label: 'Major 3rd'}, {id: '5', label: 'Perfect 4th'}, {id: '6', label: 'Tritone'},
  {id: '7', label: 'Perfect 5th'}, {id: '8', label: 'Minor 6th'}, {id: '9', label: 'Major 6th'},
  {id: '10', label: 'Minor 7th'}, {id: '11', label: 'Major 7th'}, {id: '12', label: 'Octave'},
];
const INTERVAL_LEVELS: Record<EarLevel, number[]> = {
  easy: [3, 4, 5, 7, 12], medium: [2, 3, 4, 5, 7, 9, 12], hard: INTERVALS.map(choice => Number(choice.id)),
};
export const CHORD_TYPES: EarChoice[] = [
  {id: 'major', label: 'Major'}, {id: 'minor', label: 'Minor'}, {id: 'dominant7', label: 'Dominant 7'},
  {id: 'major7', label: 'Major 7'}, {id: 'minor7', label: 'Minor 7'},
];
const CHORD_LEVELS: Record<EarLevel, number> = {easy: 2, medium: 3, hard: 5};
export const DIRECTIONS: EarChoice[] = [{id: 'up', label: 'Higher'}, {id: 'same', label: 'Same'}, {id: 'down', label: 'Lower'}];
/** Smallest and largest gap in semitones; Same is always possible. */
const DIRECTION_GAPS: Record<EarLevel, [number, number]> = {easy: [5, 12], medium: [2, 5], hard: [1, 2]};

const pick = <T>(items: readonly T[], random: () => number) => items[Math.floor(random() * items.length) % items.length];
const ROOT_NAMES = KEYS.filter((key, i) => KEYS.findIndex(other => pitchClass(other) === pitchClass(key)) === i);

/** The spot for a pitch closest to where the hand already is, so the two notes read as one hand shape. */
function nearest(board: Spot[], midi: number, from: Spot) {
  return soundPositions(board, midi)
    .sort((a, b) => Math.abs(a.fret - from.fret) - Math.abs(b.fret - from.fret) || Math.abs(a.string - from.string) - Math.abs(b.string - from.string))[0];
}

/** Both notes fit one hand position (at most four frets apart), so the shape is easy to see and play. */
// Both also sit on the same phone fret page, so a phone shows both notes after the answer.
const inReach = (a: Spot, b: Spot) => Math.abs(a.fret - b.fret) <= 4 && (a.fret > PHONE_FRET_LIMIT) === (b.fret > PHONE_FRET_LIMIT);

function twoNotes(first: Spot, second: Spot, gap = .8): Pick<EarQuestion, 'events' | 'seconds'> {
  return {events: [{midi: first.midi, at: 0, duration: 1.3}, {midi: second.midi, at: gap, duration: 1.6}], seconds: gap + 2.4};
}

/** Random tries first; if none works (an odd custom tuning), walk every option once; undefined when nothing fits. */
const TRIES = 300;
function search<T>(random: () => T | undefined, every: () => Iterable<T | undefined>): T | undefined {
  for (let i = 0; i < TRIES; i++) {
    const found = random();
    if (found) return found;
  }
  for (const found of every()) if (found) return found;
  return undefined;
}

function intervalAt(board: Spot[], level: EarLevel, first: Spot, semitones: number, falling: boolean): EarQuestion | undefined {
  const pool = INTERVAL_LEVELS[level];
  const second = nearest(board, first.midi + (falling ? -semitones : semitones), first);
  if (!second || !inReach(first, second)) return undefined;
  const label = INTERVALS[semitones - 1].label;
  return {
    mode: 'interval', spots: [first, second], answer: String(semitones),
    explain: `${label}, ${first.name} ${falling ? 'down' : 'up'} to ${second.name}`,
    choices: INTERVALS.filter(choice => pool.includes(Number(choice.id))), ...twoNotes(first, second),
  };
}

function intervalQuestion(board: Spot[], level: EarLevel, random: () => number) {
  const pool = INTERVAL_LEVELS[level];
  const ways = level === 'hard' ? [false, true] : [false];
  return search(
    () => intervalAt(board, level, pick(board, random), pick(pool, random), level === 'hard' && random() < .5),
    function* () {
      for (const first of board) for (const semitones of pool) for (const falling of ways) yield intervalAt(board, level, first, semitones, falling);
    },
  );
}

function chordAt(board: Spot[], tuning: number[], capo: number, level: EarLevel, root: string, type: EarChoice): EarQuestion | undefined {
  const shape = voicings(tuning, capo, root, CHORDS[type.id], 4)[0];
  if (!shape) return undefined;
  const byKey = new Map(board.map(spot => [positionKey(spot), spot]));
  const spots = shape.frets.flatMap((fret, string) => {
    const spot = fret >= 0 ? byKey.get(positionKey({string, fret})) : undefined;
    return spot ? [spot] : [];
  });
  if (spots.length < 3 || spots.length !== shape.frets.filter(fret => fret >= 0).length) return undefined;
  // Strum from the low string up; slower on easy so each note can be heard.
  const strum = level === 'easy' ? .09 : level === 'medium' ? .05 : .03;
  return {
    mode: 'chord', spots, answer: type.id, root: pitchClass(root), explain: `${root} ${type.label.toLowerCase()}`,
    choices: CHORD_TYPES.slice(0, CHORD_LEVELS[level]),
    events: spots.map((spot, i) => ({midi: spot.midi, at: i * strum, duration: 2.4})),
    seconds: spots.length * strum + 3,
  };
}

function chordQuestion(board: Spot[], tuning: number[], capo: number, level: EarLevel, random: () => number) {
  const types = CHORD_TYPES.slice(0, CHORD_LEVELS[level]);
  let tries = 0;
  // Finding a chord shape is the slow part, so the random phase is kept short here.
  return search(
    () => tries++ < 40 ? chordAt(board, tuning, capo, level, pick(ROOT_NAMES, random), pick(types, random)) : undefined,
    function* () {
      for (const root of ROOT_NAMES) for (const type of types) yield chordAt(board, tuning, capo, level, root, type);
    },
  );
}

function directionAt(board: Spot[], first: Spot, way: string, gap: number): EarQuestion | undefined {
  // Same pitch is played twice on the same spot.
  const second = way === 'same' ? first : nearest(board, first.midi + (way === 'down' ? -gap : gap), first);
  if (!second || !inReach(first, second)) return undefined;
  const word = DIRECTIONS.find(choice => choice.id === way)!.label;
  return {
    mode: 'direction', spots: way === 'same' ? [first] : [first, second], answer: way,
    explain: way === 'same' ? `Same note, ${first.name} twice` : `${word}, ${first.name} to ${second.name}`,
    choices: DIRECTIONS, ...twoNotes(first, second),
  };
}

function directionQuestion(board: Spot[], level: EarLevel, random: () => number) {
  const [low, high] = DIRECTION_GAPS[level];
  return search(
    () => {
      const way = pick(DIRECTIONS, random).id;
      return directionAt(board, pick(board, random), way, way === 'same' ? 0 : low + Math.floor(random() * (high - low + 1)));
    },
    function* () {
      for (const first of board) for (let gap = low; gap <= high; gap++) for (const way of ['up', 'down']) yield directionAt(board, first, way, gap);
    },
  );
}

/** A question for this tuning and capo, or undefined when the board cannot make one (shown as a message, never a freeze). */
export function earQuestion(mode: EarMode, level: EarLevel, board: Spot[], tuning: number[], capo: number, random = Math.random): EarQuestion | undefined {
  if (!board.length) return undefined;
  if (mode === 'interval') return intervalQuestion(board, level, random);
  if (mode === 'chord') return chordQuestion(board, tuning, capo, level, random);
  return directionQuestion(board, level, random);
}

/** Interval in semitones between two pitches, ignoring direction. */
export const semitonesBetween = (a: number, b: number) => Math.abs(a - b);
/** Pitch classes of a played chord counted from its lowest note. */
export const chordShape = (midis: number[]) => {
  const low = Math.min(...midis);
  return [...new Set(midis.map(midi => mod(midi - low)))].sort((a, b) => a - b);
};

/** Phone fret page (0 = frets up to the split, 1 = above it) holding most of the played notes; ties follow the first note. */
export function answerPage(spots: {fret: number}[], split: number) {
  const high = spots.filter(spot => spot.fret > split).length;
  if (high * 2 === spots.length) return Number(spots[0].fret > split);
  return Number(high * 2 > spots.length);
}
