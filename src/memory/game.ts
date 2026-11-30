import {midiLabel, soundingTuning, type AppSettings} from '../app/settings';
import {candidates, type Position} from '../guitar/fretboardMapper';
import {mod, neckNotes, SCALES, type NeckNote} from '../theory/music';

export const NOTE_NAMES = Array.from({length: 12}, (_, midi) => midiLabel(midi + 60).slice(0, -1));
export const ROUND_SECONDS = 120;
export const QUESTIONS_PER_ROUND = 6;
export const MODES = ['find', 'name', 'sound', 'daily'] as const;
export type TestMode = typeof MODES[number];
type QuestionType = Exclude<TestMode, 'daily'>;
export type Spot = NeckNote & {pc: number};
export type Attempts = {right: number; wrong: number};
export type Knowledge = Record<string, Attempts>;
export type Question = {type: QuestionType; value: number; answers: Spot[]};

export const positionKey = ({string, fret}: Position) => `${string}:${fret}`;
export const setupKey = (settings: AppSettings) => `${soundingTuning(settings).join(',')}+${settings.capo}`;

export function memoryNeck(settings: AppSettings): Spot[] {
  return neckNotes(soundingTuning(settings), settings.capo, 'C', SCALES.chromatic, 0, 12)
    .map(note => ({...note, pc: mod(note.midi), name: NOTE_NAMES[mod(note.midi)]}));
}

export function notePositions(board: Spot[], pitchClass: number) {
  return board.filter(spot => spot.pc === mod(pitchClass));
}

export function soundPositions(board: Spot[], midi: number) {
  const open = board.filter(spot => spot.fret === 0).map(spot => spot.midi);
  const matches = new Set(candidates(midi, open, 12).map(positionKey));
  return board.filter(spot => matches.has(positionKey(spot)));
}

export function octavePositions(board: Spot[], anchor: Spot) {
  return board.filter(spot => Math.abs(spot.midi - anchor.midi) === 12);
}

export function roundScore(correct: number, total: number, mistakes: number) {
  return Math.max(0, Math.round(100 * correct / total) - 25 * mistakes);
}

export function practiceWeight(spots: Spot[], knowledge: Knowledge) {
  return 1 + spots.reduce((weight, spot) => {
    const {right, wrong} = knowledge[positionKey(spot)] ?? {right: 0, wrong: 0};
    // Repeated mistakes raise the priority. Successful repetitions bring it back down.
    return weight + Math.min(4, Math.max(0, 2 * wrong - right) / (right + wrong + 1) * 2);
  }, 0) / spots.length;
}

function weightedIndex(questions: Question[], knowledge: Knowledge, random: () => number) {
  const weights = questions.map(question => practiceWeight(question.answers, knowledge));
  let pick = random() * weights.reduce((sum, weight) => sum + weight, 0);
  const index = weights.findIndex(weight => (pick -= weight) < 0);
  return index < 0 ? weights.length - 1 : index;
}

function questionPool(type: QuestionType, board: Spot[]): Question[] {
  if (type === 'name') return board.map(spot => ({type, value: spot.pc, answers: [spot]}));
  if (type === 'find') return NOTE_NAMES.map((_, pc) => ({type, value: pc, answers: notePositions(board, pc)}))
    .filter(question => question.answers.length);
  return [...new Set(board.map(spot => spot.midi))]
    .map(midi => ({type, value: midi, answers: soundPositions(board, midi)}));
}

export function nextQuestion(type: QuestionType, board: Spot[], knowledge: Knowledge, previous: Question[], random = Math.random) {
  const pool = questionPool(type, board).filter(question => previous.every(used =>
    type === 'name' ? used.answers[0] !== question.answers[0] : used.value !== question.value));
  return pool[weightedIndex(pool, knowledge, random)];
}

export function localDay(date: Date) {
  const twoDigits = (part: number) => String(part).padStart(2, '0');
  return `${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}`;
}

export function dailyQuestions(board: Spot[], day: string, setup: string) {
  const pool = questionPool('name', board);
  const calendarDay = Date.parse(day) / 86_400_000;
  // Advance one position each calendar day so consecutive days start on different frets.
  const start = (calendarDay + [...setup].reduce((sum, char) => sum + char.charCodeAt(0), 0)) % pool.length;
  const questions = pool.splice(start, 1);
  let seed = 0;
  for (const char of day + setup) seed = (Math.imul(31, seed) + char.charCodeAt(0)) >>> 0;
  while (questions.length < QUESTIONS_PER_ROUND) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    questions.push(pool.splice(seed % pool.length, 1)[0]);
  }
  return questions;
}
