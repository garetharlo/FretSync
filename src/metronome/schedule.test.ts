import {describe,it,expect} from 'vitest';
import {MetronomeSchedule,normalizeMetronome,METERS,tappedBpm} from './schedule';
describe('audio-clock metronome schedule',()=>{
 for(const meter of Object.keys(METERS))for(const bpm of [30,127,260])it(`has <1ms timestamp drift over five minutes at ${bpm} ${meter}`,()=>{const config=normalizeMetronome({bpm,meter:meter as keyof typeof METERS,subdivision:3}),schedule=new MetronomeSchedule(config,48000);let index=0,maxError=0;while(schedule.nextFrame<=48000*300){const event=schedule.next();maxError=Math.max(maxError,Math.abs(event.time-index*60/(bpm*3)));index++}expect(maxError).toBeLessThan(.001)});
 it('increases only at the requested bar boundary and clamps at target',()=>{const schedule=new MetronomeSchedule(normalizeMetronome({bpm:100,trainer:true,barsPerStep:2,increment:7,target:110,meter:'4/4'}),44100);const events=Array.from({length:25},()=>schedule.next());expect(events[7].bpm).toBe(100);expect(events[8].bpm).toBe(107);expect(events[16].bpm).toBe(110);expect(events[24].bpm).toBe(110)});
 it('uses dotted-quarter beats in compound meters',()=>{const c=normalizeMetronome({meter:'6/8',bpm:60});expect(c.subdivision).toBe(3);const schedule=new MetronomeSchedule(c,48000);const ticks=Array.from({length:7},()=>schedule.next());expect(ticks[3].time).toBeCloseTo(1);expect(ticks[6].bar).toBe(1);expect(ticks[6].time).toBeCloseTo(2)});
 it('rejects invalid settings and taps',()=>{expect(normalizeMetronome({bpm:999}).bpm).toBe(260);expect(tappedBpm([0,500,1000,1500])).toBe(120);expect(tappedBpm([0])).toBeNull()});
});
