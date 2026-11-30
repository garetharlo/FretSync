import {afterAll,beforeAll,describe,it,expect,vi} from 'vitest';
import {IDBFactory} from 'fake-indexeddb';
import type {FretSource} from './source.worklet';
import {songTime,type LoopPass,type PositionAnchor,type SourceAction,type SourceReport} from './songTransport';
import {closeDatabase,getRecord,putRecord,type SongRecord} from '../storage/database';
import {saveCompletedPass} from './practiceProgress';
import {Player} from './player';

const sampleRate=48000;
let Processor:typeof FretSource;
class Port {
 onmessage:((event:{data:unknown})=>void)|null=null;
 messages:SourceReport[]=[];
 postMessage(message:SourceReport){this.messages.push(structuredClone(message))}
}
beforeAll(async()=>{
 vi.stubGlobal('AudioWorkletProcessor',class {port=new Port()});
 vi.stubGlobal('sampleRate',sampleRate);
 vi.stubGlobal('currentFrame',0);
 vi.stubGlobal('registerProcessor',(_name:string,processor:typeof FretSource)=>{Processor=processor});
 await import('./source.worklet');
});
afterAll(()=>vi.unstubAllGlobals());

function harness(loadFixture=true){
 const processor=new Processor(),port=processor.port as unknown as Port;
 let currentFrame=0,revision=0;
 const send=(command:SourceAction)=>port.onmessage!({data:{...command,revision:++revision}});
 const wave=Float32Array.from({length:2*sampleRate},(_,i)=>.25*Math.sin(2*Math.PI*440*i/sampleRate));
 if(loadFixture){
  send({type:'load',channels:[wave],sampleRate,hash:'practice',loadId:1});
  send({type:'settings',start:1,end:1.25,loop:true,bpm:120,count:false});
  send({type:'seek',time:1});
  send({type:'rate',rate:.5});
 }
 const render=(frames:number)=>{
  const result=new Float32Array(frames);
  for(let i=0;i<frames;i+=128){
   const length=Math.min(128,frames-i);
   vi.stubGlobal('currentFrame',currentFrame);
   processor.process([],[[result.subarray(i,i+length),new Float32Array(length)]]);
   currentFrame+=length;
  }
  return result;
 };
 const loops=()=>port.messages.filter((m):m is LoopPass=>m.type==='loop');
 const anchor=()=>port.messages.findLast((m):m is PositionAnchor=>m.type==='position')!;
 return {send,render,loops,anchor,wave,port};
}

describe('song transport on the audio thread',()=>{
 it('renders a quarter-second source region in half a second at 50%',()=>{
  const h=harness();
  h.send({type:'play',count:false});
  h.render(24000);
  expect(h.loops()).toHaveLength(0);
  h.render(1);
  expect(h.loops()).toHaveLength(1);
  expect(h.anchor().position).toBeCloseTo(1+.5/sampleRate,8);
 });
 it('renders four count-in beats before consuming source',()=>{
  const h=harness();
  h.send({type:'settings',start:1,end:1.25,loop:true,bpm:120,count:true});
  h.send({type:'play',count:true});
  h.render(192000);
  expect(h.anchor().position).toBe(1);
  h.send({type:'rate',rate:.5});
  h.render(1);
  expect(h.anchor().position).toBeGreaterThan(1);
 });
 it('counts in six eighth notes at the selected bar tempo and counts only clean audio passes',()=>{
  const h=harness();
  h.send({type:'settings',start:0,end:2,loop:true,bpm:180,beatsPerBar:6,count:true});
  h.send({type:'seek',time:0});
  h.send({type:'trainer',id:1,state:{speed:50,target:55,increment:5,loopsPerStep:1,passes:0,rejected:false}});
  h.send({type:'play',count:true});
  const count=h.render(192000);
  for(let i=0;i<6;i++){
   expect(Math.abs(count[i*32000+1])).toBeGreaterThan(.01);
   expect(count[i*32000+24000]).toBe(0);
  }
  expect(h.anchor().position).toBe(0);
  expect(h.loops()).toHaveLength(0);
  h.render(192000);
  expect(h.loops()).toHaveLength(0);
  h.render(1);
  expect(h.loops().map(pass=>[pass.clean,pass.completedSpeed,pass.trainer?.speed])).toEqual([[true,50,55]]);
  expect(h.anchor().position).toBe(0);
  expect(h.anchor().advancesAt-h.anchor().contextTime).toBeCloseTo(6*60/(180*.55),4);
 });
 it('changes the remaining count-in time after a rate edit without moving the source',()=>{
  const h=harness();
  h.send({type:'settings',start:1,end:1.25,loop:true,bpm:120,count:true});
  h.send({type:'play',count:true});
  h.render(48000);
  h.send({type:'rate',rate:1});
  h.render(72000);
  expect(h.anchor().position).toBe(1);
  h.send({type:'rate',rate:1});
  h.render(1);
  expect(h.anchor().position).toBeCloseTo(1+1/sampleRate,8);
 });
 it('requires two passes on the new phrase and restarts an interrupted count-in',()=>{
  const h=harness();
  h.send({type:'rate',rate:1});
  h.send({type:'settings',start:1,end:1.25,loop:true,bpm:120,count:true});
  h.send({type:'trainer',id:1,state:{speed:100,target:110,increment:5,loopsPerStep:2,passes:0,rejected:false}});
  h.send({type:'play',count:false});
  h.render(12001);
  expect(h.loops()[0].trainer?.passes).toBe(1);
  h.render(6000);
  h.send({type:'settings',start:1.25,end:1.5,loop:true,bpm:120,count:true});
  h.send({type:'seek',time:1.25});
  h.render(60000);
  expect(h.loops()).toHaveLength(1);
  expect(h.anchor().position).toBe(1.25);
  h.render(48001);
  expect(h.loops()[1].trainer).toMatchObject({speed:100,passes:1});
  h.render(108000);
  expect(h.loops()[2].trainer).toMatchObject({speed:105,passes:0});
 });
 it('resets pass credit when seeking beyond the loop',()=>{
  const h=harness();
  h.send({type:'rate',rate:1});
  h.send({type:'trainer',id:1,state:{speed:100,target:110,increment:5,loopsPerStep:2,passes:0,rejected:false}});
  h.send({type:'play',count:false});
  h.render(12001);
  h.send({type:'seek',time:1.4});
  h.send({type:'seek',time:1});
  h.render(12001);
  expect(h.loops().map(pass=>pass.trainer?.passes)).toEqual([1,1]);
 });
 it('changes the very first sample of the third pass to 55% without any screen-thread reply',()=>{
  const h=harness();
  h.send({type:'trainer',id:1,state:{speed:50,target:100,increment:5,loopsPerStep:2,passes:0,rejected:false}});
  h.send({type:'play',count:false});
  h.render(48000);
  expect(h.loops()).toHaveLength(1);
  h.render(1);
  expect(h.loops().map(loop=>loop.trainer?.speed)).toEqual([50,55]);
  expect(h.anchor().position).toBeCloseTo(1+.55/sampleRate,8);
  expect(h.anchor().contextTime).toBeCloseTo(48001/sampleRate,8);
 });
 it('does not count a partial or rejected pass toward the speed increase',()=>{
  const h=harness();
  h.send({type:'trainer',id:1,state:{speed:50,target:100,increment:5,loopsPerStep:1,passes:0,rejected:false}});
  h.send({type:'seek',time:1.125});
  h.send({type:'play',count:false});
  h.render(12001);
  h.send({type:'reject'});
  h.render(24000);
  h.render(24000);
  expect(h.loops().map(loop=>[loop.clean,loop.trainer?.speed])).toEqual([[false,50],[false,50],[true,55]]);
 });
 it.each([.4,.75,1.2])('preserves a 440 Hz tone at %sx',rate=>{
  const h=harness();
  h.send({type:'rate',rate});
  h.send({type:'play',count:false});
  const audio=h.render(7200);
  let rising=0;
  for(let i=1201;i<6001;i++)if(audio[i-1]<0&&audio[i]>=0)rising++;
  expect(Math.abs(rising-44)).toBeLessThanOrEqual(2);
 });
 it('uses the audio-clock timestamp even when the message was delivered late',()=>{
  const anchor:PositionAnchor={type:'position',revision:2,position:1,contextTime:7,advancesAt:7.2,playing:true,rate:.5};
  expect(songTime(anchor,7.1,2)).toBe(1);
  expect(songTime(anchor,7.4,2)).toBeCloseTo(1.1);
  expect(songTime(anchor,10,2)).toBe(2);
 });
 it('delivers four queued passes through Player and catches up to 60% after a delayed delivery',async()=>{
  const h=harness(false);
  vi.stubGlobal('window',{AudioContext:class{
   currentTime=0;
   destination={};
   audioWorklet={addModule:async()=>{}};
   async resume(){}
  }});
  let deliver:(report:SourceReport)=>void=()=>{};
  vi.stubGlobal('AudioWorkletNode',class{
   port={
    postMessage:(command:SourceAction)=>h.port.onmessage!({data:structuredClone(command)}),
    set onmessage(listener:(event:{data:SourceReport})=>void){deliver=report=>listener({data:report})}
   };
   connect(){}
  });
  const player=new Player();
  const heard: [number,number][]=[];
  player.onLoop=(event,current)=>{if(current)heard.push([event.trainer!.speed,event.trainer!.passes])};
  const ready=await player.prepare({
   sampleRate,numberOfChannels:1,duration:2,getChannelData:()=>h.wave
  } as unknown as AudioBuffer);
  ready('practice');
  player.loopStart=1;player.loopEnd=1.25;player.countIn=false;
  player.settings();
  player.seek(1);
  player.setTrainer({speed:50,target:100,increment:5,loopsPerStep:2,passes:0,rejected:false});
  await player.play();
  h.render(2*24000+2*Math.ceil(12000/.55)+1);
  expect(h.loops().map(loop=>loop.trainer?.speed)).toEqual([50,55,55,60]);
  expect(heard).toEqual([]);
  expect(player.rate).toBe(.5);
  for(const message of h.port.messages)deliver(message);
  expect(heard).toEqual([[50,1],[55,0],[55,1],[60,0]]);
  expect(player.rate).toBe(.6);
 });
 it('saves the completed speed, not the next trainer target',async()=>{
  vi.stubGlobal('indexedDB',new IDBFactory());
  vi.stubGlobal('window',new EventTarget());
  try{
   const song:SongRecord={hash:'practice',name:'Test',type:'',size:0,duration:2,createdAt:1,lastOpened:1,
    notes:'',tuningName:'Standard',capo:0,speedReached:0};
   await putRecord('songs',song.hash,song);
   const h=harness();
   h.send({type:'trainer',id:1,state:{speed:60,target:65,increment:5,loopsPerStep:1,passes:0,rejected:false}});
   h.send({type:'play',count:false});
   h.render(20001);
   await saveCompletedPass(h.loops()[0]);
   expect((await getRecord<SongRecord>('songs',song.hash))?.speedReached).toBe(60);
  }finally{await closeDatabase()}
 });
 it('reports a complete unlooped track, and skips an unlooped excerpt',()=>{
  const h=harness();
  h.send({type:'settings',start:0,end:2,loop:false,bpm:120,count:false});
  h.send({type:'rate',rate:1});
  h.send({type:'seek',time:0});
  h.send({type:'play',count:false});
  h.render(96001);
  expect(h.loops().map(pass=>[pass.clean,pass.completedSpeed])).toEqual([[true,100]]);
  h.send({type:'settings',start:0,end:1,loop:false,bpm:120,count:false});
  h.send({type:'seek',time:0});
  h.send({type:'play',count:false});
  h.render(48001);
  expect(h.loops()).toHaveLength(1);
 });
});
