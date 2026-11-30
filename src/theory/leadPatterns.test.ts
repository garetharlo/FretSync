import {describe,expect,it} from 'vitest';
import {KEYS, mod, pitchClass, SCALES} from './music';
import {DEFAULT_SETTINGS,soundingTuning,TUNING_PRESETS} from '../app/settings';
import {lickPattern,leadMove,pentatonicBoxes,positionPattern,runPattern,type LeadOptions} from './leadPatterns';
import {leadScales,licks,moveItems,positionItems,runItems,type LeadScale} from './leadData';
import type {Pattern} from './practiceModel';

const standard=soundingTuning(DEFAULT_SETTINGS);
const base:LeadOptions={key:'A',scale:'minorPentatonic',capo:0,tuning:standard};
const table=[
 [[5,8],[5,7],[5,7],[5,7],[5,8],[5,8]],
 [[8,10],[7,10],[7,10],[7,9],[8,10],[8,10]],
 [[10,12],[10,12],[10,12],[9,12],[10,13],[10,12]],
 [[12,15],[12,15],[12,14],[12,14],[13,15],[12,15]],
 [[15,17],[15,17],[14,17],[14,17],[15,17],[15,17]]
];
const pitches=(pattern:Pattern)=>pattern.steps.flatMap(step=>step.voices).flatMap(v=>v.from?[v.from,v.note]:[v.note]);
const tabs=(pattern:Pattern)=>pitches(pattern).map(n=>['E','A','D','G','B','e'][n.string]+n.fret);
const scales=Object.keys(leadScales) as LeadScale[];
const fretSpan=(pattern:Pattern)=>{
 const frets=pattern.notes.map(n=>n.fret);
 return Math.max(...frets)-Math.min(...frets);
};

describe('pentatonic positions and runs',()=>{
 table.forEach((expected,i)=>it('generates A minor Box '+(i+1),()=>{
  const box=pentatonicBoxes(base)[i];
  expect(Array.from({length:6},(_,s)=>box.filter(n=>n.string===s).map(n=>n.fret))).toEqual(expected);
 }));
 it('opens E minor Box 1 at fret zero and marks the root',()=>{
  const box=pentatonicBoxes({...base,key:'E'})[0];
  expect(box[0]).toMatchObject({fret:0,root:true,finger:0});
 });
 it('uses the relative minor shapes for major and marks the major root',()=>{
  const major=pentatonicBoxes({...base,scale:'majorPentatonic'});
  const minor=pentatonicBoxes({...base,key:'F♯'});
  expect(major.map(box=>box.map(n=>[n.string,n.fret]))).toEqual(minor.map(box=>box.map(n=>[n.string,n.fret])));
  expect(major[0].filter(n=>n.root).every(n=>mod(n.midi)===9)).toBe(true);
 });
 it('marks blues passing notes and links all five boxes by slides',()=>{
  const blues=positionPattern('box1',{...base,scale:'blues'});
  expect(blues.notes.filter(n=>n.passing).map(n=>n.name)).toEqual(['E♭','E♭']);
  const joins=positionPattern('connect',base).steps.flatMap(s=>s.voices).filter(v=>v.move==='slide');
  expect(joins.map(v=>[v.from?.string,v.from?.fret,v.note.fret])).toEqual([[3,7,9],[3,9,12],[3,12,14],[3,14,17]]);
 });
 for(const [id,start] of [
  ['up-down','E5 E8 A5 A7 D5 D7 G5 G7 B5 B8 e5 e8 e5 B8'],
  ['threes','E5 E8 A5 E8 A5 A7 A5 A7 D5'],
  ['fours','E5 E8 A5 A7 E8 A5 A7 D5'],
  ['sixes','E5 E8 A5 A7 D5 D7 A5 A7 D5 D7 G5 G7'],
  ['skip','E5 D5 E8 D7 A5 G5 A7 G7'],
  ['pedal','B8 B5 B8 G7 B8 G5']
 ])it('starts '+id+' in the expected order',()=>{
  const expected=start.split(' ');
  expect(tabs(runPattern(id,0,base)).slice(0,expected.length)).toEqual(expected);
 });
});

describe('lead pitch and fret invariants',()=>{
 it.each(KEYS)('checks every exercise, scale and box in %s',key=>{
  for(const scale of scales){
   const options={...base,key,scale};
   const targets=SCALES[scale].intervals.map(pc=>mod(pc+pitchClass(key)));
   const moves=table.flatMap((_,box)=>moveItems.map(item=>leadMove(item.id,box,options)));
   const runs=table.flatMap((_,box)=>runItems.map(item=>runPattern(item.id,box,options)));
   const patterns=[...positionItems.map(item=>positionPattern(item.id,options)),...runs,
    ...licks.map(item=>lickPattern(item.id,options)),...moves];
   for(const pattern of patterns){
    const message=[key,scale,pattern.id].join(' · ');
    expect(pattern.steps.length,message).toBeGreaterThan(0);
    for(const n of [...pitches(pattern),...pattern.notes]){
     expect(n.midi,message).toBe(standard[n.string]+n.fret);
     expect(n.fret,message).toBeGreaterThanOrEqual(0);
     expect(n.fret,message).toBeLessThanOrEqual(22);
     if(n.passing)expect(mod(n.midi-pitchClass(key)),message).toBe(6);
     else expect(targets,message).toContain(mod(n.midi));
    }
    for(const {note,bend} of pattern.steps.flatMap(s=>s.voices)){
     if(bend===2)expect(targets,message).toContain(mod(note.midi+bend));
    }
    if(!['extension','connect','high-home','double-slide','climb-slide','slide'].includes(pattern.id))
     expect(fretSpan(pattern),message).toBeLessThanOrEqual(4);
   }
  }
 });
 it.each(scales)('moves all lick and move frets together in %s',scale=>{
  const a={...base,scale},patterns=[...licks.map(({id})=>({id,get:(o:LeadOptions)=>lickPattern(id,o)})),
   ...table.flatMap((_,box)=>moveItems.map(({id})=>({id,get:(o:LeadOptions)=>leadMove(id,box,o)})))];
  for(const key of KEYS)for(const {id,get} of patterns){
   const original=pitches(get(a)),shifted=pitches(get({...a,key}));
   const detail=[key,scale,id].join(' · ');
   expect(shifted.map(n=>n.string),detail).toEqual(original.map(n=>n.string));
   const shifts=[...new Set(shifted.map((n,i)=>n.fret-original[i].fret))];
   expect(shifts.length,detail).toBe(1);
   expect(mod(shifts[0]),detail).toBe(mod(pitchClass(key)-pitchClass('A')));
  }
 });
 it.each(Object.entries(TUNING_PRESETS))('fits positions and runs with %s and a capo',(_,open)=>{
  for(const key of KEYS)for(const scale of scales)for(const capo of [2,7,12]){
   const tuning=open.map(n=>n+capo);
   const options={key,scale,capo,tuning};
   const allowed=SCALES[scale].intervals.map(n=>mod(n+pitchClass(key)));
   for(const [box,notes] of pentatonicBoxes(options).entries()){
    expect(Math.max(...notes.map(n=>n.fret))-Math.min(...notes.map(n=>n.fret))).toBeLessThanOrEqual(4);
    expect(notes.every(n=>n.midi===tuning[n.string]+n.fret&&n.fret>=0&&n.fret<=22-capo&&allowed.includes(mod(n.midi)))).toBe(true);
    expect(runPattern('up-down',box,options).steps.length).toBeGreaterThan(0);
   }
  }
 });
 it('retains the measured A minor technique targets',()=>{
  expect(leadMove('full',0,base).steps.map(s=>s.voices.map(v=>[v.note.string,v.note.fret,v.bend,v.note.midi+v.bend!]))).toEqual([[[3,7,2,64]],[[4,8,2,69]]]);
  expect(leadMove('half',0,base).steps[0].voices[0]).toMatchObject({note:{string:4,fret:8,midi:67},bend:1});
  const [bend,ring]=leadMove('unison',0,base).steps[0].voices;
  expect(bend.note.midi+bend.bend!).toBe(ring.note.midi);
 });
});
