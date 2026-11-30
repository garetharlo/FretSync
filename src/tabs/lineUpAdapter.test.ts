import {describe,expect,it,vi} from 'vitest';
import {LineUpCancelled,lineUpTimeoutMs,mergeTies,noLineUp,runLineUp,toMono,type LineUpInput,type LineUpMessage,type LineUpWorker,type TabNote} from './lineUpAdapter';

const note=(start:number,over:Partial<TabNote>={}):TabNote=>({start,duration:0.5,midi:60,string:2,fret:1,technique:[],...over});
const input=(notes:TabNote[]):LineUpInput=>({tabNotes:notes,tabTotalSeconds:10,audio:new Float32Array(100),sampleRate:8000});

describe('mergeTies (a port of merge_ties in tab_to_notes.py)',()=>{
 it('extends the earlier note over a tie on the same string and pitch, and drops dead notes',()=>{
  const out=mergeTies([note(0,{duration:1}),note(1,{duration:1,technique:['tie']}),note(2,{technique:['dead']}),note(3)]);
  expect(out).toHaveLength(2);
  expect(out[0]).toMatchObject({start:0,duration:2});
  expect(out[1].start).toBe(3);
 });
 it('keeps a tie with nothing to tie to as an ordinary note (no tie flag left)',()=>{
  const out=mergeTies([note(5,{technique:['tie','vibrato']})]);
  expect(out).toEqual([note(5,{technique:['vibrato']})]);
 });
 it('does not tie across a different string, a different pitch or a gap over 0.06 s',()=>{
  expect(mergeTies([note(0),note(0.5,{string:3,technique:['tie']})])).toHaveLength(2);
  expect(mergeTies([note(0),note(0.5,{midi:61,technique:['tie']})])).toHaveLength(2);
  expect(mergeTies([note(0),note(0.7,{technique:['tie']})])).toHaveLength(2);
  expect(mergeTies([note(0),note(0.55,{technique:['tie']})])).toHaveLength(1);
 });
 it('sorts by start then string and never changes the notes it was given',()=>{
  const given=[note(1,{string:3}),note(1,{string:1}),note(0)];
  const copy=JSON.stringify(given);
  expect(mergeTies(given).map(n=>[n.start,n.string])).toEqual([[0,2],[1,1],[1,3]]);
  expect(JSON.stringify(given)).toBe(copy);
 });
});

describe('the fallback is explicit',()=>{
 it('noLineUp keeps the tab\'s own times, says engine fallback, confidence 0, and carries the warning',()=>{
  const out=noLineUp({tabNotes:[note(1.25)],tabTotalSeconds:3});
  expect(out.engine).toBe('fallback');
  expect(out.confidence).toBe(0);
  expect(out.notes).toEqual([note(1.25)]);
  expect(out.warnings).toEqual(['Timing not lined up yet, use Timing']);
  expect(out.knots).toEqual([]);
  expect(out.fit).toEqual({ratio:1,offset:0});
 });
});

class FakeWorker implements LineUpWorker{
 onmessage:LineUpWorker['onmessage']=null;onerror:LineUpWorker['onerror']=null;terminated=false;received:unknown;transferred:Transferable[]|undefined;
 constructor(private script:(w:FakeWorker)=>void){}
 postMessage(message:unknown,transfer?:Transferable[]){this.received=message;this.transferred=transfer;queueMicrotask(()=>this.script(this))}
 terminate(){this.terminated=true}
 say(data:LineUpMessage){this.onmessage?.({data})}
}
const result={knots:[[0,0.1]] as [number,number][],extRatio:1.01,notes:[note(0.1)],confidence:0.8,sections:[],unconfirmed:[[2,4]] as [number,number][],fit:{ratio:1,offset:0.1},warnings:[]};

describe('runLineUp talks to the worker',()=>{
 it('reports progress, hands the audio over without copying it, and resolves with the engine\'s answer',async()=>{
  const seen:number[]=[];let worker!:FakeWorker;
  const data=input([note(0)]);
  const out=await runLineUp(data,f=>seen.push(f),()=>worker=new FakeWorker(w=>{w.say({type:'progress',fraction:0.25});w.say({type:'progress',fraction:7});w.say({type:'done',result})}));
  expect(seen).toEqual([0.25,1]);
  expect(out.engine).toBe('engine');
  expect(out.confidence).toBe(0.8);
  expect(out.unconfirmed).toEqual([[2,4]]);
  expect(worker.terminated).toBe(true);
  expect(worker.transferred).toHaveLength(1);
 });
 it('uses the explicit fallback when the engine is missing',async()=>{
  const out=await runLineUp(input([note(2)]),undefined,()=>new FakeWorker(w=>w.say({type:'missing'})));
  expect(out.engine).toBe('fallback');
  expect(out.warnings).toContain('Timing not lined up yet, use Timing');
  expect(out.notes[0].start).toBe(2);
 });
 it('never hides a failure inside the engine behind the fallback',async()=>{
  await expect(runLineUp(input([note(2)]),undefined,()=>new FakeWorker(w=>w.say({type:'error',message:'boom'})))).rejects.toThrow('boom');
 });
});

describe('a stuck, crashed or cancelled line-up',()=>{
 it('a worker crash or a worker that cannot be made fails; it is not reported as a tab placed at its own times',async()=>{
  await expect(runLineUp(input([note(2)]),undefined,()=>new FakeWorker(w=>w.onerror?.({message:'load failed'})))).rejects.toThrow(/stopped unexpectedly/);
  await expect(runLineUp(input([note(2)]),undefined,()=>{throw new Error('no workers')})).rejects.toThrow('no workers');
 });
 it('Cancel terminates the worker and rejects as cancelled',async()=>{
  let worker!:FakeWorker;const controller=new AbortController();
  const run=runLineUp(input([note(0)]),undefined,()=>worker=new FakeWorker(()=>{}),{signal:controller.signal});
  controller.abort();
  await expect(run).rejects.toBeInstanceOf(LineUpCancelled);
  expect(worker.terminated).toBe(true);
  await expect(runLineUp(input([note(0)]),undefined,()=>new FakeWorker(()=>{}),{signal:controller.signal})).rejects.toBeInstanceOf(LineUpCancelled);
 });
 it('a line-up that never answers is stopped after the time limit',async()=>{
  vi.useFakeTimers();
  try{
   let worker!:FakeWorker;
   const run=runLineUp(input([note(0)]),undefined,()=>worker=new FakeWorker(()=>{}),{timeoutMs:5000});
   const seen=expect(run).rejects.toThrow(/too long/);
   await vi.advanceTimersByTimeAsync(5001);
   await seen;
   expect(worker.terminated).toBe(true);
  }finally{vi.useRealTimers()}
 });
 it('the default limit is at least 120 s and grows to 3 times a long recording',()=>{
  expect(lineUpTimeoutMs({audio:new Float32Array(8000*10),sampleRate:8000})).toBe(120000);
  expect(lineUpTimeoutMs({audio:new Float32Array(8000*100),sampleRate:8000})).toBe(300000);
 });
});

describe('toMono',()=>{
 it('averages channels and copies a single channel',()=>{
  const a=new Float32Array([1,0.5]),b=new Float32Array([0,0.5]);
  expect([...toMono([a,b])]).toEqual([0.5,0.5]);
  const one=toMono([a]);expect(one).not.toBe(a);expect([...one]).toEqual([1,0.5]);
 });
});
