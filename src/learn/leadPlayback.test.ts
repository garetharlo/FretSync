import {describe,expect,it} from 'vitest';
import {leadPlayback} from './leadPlayback';
import type {MappedNote} from '../guitar/fretboardMapper';

const note=(startTime:number,duration:number):MappedNote=>({startTime,duration,midiPitch:67,velocity:.9,pitchBend:[0,3],position:null});
const active=(seconds:number)=>Array.from({length:seconds*2},()=>true);

describe('lead playback',()=>{
 it('extends a flash and stops before the next note without retiming bends',()=>{
  const {notes}=leadPlayback([note(.1,.13),note(.7,.13),note(.9,.58)],2,[]);
  expect(notes[0]).toMatchObject({duration:.35,bendDuration:.13});
  expect(notes[1].duration).toBeCloseTo(.2);
  expect(notes[2].duration).toBe(.58);
 });
 it('withholds scattered notes in an active section',()=>{
  const result=leadPlayback([note(2,.13),note(7,.13),note(12,.13)],16,active(16));
  expect(result.notes).toEqual([]);
  expect(result.sparse[14]).toBe(true);
 });
 it('retains sustained phrases and leaves the quiet intro clear',()=>{
  const notes=[note(5,3),note(8,3),note(11,3)];
  const result=leadPlayback(notes,14,[...active(5).map(()=>false),...active(9)]);
  expect(result.notes.map(note=>note.duration)).toEqual([3,3,3]);
  expect(result.sparse.slice(0,10)).not.toContain(true);
 });
 it('ends the last preview note at the boundary and does not flag pending sections',()=>{
  const result=leadPlayback([note(6.85,.13)],20,active(20),4,7);
  expect(result.notes[0].duration).toBeCloseTo(.15);
  expect(result.sparse).not.toContain(true);
 });
});
