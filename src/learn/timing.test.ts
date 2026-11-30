import {describe,expect,it} from 'vitest';
import {addPoint,cleanPoints,mapNotes,mapTime,nudgePoints,removePoint,timingSummary,type SyncPoint} from './timing';

const p=(...v:number[][])=>v as unknown as SyncPoint[];

describe('mapTime',()=>{
 it('leaves time alone with no points',()=>expect(mapTime([],12.3)).toBe(12.3));
 it('moves everything by a constant with one point',()=>{
  const one=p([10,10.5]);
  expect(mapTime(one,0)).toBeCloseTo(.5);expect(mapTime(one,10)).toBeCloseTo(10.5);expect(mapTime(one,100)).toBeCloseTo(100.5);
  expect(mapTime(p([10,9]),4)).toBeCloseTo(3);
 });
 it('stretches linearly between two points and carries the slope on outwards',()=>{
  const two=p([10,10],[20,30]);
  expect(mapTime(two,10)).toBeCloseTo(10);expect(mapTime(two,20)).toBeCloseTo(30);expect(mapTime(two,15)).toBeCloseTo(20);
  expect(mapTime(two,25)).toBeCloseTo(40);expect(mapTime(two,5)).toBeCloseTo(0);
 });
 it('follows each segment of three points',()=>{
  const three=p([0,1],[10,11],[20,41]);
  expect(mapTime(three,5)).toBeCloseTo(6);expect(mapTime(three,15)).toBeCloseTo(26);expect(mapTime(three,30)).toBeCloseTo(71);
 });
 it('never runs backwards: the map only grows',()=>{
  const pts=p([2,3],[9,9.4],[30,52],[31,52.5]);
  let last=-Infinity;
  for(let t=-5;t<60;t+=.25){const m=mapTime(pts,t);expect(m).toBeGreaterThan(last);last=m}
 });
});

describe('adding, removing and cleaning points',()=>{
 it('keeps points in tab order and replaces a point for the same note',()=>{
  let r=addPoint([],20,22);expect(r.ok).toBe(true);
  r=addPoint(r.points,5,6);expect(r.points).toEqual([[5,6],[20,22]]);
  r=addPoint(r.points,20,22.5);expect(r.ok&&r.replaced).toBe(true);expect(r.points).toEqual([[5,6],[20,22.5]]);
 });
 it('refuses a point that would make time run backwards and says so',()=>{
  const r=addPoint(p([5,6],[20,22]),10,23);
  expect(r.ok).toBe(false);
  if(!r.ok)expect(r.message).toMatch(/run backwards/);
  expect(r.points).toEqual([[5,6],[20,22]]);
  expect(addPoint(p([5,6],[20,22]),30,21).ok).toBe(false);
  expect(addPoint(p([5,6],[20,22]),2,6.001).ok).toBe(false);
 });
 it('a tap replaces a plain shift, and a second tap makes a stretch',()=>{
  const shifted=nudgePoints([],.35);
  expect(shifted).toEqual([[0,.35]]);
  const tapped=addPoint(shifted,12,12.6);
  expect(tapped.points).toEqual([[12,12.6]]);
  expect(addPoint(tapped.points,40,41.5).points).toEqual([[12,12.6],[40,41.5]]);
 });
 it('removes a point by position',()=>expect(removePoint(p([1,2],[3,5],[8,9]),1)).toEqual([[1,2],[8,9]]));
 it('cleans stored points: junk dropped, sorted, backwards points dropped',()=>{
  const {points,dropped}=cleanPoints([[10,11],[2,3],'x',[5,50],[20,22],[Infinity,3],[1]]);
  expect(points).toEqual([[2,3],[5,50]]);
  expect(dropped).toBe(5);
  expect(cleanPoints(undefined)).toEqual({points:[],dropped:0});
 });
 it('nudges every point and ends a plain shift that returns to zero',()=>{
  expect(nudgePoints(p([5,6],[20,22]),-.5)).toEqual([[5,5.5],[20,21.5]]);
  expect(nudgePoints([[0,.05]],-.05)).toEqual([]);
 });
});

describe('summary and mapped notes',()=>{
 it('says the shift in plain words',()=>{
  expect(timingSummary([])).toBe('on time');
  expect(timingSummary([[0,.35]])).toBe('Tab moved 0.35 s later');
  expect(timingSummary([[0,-.5]])).toBe('Tab moved 0.5 s earlier');
  expect(timingSummary(p([1,2],[5,9]))).toBe('Tab lined up at 2 points');
 });
 it('maps note starts and lengths, keeps the file time underneath and does not touch the originals',()=>{
  const notes=[{startTime:10,duration:2,midiPitch:60},{startTime:20,duration:1,midiPitch:62,sourceStart:19}];
  const out=mapNotes(notes,p([10,10],[20,30]));
  expect(out[0]).toMatchObject({startTime:10,duration:4,fileStart:10});
  expect(out[1]).toMatchObject({startTime:30,duration:2,fileStart:19,sourceStart:28});
  expect(notes[0]).toEqual({startTime:10,duration:2,midiPitch:60});
  expect(mapNotes(notes,[])).toBe(notes);
 });
});
