import {describe, expect, it} from 'vitest';
import {DEFAULT_SETTINGS} from '../app/settings';
import {
  dailyQuestions, localDay, memoryNeck, nextQuestion, notePositions, octavePositions,
  positionKey, practiceWeight, roundScore, setupKey, soundPositions,
} from './game';

const standard = memoryNeck(DEFAULT_SETTINGS);
const keys = (spots: Parameters<typeof notePositions>[0]) => spots.map(positionKey);

describe('memory fretboard', () => {
  it('finds every spelling of a pitch class on a capoed alternate tuning', () => {
    const board = memoryNeck({...DEFAULT_SETTINGS, tuningName: 'Drop D', capo: 2, leftHanded: true});
    expect(keys(notePositions(board, 4))).toEqual(['0:0', '0:12', '1:5', '2:0', '2:12', '3:7', '4:3', '5:10']);
    expect(keys(soundPositions(board, 52))).toEqual(['0:12', '1:5', '2:0']);
  });

  it('accepts all exact unisons without including higher or lower octaves', () => {
    expect(keys(soundPositions(standard, 64))).toEqual(['3:9', '4:5', '5:0']);
    expect(keys(octavePositions(standard, standard.find(spot => positionKey(spot) === '5:0')!)))
      .toEqual(['0:12', '1:7', '2:2', '5:12']);
  });

  it('keeps the physical upper fret limit with a high capo and custom tuning', () => {
    const board = memoryNeck({...DEFAULT_SETTINGS, capo: 12, tuningName: 'Custom', customTuning: [28, 42, 45, 54, 55, 88]});
    expect(board).toHaveLength(66);
    expect(keys(soundPositions(board, 100))).toEqual(['5:0']);
    expect(soundPositions(board, 111)).toEqual([]);
  });
});

describe('memory rounds', () => {
  it('scores completed, partial, missed and heavily penalised questions', () => {
    expect(roundScore(1, 1, 0)).toBe(100);
    expect(roundScore(3, 8, 1)).toBe(13);
    expect(roundScore(1, 1, 2)).toBe(50);
    expect(roundScore(0, 1, 1)).toBe(0);
    expect(roundScore(1, 6, 3)).toBe(0);
  });

  it('favours missed notes and lowers the weight after successful repetitions', () => {
    const [spot] = standard;
    const key = positionKey(spot);
    const missed = {[key]: {right: 0, wrong: 3}};
    expect(practiceWeight([spot], missed)).toBeGreaterThan(practiceWeight([spot], {}));
    expect(practiceWeight([spot], {[key]: {right: 7, wrong: 3}})).toBe(1);
    const neutral = nextQuestion('name', standard, {}, [], () => .03);
    const weighted = nextQuestion('name', standard, missed, [], () => .03);
    expect(neutral.answers[0]).not.toBe(spot);
    expect(weighted.answers[0]).toBe(spot);
    expect(nextQuestion('name', standard, missed, [weighted], () => 0)).not.toEqual(weighted);
  });

  it('has six unique questions that repeat within each local date and change at midnight', () => {
    const setup = setupKey(DEFAULT_SETTINGS);
    const day = (date: Date) => dailyQuestions(standard, localDay(date), setup);
    const morning = day(new Date(2026, 10, 19, 0, 0));
    const night = day(new Date(2026, 10, 19, 23, 59));
    const tomorrow = day(new Date(2026, 10, 20, 0, 0));
    expect(morning).toEqual(night);
    expect(morning[0]).not.toEqual(tomorrow[0]);
    expect(new Set(morning.map(question => positionKey(question.answers[0]))).size).toBe(6);
  });
});
