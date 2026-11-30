import {describe,expect,it} from 'vitest';
import {laneNotes,layoutLane,laneTicks,loopEdges,noteNear,prepareLane,stateAt,timeAtX,NOW_FRACTION,MAX_NUDGE} from './tabLane';
import {parsePreparedNotes} from './preparedNotes';
import {planNotes} from './notePlan';
import type {MappedNote} from '../guitar/fretboardMapper';

const mapped=(start:number,string:number,fret:number,over:Partial<MappedNote>={}):MappedNote=>({
 startTime:start,duration:.2,midiPitch:40+fret,velocity:.5,pitchBend:[],position:{string,fret},...over
});
const lane=(notes:MappedNote[],pps=140,digit=13)=>prepareLane(laneNotes(notes),pps,digit);

describe('laneNotes',()=>{
 it('puts the high string on the top row and labels frets',()=>{
  const n=laneNotes([mapped(1,5,3),mapped(2,0,0)]);
  expect(n.map(x=>[x.row,x.label])).toEqual([[0,'3'],[5,'0']]);
 });
 it('skips notes without a position and sorts by time',()=>{
  const n=laneNotes([mapped(2,3,5),{...mapped(1,3,5),position:null},mapped(1.5,3,5)]);
  expect(n.map(x=>x.start)).toEqual([1.5,2]);
 });
 it('writes ghost notes in brackets and harmonics in angle brackets',()=>{
  const n=laneNotes([mapped(1,2,5,{technique:['ghost']}),mapped(2,2,12,{technique:['harmonic']})]);
  expect(n.map(x=>x.label)).toEqual(['(5)','<12>']);
 });
 it('adds the capo only to fretted notes when absolute frets are on',()=>{
  const n=laneNotes([mapped(1,2,0),mapped(2,2,3)],2);
  expect(n.map(x=>x.label)).toEqual(['0','5']);
 });
 it('ignores malformed technique fields and defaults a bend with no size to a full bend',()=>{
  const n=laneNotes([mapped(1,2,5,{technique:'bend' as never,bend:'x' as never}),mapped(2,2,5,{technique:['bend','nonsense'] as never})]);
  expect(n[0].technique).toEqual([]);
  expect(n[1].technique).toEqual(['bend']);
  expect(n[1].bend).toBe(2);
 });
 it('keeps no marks on the leftover tail of a note that was cut short',()=>{
  const n=laneNotes([mapped(1.5,2,5,{technique:['bend'],sourceStart:1})]);
  expect(n[0].technique).toEqual([]);
 });
});

describe('layoutLane',()=>{
 const notes=Array.from({length:3000},(_,i)=>mapped(i*.5,i%6,5+i%7));
 const l=lane(notes);
 it('only returns what is in view for the playhead, from a long song',()=>{
  const view=layoutLane(l,600,1000);
  expect(view.items.length).toBeGreaterThan(5);
  expect(view.items.length).toBeLessThan(40);
  for(const item of view.items)expect(item.x).toBeGreaterThan(-200);
  expect(view.nowX).toBeCloseTo(1000*NOW_FRACTION);
 });
 it('draws time proportional to position, with the now line at NOW_FRACTION of the width',()=>{
  const view=layoutLane(lane([mapped(10,2,5),mapped(12,3,5)]),10,1000);
  expect(view.items[0].x).toBeCloseTo(1000*NOW_FRACTION);
  expect(view.items[1].x).toBeCloseTo(1000*NOW_FRACTION+2*140);
 });
 it('moves notes left as the playhead moves right',()=>{
  const a=layoutLane(lane([mapped(10,2,5)]),9,1000).items[0].x,b=layoutLane(lane([mapped(10,2,5)]),9.5,1000).items[0].x;
  expect(a-b).toBeCloseTo(.5*140);
 });
 it('marks notes as past, now or upcoming',()=>{
  const n=laneNotes([mapped(1,2,5),mapped(2,2,7),mapped(3,2,9)]);
  expect(n.map(x=>stateAt(x,2.1))).toEqual(['past','now','future']);
  expect(stateAt(n[0],1)).toBe('now');
  expect(stateAt(n[0],1.2)).toBe('past');
  expect(stateAt(laneNotes([mapped(1,2,5,{duration:.02})])[0],1.05)).toBe('now');
 });
 it('stacks a chord at the same x on different rows',()=>{
  const view=layoutLane(lane([mapped(5,0,3),mapped(5,2,5),mapped(5,4,7)]),5,1000);
  expect(new Set(view.items.map(i=>i.x)).size).toBe(1);
  expect(view.items.map(i=>i.row).sort()).toEqual([1,3,5]);
 });
 it('draws a sustain line for the length of a long note',()=>{
  const view=layoutLane(lane([mapped(5,2,5,{duration:2})]),5,1000);
  expect(view.items[0].tailX-view.items[0].x).toBeCloseTo(2*140);
 });
 it('still draws a long note that started before the left edge',()=>{
  const view=layoutLane(lane([mapped(0,2,5,{duration:30}),...Array.from({length:50},(_,i)=>mapped(1+i,3,5))]),20,1000);
  expect(view.items.some(i=>i.note.start===0&&i.tailX>0)).toBe(true);
 });
 it('links a hammer-on to the previous note on the same string',()=>{
  const view=layoutLane(lane([mapped(1,2,5),mapped(1.2,3,5),mapped(1.4,2,7,{technique:['hammer']})]),1,1000);
  const item=view.items.find(i=>i.note.technique.includes('hammer'))!;
  expect(item.slurFrom).toBeCloseTo(1000*NOW_FRACTION);
 });
});

describe('collision nudge',()=>{
 it('moves a same-string neighbour right so two-digit frets stay legible',()=>{
  const view=layoutLane(lane([mapped(1,1,12),mapped(1.05,1,13)],140,13),1,1000);
  const [a,b]=view.items;
  expect(b.x-a.x).toBeCloseTo(26+4,5);
 });
 it('does not move notes on different strings or notes that are far enough apart',()=>{
  const l=lane([mapped(1,1,12),mapped(1.05,2,13),mapped(3,1,12)]);
  expect([...l.nudge]).toEqual([0,0,0]);
 });
 it('never moves a note further than the limit, and keeps order',()=>{
  const l=lane(Array.from({length:100},(_,i)=>mapped(i*.02,1,12)));
  expect(Math.max(...l.nudge)).toBeLessThanOrEqual(MAX_NUDGE);
  for(let i=1;i<100;i++)expect(l.nudge[i]+i*.02*140).toBeGreaterThanOrEqual(l.nudge[i-1]+(i-1)*.02*140);
 });
 it('gives room for a vibrato wave after the number',()=>{
  const plain=lane([mapped(1,1,5),mapped(1.15,1,5)]),wavy=lane([mapped(1,1,5,{technique:['vibrato']}),mapped(1.15,1,5)]);
  expect(wavy.nudge[1]).toBeGreaterThan(plain.nudge[1]);
 });
});

describe('time marks, loop and pointer helpers',()=>{
 it('makes a tick each second with m:ss every 5 seconds',()=>{
  const t=laneTicks(10,1000,140);
  expect(t.filter(x=>x.label).map(x=>x.label)).toEqual(['0:10','0:15']);
  expect(laneTicks(63,1000,140).find(x=>x.label)?.label).toBe('1:05');
 });
 it('ticks every two seconds when zoomed out and never before the start',()=>{
  const t=laneTicks(1,1000,100);
  expect(t[0].time).toBe(0);
  expect(t[1].time-t[0].time).toBe(2);
 });
 it('shows loop edges only when the loop is not the whole track',()=>{
  expect(loopEdges({start:0,end:100},100,50,1000,140)).toEqual([]);
  const e=loopEdges({start:48,end:52},100,50,1000,140);
  expect(e.map(x=>[x.edge,x.visible])).toEqual([['A',false],['B',true]]);
  expect(e[0].x).toBeCloseTo(1000*NOW_FRACTION-2*140);
  expect(e[1].x).toBeCloseTo(1000*NOW_FRACTION+2*140);
  expect(loopEdges({start:10,end:20},100,50,1000,140).every(x=>!x.visible)).toBe(true);
 });
 it('turns a click position into a time, and snaps to a close note',()=>{
  expect(timeAtX(1000*NOW_FRACTION+140,10,1000,140)).toBeCloseTo(11);
  const view=layoutLane(lane([mapped(11,2,5)]),10,1000);
  expect(noteNear(view,view.items[0].x+8)?.note.start).toBe(11);
  expect(noteNear(view,view.items[0].x+60)).toBeUndefined();
 });
});

describe('technique fields from a notes file reach the lane',()=>{
 const file=(notes:unknown[])=>({format:'fretsync-notes',version:1,title:'t',source:'s',duration:10,notes});
 it('carries bend and techniques through parse, plan and lane',()=>{
  const parsed=parsePreparedNotes(file([{start:1,duration:.4,midi:66,string:2,fret:7,technique:['bend','vibrato'],bend:2}]));
  const plan=planNotes({notes:parsed.notes,fixes:{},prepared:parsed.meta},false,'everything',undefined,undefined,'Auto',22,false,true);
  const [note]=laneNotes(plan.notes);
  expect(note.technique).toEqual(['bend','vibrato']);
  expect(note.bend).toBe(2);
 });
});
