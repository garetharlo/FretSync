import packageInfo from '../../package.json';
import type {NoteEvent} from '../guitar/fretboardMapper';
export type Backend='webgl'|'wasm'|'cpu';
export type TranscriptionPhase='probe'|'run'|'notes';
export const BACKEND_VERSION=packageInfo.version;
export const BACKEND_STORAGE_KEY='fretsync.backends';
export const PROBE_TIMEOUT_MS=5000;
export const RUN_TIMEOUT_MS=45000;
export interface BackendPreferences {version:string;failed:Partial<Record<Backend,string>>;lastSuccess?:Backend}
export interface StorageLike {getItem(key:string):string|null;setItem(key:string,value:string):void;removeItem(key:string):void}
export interface WorkerLike {
 onmessage:((event:{data:any})=>void)|null;
 onerror:((event:{message:string;preventDefault?:()=>void})=>void)|null;
 postMessage(message:any,transfer?:Transferable[]):void;
 terminate():void;
}
export interface BackendResult {notes:NoteEvent[];backend:Backend;elapsedMs:number;mix?:boolean}
export class CancelledError extends Error {constructor(){super('Transcription cancelled.')}}
const backends:Backend[]=['webgl','wasm','cpu'];
export class BackendSelector {
 private preferences:BackendPreferences;
 private cancelActive:(()=>void)|undefined;
 failures:string[]=[];
 constructor(private createWorker:()=>WorkerLike,private storage?:StorageLike){this.preferences=this.read()}
 private read():BackendPreferences {
  try{const value=JSON.parse(this.storage?.getItem(BACKEND_STORAGE_KEY)||'null');if(value?.version===BACKEND_VERSION&&value.failed&&typeof value.failed==='object')return {version:BACKEND_VERSION,failed:Object.fromEntries(backends.filter(b=>typeof value.failed[b]==='string').map(b=>[b,value.failed[b]])),lastSuccess:backends.includes(value.lastSuccess)?value.lastSuccess:undefined}}catch{}
  return {version:BACKEND_VERSION,failed:{}};
 }
 private save(){try{this.storage?.setItem(BACKEND_STORAGE_KEY,JSON.stringify(this.preferences))}catch{}}
 reset(){this.cancel();this.preferences={version:BACKEND_VERSION,failed:{}};this.failures=[];try{this.storage?.removeItem(BACKEND_STORAGE_KEY)}catch{}}
 cancel(){this.cancelActive?.()}
 order():Backend[]{const available=backends.filter(b=>b==='cpu'||!this.preferences.failed[b]);const last=this.preferences.lastSuccess;return last&&available.includes(last)?[last,...available.filter(b=>b!==last)]:available}
 async run(samples:Float32Array,urls:{model:string;wasm:string},progress:(p:number)=>void,changed:(b:Backend,phase:TranscriptionPhase)=>void,forced?:Backend,preferred?:Backend):Promise<BackendResult>{
  this.cancel();this.failures=[];
  const order=this.order();
  const candidates=forced?[forced]:preferred&&order.includes(preferred)?[preferred,...order.filter(backend=>backend!==preferred)]:order;
  for(const backend of candidates){
   try{const result=await this.attempt(backend,samples,urls,progress,changed);if(!forced){delete this.preferences.failed[backend];this.preferences.lastSuccess=backend;this.save()}return result}
   catch(error){if(error instanceof CancelledError)throw error;this.failures.push(`${backend}: ${String(error)}`);if(!forced){this.preferences.failed[backend]=String(error);if(this.preferences.lastSuccess===backend)delete this.preferences.lastSuccess;this.save()}if(forced)throw error}
  }
  throw new Error(this.failures.join('; '));
 }
 private attempt(backend:Backend,samples:Float32Array,urls:{model:string;wasm:string},progress:(p:number)=>void,changed:(b:Backend,phase:TranscriptionPhase)=>void):Promise<BackendResult>{
  return new Promise((resolve,reject)=>{
   let worker:WorkerLike;try{worker=this.createWorker()}catch(error){reject(error);return}
   let done=false,phase:'probe'|'run'='probe',lastProgress=-1;
   let timer:ReturnType<typeof setTimeout>;
   const finish=(error?:Error,result?:BackendResult)=>{if(done)return;done=true;clearTimeout(timer);worker.onmessage=null;worker.onerror=null;worker.terminate();if(this.cancelActive===cancel)this.cancelActive=undefined;if(error)reject(error);else resolve(result!)};
   const cancel=()=>finish(new CancelledError());this.cancelActive=cancel;
   const watchdog=()=>{clearTimeout(timer);const limit=phase==='probe'?PROBE_TIMEOUT_MS:RUN_TIMEOUT_MS;timer=setTimeout(()=>finish(new Error(`${backend} ${phase==='probe'?'startup probe':'transcription'} made no progress for ${limit/1000} seconds`)),limit)};
   worker.onerror=e=>{e.preventDefault?.();finish(new Error(e.message||`${backend} worker failed`))};
   worker.onmessage=({data:d})=>{
    if(done)return;
    if(d.type==='error'){finish(new Error(d.message));return}
    if(d.type==='ready'&&phase==='probe'){
     phase='run';changed(backend,phase);watchdog();
     const copy=samples.slice();try{worker.postMessage({type:'run',samples:copy,...urls,backend},[copy.buffer])}catch(error){finish(error instanceof Error?error:new Error(String(error)))}
    }else if(d.type==='model-ready'&&phase==='run'){changed(backend,'notes');watchdog()}
    else if(d.type==='progress'&&phase==='run'){if(d.progress>lastProgress){lastProgress=d.progress;watchdog()}progress(d.progress)}
    else if(d.type==='done'&&phase==='run')finish(undefined,{notes:d.notes,backend,elapsedMs:d.elapsedMs,...(d.mix===undefined?{}:{mix:d.mix})});
   };
   changed(backend,phase);progress(0);watchdog();
   try{worker.postMessage({type:'probe',backend,wasm:urls.wasm})}catch(error){finish(error instanceof Error?error:new Error(String(error)))}
  });
 }
}
