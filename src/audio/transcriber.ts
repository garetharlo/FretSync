import type {NoteEvent} from '../guitar/fretboardMapper';
import {BackendSelector,CancelledError,type Backend,type StorageLike,type TranscriptionPhase,type WorkerLike} from './backendSelection';
export class Transcriber {
 backend='';elapsedMs=0;failures:string[]=[];
 mix=false;
 private generation=0;
 private selector=new BackendSelector(()=>new Worker(new URL('./transcription.worker.ts',import.meta.url),{type:'module'}) as unknown as WorkerLike,this.storage());
 constructor(private preferred?:Backend){}
 private storage():StorageLike|undefined{try{return localStorage}catch{return undefined}}
 cancel(){this.generation++;this.selector.cancel()}
 recheck(){this.cancel();this.selector.reset()}
 async analyze(buffer:AudioBuffer,progress:(p:number)=>void,backendChanged:(name:string,phase:TranscriptionPhase)=>void=()=>{},forced?:Backend):Promise<NoteEvent[]>{
  this.cancel();const token=this.generation;
  const offline=new OfflineAudioContext(1,Math.ceil(buffer.duration*22050),22050),source=offline.createBufferSource();source.buffer=buffer;source.connect(offline.destination);source.start();const mono=await offline.startRendering();
  if(token!==this.generation)throw new CancelledError();
  // Avoid a slow WebGL driver dominating the wait on long recordings.
  const preferred=this.preferred??(buffer.duration>=120?'wasm':undefined);
  try{const result=await this.selector.run(mono.getChannelData(0),{model:new URL(`${import.meta.env.BASE_URL}model/model.json`,location.href).href,wasm:new URL(`${import.meta.env.BASE_URL}wasm/`,location.href).href},progress,(backend,phase)=>{this.backend=backend;backendChanged(backend,phase)},forced,preferred);this.backend=result.backend;this.elapsedMs=result.elapsedMs;this.mix=result.mix??false;return result.notes}
  finally{this.failures=[...this.selector.failures]}
 }
}
