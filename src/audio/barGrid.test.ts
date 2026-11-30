import {describe,expect,it} from 'vitest';
import {barAt,barMarkers,barRange,barStart,loopBars,pulseTempo,type BarGrid} from './barGrid';
import {songTime,type PositionAnchor} from './songTransport';
import {DEFAULT_METRONOME,MetronomeSchedule} from '../metronome/schedule';

describe('the source-time bar grid',()=>{
 const common:BarGrid={bpm:120,beats:4,anchor:.5};

 it('leaves the lead-in unnumbered and maps the recording end to the last complete bar',()=>{
  expect(barAt({...common,anchor:20},4,30)).toBeNull();
  expect(barAt(common,8.5,8.5)).toBe(4);
  expect(barAt(common,9.5,9.5)).toBe(4);
 });
 it('uses the same two-second 6/8 bar as the Metronome at a displayed tempo of 60',()=>{
  const grid:BarGrid={bpm:pulseTempo(60,6),beats:6,anchor:0};
  const schedule=new MetronomeSchedule({...DEFAULT_METRONOME,bpm:60,meter:'6/8',subdivision:3},48000);
  const ticks=Array.from({length:7},()=>schedule.next());
  expect(ticks[6]).toMatchObject({bar:1,beat:0,time:2});
  expect(barStart(grid,2)).toBe(ticks[6].time);
 });

 it('places bar 3 at 4.50s and loops four bars from bar 2 to 10.50s',()=>{
  expect(barStart(common,3)).toBe(4.5);
  expect(barAt(common,4.499)).toBe(2);
  expect(barAt(common,4.5)).toBe(3);
  expect(barRange(common,{first:2,count:4},12)).toEqual([2.5,10.5]);
  expect(loopBars(common,2.5,10.5)).toEqual({first:2,count:4});
  expect(loopBars(common,2.55,10.5)).toBeNull();
  expect(barRange(common,{first:2,count:4},10.49)).toBeNull();
 });

 it.each([
  [{bpm:90,beats:3,anchor:1.25},5.25,[3.25,7.25]],
  [{bpm:180,beats:6,anchor:.75},4.75,[2.75,6.75]]
 ] as const)('places bar lines and loops in %j', (grid,third,range)=>{
  expect(barStart(grid,3)).toBeCloseTo(third,10);
  const loop=barRange(grid,{first:2,count:2},10)!;
  expect(loop[0]).toBeCloseTo(range[0],10);
  expect(loop[1]).toBeCloseTo(range[1],10);
 });

 it('allows a decimal tempo without rounding the source position',()=>{
  const grid:BarGrid={bpm:112.5,beats:4,anchor:.25};
  expect(barStart(grid,4)).toBeCloseTo(6.65,10);
  expect(barAt(grid,6.65)).toBe(4);
  expect(barRange(grid,{first:4,count:3},15)?.[1]).toBeCloseTo(13.05,10);
 });

 it('hits the same source bar and snaps the same A/B points at 50%, 75% and 100%',()=>{
  const timings=[[.5,8],[.75,16/3],[1,4]];
  for(const [rate,elapsed] of timings){
   const clock:PositionAnchor={type:'position',revision:1,position:.5,contextTime:10,advancesAt:10,playing:true,rate};
   const playhead=songTime(clock,10+elapsed,12);
   expect(barMarkers(common,0,10,500).filter(m=>m.downbeat).map(m=>m.time)).toEqual([.5,2.5,4.5,6.5,8.5]);
   expect(barAt(common,playhead)).toBe(3);
   expect(barRange(common,{first:barAt(common,playhead)!,count:2},12)).toEqual([4.5,8.5]);
  }
 });

 it('shows beat ticks when zoomed in, keeping source bar numbers',()=>{
  expect(barMarkers(common,2.6,4.6,300).map(m=>[m.time,m.bar,m.downbeat])).toEqual([
   [3,2,false],[3.5,2,false],[4,2,false],[4.5,3,true]
  ]);
  expect(barMarkers(common,0,10,120).every(m=>m.downbeat)).toBe(true);
 });

 it('matches every numbered line to within 10 ms of an independently generated click track',()=>{
  const rate=8000,clicks=new Float32Array(rate*13);
  for(let index=0;index<20;index++)clicks[4000+index*4800]=1;
  const grid:BarGrid={bpm:100,beats:4,anchor:.5};
  const bars=barMarkers(grid,0,12.4,800).filter(m=>m.downbeat);
  expect(bars.map(m=>m.bar)).toEqual([1,2,3,4,5]);
  const onsets=Array.from(clicks.keys()).filter(i=>clicks[i]&&((i-4000)/4800)%4===0);
  expect(onsets).toHaveLength(bars.length);
  bars.forEach((bar,index)=>expect(Math.abs(bar.time-onsets[index]/rate)).toBeLessThan(.01));
 });
});
