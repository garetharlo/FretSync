import {describe,expect,it} from 'vitest';
import {DEFAULT_SETTINGS,soundingTuning,validSettings} from '../app/settings';
import {CHORDS} from './music';
import {repeatTempo,tickTimes} from './practiceModel';
import {practiceSound,voiceSound} from './practiceSound';
import {beginnerChords,sharedFingers,techniqueChord,techniqueItems,techniquePattern,type TechniqueOptions, bassNotes} from './technique';
import {addChangeResult,normalizePracticeProgress,pairKey,practiceDay,togglePracticeDay} from './practiceProgress';
import {voicings} from './voicings';
import {closeDatabase,getSettings,saveSettings} from '../storage/database';
import {exportBackup,importBackup,readBackup} from '../storage/backup';
import {IDBFactory} from 'fake-indexeddb';
import {vi} from 'vitest';

const tuning=soundingTuning(DEFAULT_SETTINGS);
const options:TechniqueOptions={key:'A',scale:'minorPentatonic',tuning,capo:0,box:0,chord:'A',otherChord:'D',
 warmFret:5,timingString:0,silentBars:2};
const a=techniqueChord('A',options),d=techniqueChord('D',options);
describe('technique exercises',()=>{
 it('starts the warm-up with the specified four fingers on each string',()=>{
  const {steps}=techniquePattern('Warm-up','four-fingers',options);
  expect(steps.slice(0,8).map(step=>step.voices.map(({note})=>[note.string,note.fret,note.finger])[0])).toEqual([
   [0,5,1],[0,6,2],[0,7,3],[0,8,4],[1,5,1],[1,6,2],[1,7,3],[1,8,4]
  ]);
 });
 it.each(techniqueItems.Picking.map(({id})=>id))('alternates every stroke in %s',id=>{
  const {steps}=techniquePattern('Picking',id,options);
  expect(steps.map(s=>s.stroke)).toEqual(steps.map((_,i)=>i%2?'up':'down'));
 });
 it.each(beginnerChords)('shows the first fingering for %s',name=>{
  expect(techniqueChord(name,options).voicing).toEqual(voicings(tuning,0,name[0],CHORDS[name.endsWith('m')?'minor':'major'])[0]);
 });
 it('finds unchanged fingers from the two chord fingerings',()=>{
  const shared=sharedFingers(a,d);
  expect(shared.length).toBeGreaterThan(0);
  for(const {from,to} of shared)expect([from.string,from.finger]).toEqual([to.string,to.finger]);
 });
 const marked:Record<string,number[]>={
  downs:[0,2,4,6],'down-up':[0,1,2,3,4,5,6,7],folk:[0,2,3,4,5],pop:[0,2,3,5,6,7],
  accents:[0,2,3,4,5,6,7],offbeats:[1,3,5,7]
 };
 it.each(techniqueItems.Strumming.map(({id})=>id))('plays %s on its slots at full and half speed',id=>{
  const pattern=techniquePattern('Strumming',id,options,[a,d]);
  expect(pattern.steps.flatMap((step,i)=>step.voices.length?[i]:[])).toEqual(marked[id]);
  for(const tempo of [20,40,70,117,200]){
   const plan=practiceSound(pattern,tempo,true);
   const ticks=tickTimes(tempo,4);
   expect(plan.length).toBeCloseTo(4*60/tempo);
   expect(plan.events.filter(e=>e.tone==='tick'&&e.at>=plan.intro)).toHaveLength(4);
   for(const slot of marked[id]){
    const at=plan.intro+ticks[Math.floor(slot/2)].time+(slot%2)*30/tempo;
    expect(plan.events.some(e=>e.tone!=='tick'&&Math.abs(e.at-at)<.00005)).toBe(true);
   }
  }
 });
 it.each([1,2,4])('holds the beat for exactly %i silent bars',silentBars=>{
  const pattern=techniquePattern('Timing','hold',{...options,silentBars});
  const plan=practiceSound(pattern,70,false);
  const events=plan.events.filter(e=>e.tone==='tick');
  expect(events.map(e=>Math.round(e.at*70/60))).toEqual([0,1,2,3,4,5,6,7,
   ...Array.from({length:8},(_,i)=>(2+silentBars)*4+i)]);
  expect(plan.events.some(e=>e.at>=plan.starts[8]-.00003&&e.at<plan.starts[8+4*silentBars]-.00003)).toBe(false);
 });
 it('uses a separate count-in and raises repeat tempo every two laps up to the cap',()=>{
  const pattern=techniquePattern('Warm-up','four-fingers',options);
  const plan=practiceSound(pattern,70,true);
  expect(plan.intro).toBeCloseTo(4*60/70);
  expect(plan.events.filter(e=>e.at<plan.intro).every(e=>e.tone==='tick')).toBe(true);
  expect(Array.from({length:9},(_,i)=>repeatTempo(70,82,i))).toEqual([70,70,75,75,80,80,82,82,82]);
 });
 it('schedules semitone and whole-tone glides, releases and softer articulations',()=>{
  const sound=(id:string)=>techniquePattern('Lead moves',id,options).steps.flatMap(s=>s.voices).map(v=>voiceSound(v,0,.5));
  expect(sound('full')[0]).toMatchObject({midi:62,glide:{from:0,to:2}});
  expect(sound('half')[0]).toMatchObject({midi:67,glide:{from:0,to:1}});
  expect(sound('release')[0]).toMatchObject({midi:62,glide:{from:2,to:0}});
  expect(sound('slide')[1]).toMatchObject({midi:64,glide:{from:-2,to:0}});
  expect(sound('hammer')[1]).toMatchObject({tone:'legato',gain:.65});
 });
});
describe('practice progress',()=>{
 it('counts distinct local days and can undo the current tick',()=>{
  const item='lead:box1';
  const yesterday=practiceDay(new Date(2026,10,19,23,59)),today=practiceDay(new Date(2026,10,20,0,1));
  const first=togglePracticeDay(normalizePracticeProgress(null),item,yesterday);
  expect(first.days[item]).not.toContain(today);
  const second=togglePracticeDay(first,item,today);
  expect(second.days[item]).toEqual([yesterday,today]);
  expect(togglePracticeDay(second,item,today)).toEqual(first);
 });
 it('keeps results through an IndexedDB reopening and backup export/restore',async()=>{
  vi.stubGlobal('indexedDB',new IDBFactory());
  vi.stubGlobal('window',new EventTarget());
  try{
   const pair=pairKey('A','D'),day='2026-11-20';
   const practiceProgress=addChangeResult(togglePracticeDay(DEFAULT_SETTINGS.practiceProgress,'technique:minute',day),pair,24,day);
   await saveSettings(validSettings({...DEFAULT_SETTINGS,practiceProgress}));
   await closeDatabase();
   expect((await getSettings()).practiceProgress).toEqual(practiceProgress);
   const backup=await readBackup(new Blob([JSON.stringify(await exportBackup(false))]));
   await saveSettings(DEFAULT_SETTINGS);
   await importBackup(backup,'replace',{current:0,incoming:0});
   expect((await getSettings()).practiceProgress).toEqual(practiceProgress);
   await saveSettings({...DEFAULT_SETTINGS,capo:2,practiceProgress:addChangeResult(practiceProgress,pair,13,'2026-11-21')});
   await importBackup(backup,'merge');
   const merged=await getSettings();
   expect(merged.capo).toBe(2);
   expect(merged.practiceProgress.changes[pair].map(({count})=>count)).toEqual([24,13]);
  }finally{await closeDatabase();vi.unstubAllGlobals()}
 });
});

describe('fingerstyle lessons', () => {
  const ids = techniqueItems.Fingerstyle.map(item => item.id);
  const pcs = (chord: ReturnType<typeof techniqueChord>) => new Set(chord.notes.map(n => n.midi % 12));

  it('every lesson works on every beginner chord, two bars long, every note in the chord', () => {
    for (const name of beginnerChords) for (const capo of [0, 3]) {
      const config = {...options, tuning: soundingTuning({...DEFAULT_SETTINGS, capo}), capo, chord: name};
      const shape = techniqueChord(name, config);
      for (const id of ids) {
        const pattern = techniquePattern('Fingerstyle', id, config, [shape, {name: 'D', notes: []}]);
        expect(pattern.steps.length, `${name} ${id}`).toBeGreaterThan(0);
        expect(pattern.steps.reduce((sum, s) => sum + s.beats, 0)).toBeCloseTo(8, 6);
        for (const step of pattern.steps) for (const voice of step.voices) {
          expect(pcs(shape).has(voice.note.midi % 12), `${name} ${id} ${voice.note.midi}`).toBe(true);
          expect(voice.note.midi).toBe(config.tuning[voice.note.string] + voice.note.fret);
          expect(voice.pluck).toBeDefined();
        }
      }
    }
  });

  it('the thumb plays the bass strings and i, m, a own strings 3, 2 and 1', () => {
    for (const name of beginnerChords) {
      const config = {...options, chord: name}, shape = techniqueChord(name, config);
      for (const id of ids) for (const step of techniquePattern('Fingerstyle', id, config, [shape, {name: 'D', notes: []}]).steps)
        for (const {pluck, note} of step.voices) {
          if (pluck === 'p') expect(note.string, `${name} ${id}`).toBeLessThanOrEqual(2);
          else expect(note.string).toBe({i: 3, m: 4, a: 5}[pluck!]);
        }
    }
  });

  it('the thumb alternates between two different bass notes, starting on the lowest note of the chord', () => {
    for (const name of beginnerChords) {
      const config = {...options, chord: name}, shape = techniqueChord(name, config);
      const [low, other] = bassNotes(shape, config)!;
      expect(low.string).toBe(Math.min(...shape.notes.map(n => n.string)));
      expect(other.string).not.toBe(low.string);
      const thumbs = techniquePattern('Fingerstyle', 'thumb', config, [shape, {name: 'D', notes: []}]).steps.map(s => s.voices[0].note.string);
      expect(thumbs).toEqual([low.string, other.string, low.string, other.string, low.string, other.string, low.string, other.string]);
    }
    // Under a D chord the thumb uses the open A string.
    const d = techniqueChord('D', options);
    expect(bassNotes(d, options)!.map(n => n.name)).toEqual(['D', 'A']);
  });

  it('Travis picking keeps the thumb on every beat and lets notes ring', () => {
    const pattern = techniquePattern('Fingerstyle', 'travis', options, [a, d]);
    let beat = 0;
    for (const step of pattern.steps) {
      const onBeat = Math.abs(beat - Math.round(beat)) < 1e-9;
      expect(step.voices.some(v => v.pluck === 'p')).toBe(onBeat);
      expect(step.ring).toBeGreaterThan(step.beats);
      beat += step.beats;
    }
  });

  it('the two bass notes are different notes on every beginner chord (E then B under Em)', () => {
    for (const name of beginnerChords) {
      const [low, other] = bassNotes(techniqueChord(name, options), options)!;
      expect(other.midi % 12, name).not.toBe(low.midi % 12);
    }
    expect(bassNotes(techniqueChord('Em', options), options)!.map(n => n.name)).toEqual(['E', 'B']);
  });

  it('says to choose another chord when a tuning leaves out a string, but keeps the thumb lesson', () => {
    // Open D tuning: the first C shape leaves the high E string silent.
    const openD = {...options, tuning: [38, 45, 50, 54, 57, 62], chord: 'C' as const};
    const c = techniqueChord('C', openD);
    expect(techniquePattern('Fingerstyle', 'thumb', openD, [c, {name: 'D', notes: []}]).steps.length).toBe(8);
    const pima = techniquePattern('Fingerstyle', 'pima', openD, [c, {name: 'D', notes: []}]);
    expect(pima.steps).toEqual([]);
    expect(pima.help).toContain('Choose another chord');
  });

  it('tells the player when the thumb uses an open string the chord box marks x', () => {
    expect(techniquePattern('Fingerstyle', 'thumb', options, [d, a]).help).toContain('open A string');
    expect(techniquePattern('Fingerstyle', 'thumb', options, [a, d]).help).not.toContain('marks it x');
  });

  it('ringing notes never sound past the end of the pattern', () => {
    for (const id of ids) {
      const pattern = techniquePattern('Fingerstyle', id, options, [a, d]);
      const {events, intro, length} = practiceSound(pattern, 90, true);
      for (const event of events.filter(e => e.tone !== 'tick')) expect(event.at + event.duration, id).toBeLessThanOrEqual(intro + length + 1e-9);
      // ...while notes earlier in the pattern still ring past the next note.
      const first = events.find(e => e.tone !== 'tick')!;
      expect(first.duration).toBeGreaterThan(pattern.steps[0].beats * 60 / 90);
    }
  });

  it('a pinch plays thumb and ring finger together', () => {
    const first = techniquePattern('Fingerstyle', 'pinch', options, [a, d]).steps[0];
    expect(first.voices.map(v => v.pluck)).toEqual(['p', 'a']);
  });
});
