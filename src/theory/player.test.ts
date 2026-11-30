import {describe,it,expect,vi} from 'vitest';
const harness=vi.hoisted(()=>({release:undefined as undefined|(()=>void),stopper:undefined as undefined|(()=>void),starts:0,unregistered:false,samples:new Float32Array()}));
vi.mock('../audio/runtime',()=>({audioRuntime:{time:0,unlock:()=>new Promise<void>(resolve=>harness.release=resolve),onStop:(fn:()=>void)=>{harness.stopper=fn;return ()=>harness.unregistered=true},context:{sampleRate:44100,currentTime:0,destination:{},createBuffer:(_:number,length:number)=>({getChannelData:()=>(harness.samples=new Float32Array(length))}),createBufferSource:()=>({connect(){},disconnect(){},start(){harness.starts++},stop(){},onended:null})}}}));
import {ExercisePlayer} from './player';
import {detectPitch} from '../tuner/pitch';
describe('exercise audio ownership',()=>{
 for(const reference of [432,440,446])it('synthesis follows reference A '+reference,async()=>{const p=new ExercisePlayer();const pending=p.play([{midi:69,at:0,duration:.4}],.5,reference,false);harness.release!();await pending;const result=detectPitch(harness.samples.slice(1000,5096),44100);expect(result).not.toBeNull();expect(Math.abs(1200*Math.log2(result!.frequency!/reference))).toBeLessThan(3);p.destroy()});
 it('cancel while audio resume is pending never starts a late exercise',async()=>{harness.starts=0;const p=new ExercisePlayer();const pending=p.play([{midi:69,at:0,duration:.1}],.2,432,false);p.stop();harness.release!();await pending;expect(harness.starts).toBe(0);p.destroy()});
 it('shares global stop and unregisters on leaving the area',async()=>{harness.starts=0;const p=new ExercisePlayer();const pending=p.play([{midi:69,at:0,duration:.1}],.2,446,true);harness.release!();await pending;expect(harness.starts).toBe(1);expect(p.playing).toBe(true);harness.stopper!();expect(p.playing).toBe(false);p.destroy();expect(harness.unregistered).toBe(true)});
 it.each([1,2])('renders a bend that reaches exactly %i semitones',async semitones=>{
  const player=new ExercisePlayer();
  const pending=player.play([{midi:69,at:0,duration:.55,glide:{from:0,to:semitones,seconds:.17}}],.6,440,false);
  harness.release!();
  await pending;
  const samples=harness.samples;
  const start=detectPitch(samples.slice(500,4596),44100);
  const target=detectPitch(samples.slice(10000,14096),44100);
  expect(start!.frequency!).toBeLessThan(target!.frequency!);
  expect(Math.abs(1200*Math.log2(target!.frequency!/(440*2**(semitones/12))))).toBeLessThan(3);
  player.destroy();
 });
});

