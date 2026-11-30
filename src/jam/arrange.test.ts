import {describe, expect, it} from 'vitest';
import {CHORDS, KEYS, mod, pitchClass} from '../theory/music';
import {arrange, barAt, numeralChord, parseChords, progressionChords, progressions, styles, type JamChord} from './arrange';
import {JAM_PARTS, renderDrums, renderJam} from './synth';

const names = (key: string, id: string) => progressionChords(key, progressions.find(p => p.id === id)!).map(c => c.name).join(' ');
const pcsOf = (chord: JamChord, extra: number[] = []) => new Set([...CHORDS[chord.quality].intervals, ...extra].map(i => mod(pitchClass(chord.root) + i)));

describe('jam track progressions', () => {
  it('spell the chords of each progression the way a chord chart does', () => {
    expect(names('A', 'blues')).toBe('A7 D7 A7 A7 D7 D7 A7 A7 E7 D7 A7 E7');
    expect(names('G', 'pop')).toBe('G D Em C');
    expect(names('F', 'pop')).toBe('F C Dm B♭');
    expect(names('E', 'rock')).toBe('E A B A');
    expect(names('C', 'doowop')).toBe('C Am F G');
    expect(names('D', 'sad')).toBe('Bm G D A');
    expect(names('C', 'jazz')).toBe('Dm7 G7 Cmaj7 Cmaj7');
    expect(names('B♭', 'jazz')).toBe('Cm7 F7 B♭maj7 B♭maj7');
    expect(names('A', 'minor-rock')).toBe('Am G F G');
    expect(names('E', 'minor-rock')).toBe('Em D C D');
    expect(names('A', 'minor-blues')).toBe('Am7 Am7 Am7 Am7 Dm7 Dm7 Am7 Am7 F7 E7 Am7 E7');
    expect(names('E', 'flamenco')).toBe('Em D C B');
    expect(names('F♯', 'pop')).toBe('F♯ C♯ D♯m B');
    // A♭ minor would need F♭; it is written as G♯ minor instead.
    expect(names('A♭', 'minor-rock')).toBe('G♯m F♯ E F♯');
    expect(names('A♭', 'pop')).toBe('A♭ E♭ Fm D♭');
  });

  it('work in every key', () => {
    for (const key of KEYS) for (const progression of progressions) {
      const chords = progressionChords(key, progression);
      expect(chords.length).toBe(progression.bars.split(' ').length);
      expect(chords.some(c => pitchClass(c.root) === pitchClass(key))).toBe(true);
    }
  });

  it('never use double flats or sharps, F♭, C♭, E♯ or B♯ in any key', () => {
    for (const key of KEYS.slice(0, 12)) for (const progression of progressions)
      for (const chord of progressionChords(key, progression)) expect(chord.root, `${key} ${progression.id}`).not.toMatch(/♭♭|♯♯|^[FC]♭|^[EB]♯/);
  });

  it('refuse a numeral it does not know', () => {
    expect(() => numeralChord('C', 'VIII')).toThrow();
  });

  it('read his own chords, one per bar', () => {
    const result = parseChords(' A  D, E7 | f#m Bbmaj7 Cm7 Gmin ');
    expect('chords' in result && result.chords.map(c => c.name).join(' ')).toBe('A D E7 F♯m B♭maj7 Cm7 Gm');
    expect(parseChords('A H D')).toEqual({error: expect.stringContaining('“H”')});
    expect(parseChords('   ')).toEqual({error: expect.stringContaining('one chord per bar')});
    expect(parseChords(Array(33).fill('A').join(' '))).toEqual({error: expect.stringContaining('32')});
  });
});

describe('jam track arrangement', () => {
  const blues = progressionChords('A', progressions[0]);

  it('has ten styles that differ in their drums, bass or chords', () => {
    expect(styles.length).toBe(10);
    const signatures = styles.map(s => JSON.stringify([s.grid, s.drums, s.bass, s.comp.instrument]));
    expect(new Set(signatures).size).toBe(styles.length);
  });

  it('counts in for one bar with four clicks, then plays every bar once', () => {
    for (const style of styles) {
      const a = arrange(style, blues, 100);
      expect(a.intro).toBeCloseTo(2.4);
      expect(a.drums.filter(d => d.sound === 'stick').map(d => d.at)).toEqual([0, .6, 1.2, 1.8].map(t => expect.closeTo(t, 6)));
      const all = [...a.drums.filter(d => d.sound !== 'stick'), ...a.bass, ...a.chordEvents];
      for (const event of all) {
        expect(event.at).toBeGreaterThanOrEqual(a.intro);
        expect(event.at).toBeLessThan(a.intro + a.length);
      }
      for (let bar = 0; bar < a.bars; bar++) expect(a.bass.some(b => Math.abs(b.at - (a.intro + bar * a.bar)) < .01)).toBe(true);
    }
  });

  it('plays only the notes of the chord in each bar (plus the sevenths a style adds)', () => {
    for (const style of styles) for (const key of ['A', 'E♭', 'F♯']) for (const progression of progressions) {
      const chords = progressionChords(key, progression), a = arrange(style, chords, 90);
      for (const event of a.chordEvents) {
        const chord = chords[barAt(a, event.at + 1e-6)];
        const allowed = pcsOf(chord, style.comp.sevenths === 'dominant' ? [10] : style.comp.sevenths === 'major' ? [chord.quality === 'minor' ? 10 : 11] : []);
        for (const midi of event.midis) expect(allowed.has(mod(midi)), `${style.id} ${chord.name} ${midi}`).toBe(true);
        expect(event.midis.some(m => mod(m) === pitchClass(chord.root)), `${style.id} ${chord.name} has its root`).toBe(true);
        for (const midi of event.midis) { expect(midi).toBeGreaterThanOrEqual(40); expect(midi).toBeLessThanOrEqual(84); }
      }
    }
  });

  it('keeps the bass in the bass range and starts every bar on the root', () => {
    for (const style of styles) {
      const a = arrange(style, blues, 100);
      for (const b of a.bass) { expect(b.midi).toBeGreaterThanOrEqual(26); expect(b.midi).toBeLessThanOrEqual(52); }
      for (let bar = 0; bar < a.bars; bar++) {
        const first = a.bass.find(b => Math.abs(b.at - (a.intro + bar * a.bar)) < .01)!;
        expect(mod(first.midi)).toBe(pitchClass(blues[bar].root));
      }
    }
  });

  it('a walking bass leads into the next chord by a half step', () => {
    const a = arrange(styles.find(s => s.id === 'swing')!, blues, 132);
    for (let bar = 0; bar < a.bars; bar++) {
      const last = a.bass[bar * 4 + 3], next = blues[(bar + 1) % blues.length];
      expect([1, 11]).toContain(mod(last.midi - pitchClass(next.root)));
    }
  });

  it('tells which bar is playing, through the count-in and around the loop', () => {
    const a = arrange(styles[0], blues, 120);
    expect(barAt(a, 0)).toBe(-1);
    expect(barAt(a, a.intro)).toBe(0);
    expect(barAt(a, a.intro + a.bar * 11.99)).toBe(11);
    expect(barAt(a, a.intro + a.length + .01)).toBe(0);
  });
});

describe('jam track sound', () => {
  const rate = 24000;
  it('renders every style without silence, clipping or broken numbers', () => {
    const chords = progressionChords('E', progressions[1]);
    for (const style of styles) {
      const {countIn, loops} = renderJam(arrange(style, chords, style.tempo), rate, 440);
      let peak = 0;
      for (const part of JAM_PARTS) {
        const loop = loops[part];
        expect(loop.length).toBe(Math.round(4 * 4 * 60 / style.tempo * rate));
        let energy = 0;
        let finite = true;
        for (let i = 0; i < loop.length; i++) { finite &&= Number.isFinite(loop[i]); energy += loop[i] ** 2; peak = Math.max(peak, Math.abs(loops.drums[i] + loops.bass[i] + loops.chords[i])); }
        expect(finite).toBe(true);
        expect(energy, `${style.id} ${part} is not silent`).toBeGreaterThan(1);
      }
      expect(peak).toBeLessThanOrEqual(.851);
      expect(countIn.some(v => Math.abs(v) > .05)).toBe(true);
    }
  });

  it('carries sound still ringing at the end of the loop over into its start', () => {
    // At 200 BPM one bar lasts 1.2 s and the crash on beat one rings for 1.8 s, so its tail must reappear at the loop start.
    const a = arrange(styles.find(s => s.id === 'rock')!, [{root: 'A', quality: 'major', name: 'A'}], 200);
    const {loops} = renderJam(a, rate, 440);
    const full = new Float32Array(Math.round((a.intro + a.length + 2) * rate));
    renderDrums(full, rate, a.drums);
    const intro = Math.round(a.intro * rate), loop = loops.drums.length;
    // Fit the shared level scaling, then measure how far the loop start is from each idea of what it should be.
    const misfit = (expected: (j: number) => number) => {
      let le = 0, ee = 0, ll = 0;
      for (let j = 0; j < loop; j++) { const e = expected(j), l = loops.drums[j]; le += l * e; ee += e * e; ll += l * l; }
      return (ll - le * le / ee) / ll;
    };
    const withTail = misfit(j => full[intro + j] + (intro + loop + j < full.length ? full[intro + loop + j] : 0));
    const withoutTail = misfit(j => full[intro + j]);
    expect(withTail).toBeLessThan(1e-6);
    expect(withoutTail).toBeGreaterThan(2e-5);
  });

  it('renders a long slow 12-bar track quickly enough to start in a moment', () => {
    const style = styles.find(s => s.id === 'slow-blues')!;
    const began = performance.now();
    renderJam(arrange(style, progressionChords('A', progressions[0]), 50), 48000, 440);
    const folk = performance.now();
    renderJam(arrange(styles.find(s => s.id === 'folk')!, progressionChords('A', progressions[0]), 60), 48000, 440);
    console.log('render ms: slow blues', Math.round(folk - began), 'folk', Math.round(performance.now() - folk));
    expect(performance.now() - began).toBeLessThan(6000);
  });
});

describe('saved jam track choices', () => {
  it('replace anything missing or damaged with the default', async () => {
    const {cleanChoice} = await import('./view');
    expect(cleanChoice(null)).toEqual({style: 'shuffle', key: 'A', progression: 'blues', tempo: 100, own: 'A D E A', follow: false});
    expect(cleanChoice({style: 'polka', key: 'H', progression: 'x', tempo: 0, own: 42, follow: 'yes'})).toEqual(cleanChoice(null));
    expect(cleanChoice({tempo: 'fast'}).tempo).toBe(100);
    expect(cleanChoice({tempo: 1e9}).tempo).toBe(100);
    expect(cleanChoice({style: 'funk', key: 'E♭', progression: 'own', tempo: 87.6, own: 'Am G', follow: true})).toEqual({style: 'funk', key: 'E♭', progression: 'own', tempo: 88, own: 'Am G', follow: true});
  });
});
