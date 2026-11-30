import {describe,expect,it} from 'vitest';
import {cleanupNotes} from './noteCleanup';
import {mapFretboard,mapFretboardWithReport,type NoteEvent} from '../guitar/fretboardMapper';
import {introLength,leadNotes,makeBandMix} from '../../scripts/fixtures/band-mix.mjs';
import {pluckEvidence} from './pluckEvidence';
import {planNotes,quietAt} from '../learn/notePlan';

const note=(midiPitch:number,startTime=0,duration=.4,velocity=.85):NoteEvent=>({midiPitch,startTime,duration,velocity,pitchBend:[]});
describe('band-practice limits',()=>{
 const dense=Array.from({length:10},(_,i)=>note(52+i,i*.02,.6-i*.01,.95-i*.02));
 it.each([1,3,6])('caps the strongest sounding notes at %i throughout the passage',limit=>{
  const options={limit,threshold:.5};
  const filtered=cleanupNotes(dense,options);
  const boundaries=[...new Set(dense.flatMap(n=>[n.startTime,n.startTime+n.duration]))].sort((a,b)=>a-b);
  for(let i=0;i<boundaries.length-1;i++){
   const time=(boundaries[i]+boundaries[i+1])/2;
   const expected=dense.filter(n=>time>=n.startTime&&time<n.startTime+n.duration).slice(0,limit).map(n=>n.midiPitch);
   const shown=filtered.filter(n=>time>=n.startTime&&time<n.startTime+n.duration).map(n=>n.midiPitch);
   expect(shown).toEqual(expected);
  }
 });
 it('keeps a compatible quieter note when the louder two need the same string',()=>{
  const dense=[note(40,0,.4,.95),note(41,0,.4,.9),note(64,0,.4,.84)];
  expect(mapFretboard(dense).map(n=>n.midiPitch)).toEqual([40,64]);
  expect(mapFretboard([...dense].reverse())).toEqual(mapFretboard(dense));
  expect(mapFretboardWithReport(dense).dropped).toBe(1);
 });
 it('prefers frets 5–9 in band Auto after a required open low E',()=>{
  const notes=[40,55,57,59,57,55].map((pitch,i)=>note(pitch,i*.5));
  const result=mapFretboard(notes,undefined,'Auto',{},22,true);
  expect(result[0].position?.fret).toBe(0);
  expect(result.slice(1).map(n=>n.position?.fret)).toEqual([5,7,9,7,5]);
 });
 it('keeps the generated pad and storm intro quiet while recognizing the first pluck',()=>{
  const wav=makeBandMix(),data=new DataView(wav.buffer,wav.byteOffset,wav.byteLength);
  const samples=Float32Array.from({length:(wav.length-44)/2},(_,i)=>data.getInt16(44+i*2,true)/32768);
  const first=leadNotes[0];
  const guesses=[note(57,1.65,.4),note(first.midiPitch,first.startTime-.012,.5)];
  const evidence=guesses.map(guess=>({...guess,attack:pluckEvidence(samples,22050,guess),confirmed:true}));
  const plan=planNotes({notes:evidence,fixes:{}},true,'lead');
  expect(plan.notes.map(n=>n.midiPitch)).toEqual([first.midiPitch]);
  expect(plan.notes[0].startTime).toBeGreaterThanOrEqual(introLength);
  expect(plan.notes[0].startTime).toBeLessThan(introLength+.10);
  expect(quietAt(plan.notes,3)).toBe(true);
  expect(quietAt(plan.notes,6.15)).toBe(false);
 });
});
