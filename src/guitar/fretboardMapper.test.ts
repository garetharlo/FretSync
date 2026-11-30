import {describe,it,expect} from 'vitest';
import {mapFretboard,TUNINGS,NoteEvent} from './fretboardMapper';
const note=(midiPitch:number,startTime:number):NoteEvent=>({midiPitch,startTime,duration:.4,velocity:.8,pitchBend:[]});
describe('ergonomic mapping',()=>{
 it('maps a C major scale to valid nearby positions',()=>{const result=mapFretboard([60,62,64,65,67,69,71,72].map((m,i)=>note(m,i)));expect(Math.max(...result.map(n=>n.position!.fret))-Math.min(...result.map(n=>n.position!.fret))).toBeLessThanOrEqual(4);result.forEach((n,i)=>{expect(n.position).not.toBeNull();const p=n.position!;expect(TUNINGS.Standard[p.string]+p.fret).toBe(n.midiPitch);expect(p.fret).toBeLessThanOrEqual(22);if(i)expect(Math.abs(p.fret-result[i-1].position!.fret)).toBeLessThanOrEqual(4)})});
 it('maps an F barre triad to separate strings with no stretch over four frets',()=>{const result=mapFretboard([53,57,60].map(m=>note(m,0)),TUNINGS.Standard,'Open');const ps=result.map(n=>n.position!);expect(ps.every(Boolean)).toBe(true);expect(new Set(ps.map(p=>p.string)).size).toBe(3);const frets=ps.map(p=>p.fret);expect(Math.max(...frets)-Math.min(...frets)).toBeLessThanOrEqual(4);result.forEach(n=>expect(TUNINGS.Standard[n.position!.string]+n.position!.fret).toBe(n.midiPitch))});
 it('keeps C3 to C4 in open position',()=>{const result=mapFretboard([48,50,52,53,55,57,59,60].map((m,i)=>note(m,i)));expect(result).toHaveLength(8);expect(result.every(n=>n.position!.fret<=3)).toBe(true)});
 it('marks pitches outside the instrument as unplayable',()=>expect(mapFretboard([note(20,0)])).toHaveLength(0));
 it('separates overlapping B3 and C4 whose attacks are 100 ms apart',()=>{
  const result=mapFretboard([{...note(59,0),duration:1},{...note(60,.1),duration:1}]);
  expect(result).toHaveLength(2);
  expect(result[0].position!.string).not.toBe(result[1].position!.string);
 });
 it('holds an A2 bass under later melody notes without reusing its string',()=>{
  const result=mapFretboard([{...note(45,0),duration:2},note(46,.1),note(47,.6),note(48,1.1)]);
  expect(result).toHaveLength(4);
  expect(result.slice(1).every(n=>n.position!.string!==result[0].position!.string)).toBe(true);
 });
 it('permits a legato note with a 20 ms tail on the only playable string',()=>{
  const result=mapFretboard([{...note(40,0),duration:.08},{...note(41,.06),duration:.08}]);
  expect(result.map(n=>n.position)).toEqual([{string:0,fret:0},{string:0,fret:1}]);
 });
});

