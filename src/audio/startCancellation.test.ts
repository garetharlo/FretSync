import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {Tuner} from '../tuner/tuner';
import {Metronome} from '../metronome/metronome';
import {DEFAULT_METRONOME} from '../metronome/schedule';
import {microphone} from './microphone';

const doubles=vi.hoisted(()=>{
 const stoppers=new Set<()=>void>();
 return {
  stoppers,unlock:vi.fn<()=>Promise<void>>(),addModule:vi.fn<()=>Promise<void>>(),
  request:vi.fn<()=>Promise<MediaStream>>(),nodeCreated:vi.fn(),send:vi.fn(),disconnect:vi.fn(),
  createMediaStreamSource:vi.fn(),createGain:vi.fn()
 };
});
vi.mock('./runtime',()=>({audioRuntime:{
 onStop:(stop:()=>void)=>doubles.stoppers.add(stop),unlock:doubles.unlock,
 context:{audioWorklet:{addModule:doubles.addModule},destination:{},createMediaStreamSource:doubles.createMediaStreamSource,
  createGain:doubles.createGain}
}}));
vi.mock('./microphone',async importOriginal=>{
 const module=await importOriginal<typeof import('./microphone')>();
 return {...module,microphone:new module.MicrophoneManager(doubles.request)};
});

function pending<T>(){
 let resolve!:(value:T)=>void;
 const promise=new Promise<T>(done=>{resolve=done});
 return {promise,resolve};
}
function stream(){
 const stop=vi.fn();
 return {media:{active:true,getTracks:()=>[{stop,addEventListener:vi.fn()}]} as unknown as MediaStream,stop};
}
function leave(){doubles.stoppers.forEach(stop=>stop())}
beforeEach(()=>{
 vi.resetAllMocks();
 doubles.unlock.mockResolvedValue(undefined);
 doubles.addModule.mockResolvedValue(undefined);
 doubles.createMediaStreamSource.mockReturnValue({connect:vi.fn(),disconnect:vi.fn()});
 doubles.createGain.mockReturnValue({gain:{value:1},connect:vi.fn(),disconnect:vi.fn()});
 vi.stubGlobal('AudioWorkletNode',class {
  constructor(){doubles.nodeCreated()}
  connect=vi.fn();
  disconnect=doubles.disconnect;
  port={postMessage:doubles.send,close:vi.fn(),onmessage:null};
 });
});
afterEach(()=>{leave();doubles.stoppers.clear();vi.unstubAllGlobals()});

describe('leaving an audio tool during startup',()=>{
 it('never asks for the mic if Tuner was left during audio unlock',async()=>{
  const unlock=pending<void>();
  doubles.unlock.mockReturnValueOnce(unlock.promise);
  const start=new Tuner().start();
  leave();
  unlock.resolve();
  expect(await start).toBe(false);
  expect(doubles.request).not.toHaveBeenCalled();
  expect(microphone.state).toBe('off');
 });
 it('stops a permission grant that arrives after leaving Tuner',async()=>{
  const request=pending<MediaStream>(),{media,stop}=stream();
  doubles.request.mockReturnValueOnce(request.promise);
  const start=new Tuner().start();
  await vi.waitFor(()=>expect(doubles.request).toHaveBeenCalledOnce());
  leave();
  request.resolve(media);
  expect(await start).toBe(false);
  expect(stop).toHaveBeenCalledOnce();
  expect(doubles.nodeCreated).not.toHaveBeenCalled();
  expect(microphone.state).toBe('off');
 });
 it('releases the acquired mic while the Tuner worklet is loading',async()=>{
  const registration=pending<void>(),{media,stop}=stream();
  doubles.request.mockResolvedValueOnce(media);
  doubles.addModule.mockReturnValueOnce(registration.promise);
  const start=new Tuner().start();
  await vi.waitFor(()=>expect(doubles.addModule).toHaveBeenCalledOnce());
  leave();
  registration.resolve();
  expect(await start).toBe(false);
  expect(stop).toHaveBeenCalledOnce();
  expect(doubles.createMediaStreamSource).not.toHaveBeenCalled();
  expect(doubles.nodeCreated).not.toHaveBeenCalled();
  expect(microphone.state).toBe('off');
 });
 it('releases the live microphone and reports an active pitch worker error',async()=>{
  const {media,stop}=stream();
  doubles.request.mockResolvedValueOnce(media);
  let worker!:WorkerDouble;
  class WorkerDouble {
   onerror?: (event:{preventDefault():void})=>void;
   terminate=vi.fn();
   constructor(){worker=this}
  }
  vi.stubGlobal('Worker',WorkerDouble);
  const tuner=new Tuner();
  tuner.onFailure=vi.fn();
  expect(await tuner.start()).toBe(true);
  expect(microphone.state).toBe('listening');
  worker.onerror?.({preventDefault:vi.fn()});
  expect(worker.terminate).toHaveBeenCalledOnce();
  expect(stop).toHaveBeenCalledOnce();
  expect(microphone.state).toBe('off');
  expect(tuner.onFailure).toHaveBeenCalledOnce();
 });
 it.each(['unlock','addModule'] as const)('does not connect or start Metronome after leaving during %s',async phase=>{
  const waiting=pending<void>();
  doubles[phase].mockReturnValueOnce(waiting.promise);
  const metro=new Metronome(),start=metro.start(DEFAULT_METRONOME);
  await vi.waitFor(()=>expect(doubles[phase]).toHaveBeenCalledOnce());
  leave();
  waiting.resolve();
  expect(await start).toBe(false);
  expect(metro.playing).toBe(false);
  expect(doubles.nodeCreated).not.toHaveBeenCalled();
  expect(doubles.send).not.toHaveBeenCalled();
 });
 it('disconnects an already started Metronome when leaving',async()=>{
  const metro=new Metronome();
  expect(await metro.start(DEFAULT_METRONOME)).toBe(true);
  leave();
  expect(metro.playing).toBe(false);
  expect(doubles.send).toHaveBeenLastCalledWith({type:'stop'});
  expect(doubles.disconnect).toHaveBeenCalledOnce();
 });
});
