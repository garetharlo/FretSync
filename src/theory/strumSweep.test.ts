import {describe, expect, it} from 'vitest';
import {SWEEP_FADE, SWEEP_SECONDS, sweepGlow} from './neck';

describe('strum sweep across the strings', () => {
  it('a down strum lights low E first and high E last', () => {
    const early = {direction: 'down' as const, t: SWEEP_SECONDS / 10};
    expect(sweepGlow(early, 0)).toBeGreaterThan(0);
    expect(sweepGlow(early, 5)).toBe(0);
  });
  it('an up strum lights high E first and low E last', () => {
    const early = {direction: 'up' as const, t: SWEEP_SECONDS / 10};
    expect(sweepGlow(early, 5)).toBeGreaterThan(0);
    expect(sweepGlow(early, 0)).toBe(0);
  });
  it('every string lights once the pick has crossed, then fades out', () => {
    for (const direction of ['down', 'up'] as const) {
      for (let s = 0; s < 6; s++) {
        expect(sweepGlow({direction, t: SWEEP_SECONDS}, s)).toBeGreaterThan(0);
        expect(sweepGlow({direction, t: SWEEP_SECONDS + SWEEP_FADE}, s)).toBe(0);
      }
    }
  });
  it('glow never goes outside 0 to 1', () => {
    for (let t = -0.1; t < 1; t += 0.01) for (let s = 0; s < 6; s++) {
      const glow = sweepGlow({direction: 'down', t}, s);
      expect(glow).toBeGreaterThanOrEqual(0);
      expect(glow).toBeLessThanOrEqual(1);
    }
  });
});
