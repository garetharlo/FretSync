import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {BackendSelector,BACKEND_STORAGE_KEY,BACKEND_VERSION,CancelledError,type Backend,type StorageLike,type WorkerLike} from './backendSelection';
class MemoryStorage implements StorageLike {values=new Map<string,string>();getItem(k:string){return this.values.get(k)??null}setItem(k:string,v:string){this.values.set(k,v)}removeItem(k:string){this.values.delete(k)}}
type Behavior='ok'|'error'|'hang'|'runhang';
function factory(behavior:Partial<Record<Backend,Behavior>>,seen:Backend[]){return ()=>{
 const worker:WorkerLike={onmessage:null,onerror:null,terminate:vi.fn(),postMessage(message){
  const backend=message.backend as Backend,mode=behavior[backend]||'ok';
  if(message.type==='probe'){seen.push(backend);if(mode==='hang')return;queueMicrotask(()=>worker.onmessage?.({data:mode==='error'?{type:'error',message:'window is not defined'}:{type:'ready'}}))}
  if(message.type==='run'&&mode!=='runhang')queueMicrotask(()=>worker.onmessage?.({data:{type:'done',notes:[],elapsedMs:1}}));
 }};return worker;
}}
const urls={model:'/model/model.json',wasm:'/wasm/'};
const run=(selector:BackendSelector)=>selector.run(new Float32Array(10),urls,()=>{},()=>{});
beforeEach(()=>vi.useFakeTimers());afterEach(()=>vi.useRealTimers());
describe('backend selection',()=>{
 it('skips an immediately failing worker in well under a second',async()=>{const seen:Backend[]=[],selector=new BackendSelector(factory({webgl:'error'},seen)),start=performance.now();const result=await run(selector);expect(result.backend).toBe('wasm');expect(seen).toEqual(['webgl','wasm']);expect(performance.now()-start).toBeLessThan(1000)});
 it('limits a hung startup probe to five seconds rather than 45',async()=>{const seen:Backend[]=[],selector=new BackendSelector(factory({webgl:'hang'},seen)),promise=run(selector);await vi.advanceTimersByTimeAsync(4999);expect(seen).toEqual(['webgl']);await vi.advanceTimersByTimeAsync(1);expect((await promise).backend).toBe('wasm');expect(performance.now()).toBe(5000)});
 it('persists failed and successful methods across a new page instance',async()=>{const storage=new MemoryStorage(),seen:Backend[]=[];await run(new BackendSelector(factory({webgl:'error'},seen),storage));expect(JSON.parse(storage.getItem(BACKEND_STORAGE_KEY)!).lastSuccess).toBe('wasm');seen.length=0;await run(new BackendSelector(factory({},seen),storage));expect(seen).toEqual(['wasm'])});
 it('retry clears remembered results and probes WebGL again',async()=>{const storage=new MemoryStorage(),seen:Backend[]=[],selector=new BackendSelector(factory({webgl:'error'},seen),storage);await run(selector);selector.reset();expect(storage.getItem(BACKEND_STORAGE_KEY)).toBeNull();seen.length=0;await run(selector);expect(seen).toEqual(['webgl','wasm'])});
 it('an app update ignores old preferences',()=>{const storage=new MemoryStorage();storage.setItem(BACKEND_STORAGE_KEY,JSON.stringify({version:'older',failed:{webgl:'bad'},lastSuccess:'wasm'}));expect(new BackendSelector(factory({},[]),storage).order()).toEqual(['webgl','wasm','cpu'])});
 it('keeps the 45-second watchdog for a stalled real transcription',async()=>{const seen:Backend[]=[],selector=new BackendSelector(factory({webgl:'runhang'},seen));const promise=run(selector);await vi.advanceTimersByTimeAsync(5000);expect(seen).toEqual(['webgl']);await vi.advanceTimersByTimeAsync(40000);expect((await promise).backend).toBe('wasm')});
 it('cancels without marking a backend as broken',async()=>{const storage=new MemoryStorage(),selector=new BackendSelector(factory({webgl:'hang'},[]),storage);const promise=run(selector);const assertion=expect(promise).rejects.toBeInstanceOf(CancelledError);selector.cancel();await assertion;expect(storage.getItem(BACKEND_STORAGE_KEY)).toBeNull();expect(vi.getTimerCount()).toBe(0)});
 it('works when browser storage is blocked',async()=>{const storage:StorageLike={getItem(){throw Error('blocked')},setItem(){throw Error('blocked')},removeItem(){throw Error('blocked')}};const selector=new BackendSelector(factory({webgl:'error'},[]),storage);expect((await run(selector)).backend).toBe('wasm');expect(()=>selector.reset()).not.toThrow()});
 it('tries a preferred worker first and falls back if the probe fails',async()=>{
  const seen:Backend[]=[],selector=new BackendSelector(factory({wasm:'error'},seen));
  const result=await selector.run(new Float32Array(10),urls,()=>{},()=>{},undefined,'wasm');
  expect(result.backend).toBe('webgl');
  expect(seen).toEqual(['wasm','webgl']);
 });
 it('validates saved data instead of accepting unknown backend names',()=>{const storage=new MemoryStorage();storage.setItem(BACKEND_STORAGE_KEY,JSON.stringify({version:BACKEND_VERSION,failed:{webgl:'bad',alien:'bad'},lastSuccess:'alien'}));expect(new BackendSelector(factory({},[]),storage).order()).toEqual(['wasm','cpu'])});
});
