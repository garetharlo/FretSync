import * as tf from '@tensorflow/tfjs';
import {audioWindow,WINDOW_SAMPLES,WINDOW_HOP,PREFIX_SAMPLES} from './audioWindow';
import {setWasmPaths} from '@tensorflow/tfjs-backend-wasm';
import {BasicPitch,noteFramesToTime,outputToNotesPoly,addPitchBendsToNoteEvents} from '@spotify/basic-pitch';
import type {NoteEvent} from '../guitar/fretboardMapper';
import type {Backend} from './backendSelection';
import {pluckEvidence} from './pluckEvidence';
import {looksBusy} from './noteCleanup';
export type {Backend} from './backendSelection';
// TFJS 3 PlatformBrowser.setTimeoutCustom references window even in workers.
// GPU fence polling uses this timer; use the native worker timer instead.
if(typeof document==='undefined'){tf.env().platform.setTimeoutCustom=(fn,delay)=>{setTimeout(fn,delay)}}
export async function probeBackend(backend:Backend,wasmUrl:string){
 setWasmPaths(wasmUrl);tf.env().set('WASM_HAS_MULTITHREAD_SUPPORT',false);
 if(backend==='webgl'){if(typeof OffscreenCanvas==='undefined')throw new Error('OffscreenCanvas unavailable');tf.env().set('WEBGL_CPU_FORWARD',false)}
 if(!await tf.setBackend(backend))throw new Error(`${backend} initialization failed`);await tf.ready();
 const result=tf.tidy(()=>tf.matMul(tf.ones([2,2]),tf.ones([2,2])));
 try{const data=await result.data();if(data[0]!==2)throw new Error('Backend probe produced an invalid result')}finally{result.dispose()}
}

export interface InferenceResult {notes:NoteEvent[];backend:Backend;elapsedMs:number;mix:boolean}
export async function transcribe(samples:Float32Array,modelUrl:string,wasmUrl:string,progress:(p:number)=>void,backendChanged:(backend:Backend)=>void,forced?:Backend,modelReady=()=>{}):Promise<InferenceResult>{
 setWasmPaths(wasmUrl);
 // Single-threaded SIMD works without cross-origin isolation or extra worker URLs.
 tf.env().set('WASM_HAS_MULTITHREAD_SUPPORT',false);
 const started=performance.now();
 const backends:Backend[]=forced?[forced]:['webgl','wasm','cpu'];
 const failures:string[]=[];
 for(const backend of backends){let model:BasicPitch|undefined;
  try{
   if(backend==='webgl'&&typeof OffscreenCanvas==='undefined')throw new Error('OffscreenCanvas unavailable');
   if(!await tf.setBackend(backend))throw new Error('backend initialization failed');await tf.ready();
   backendChanged(backend);progress(0);
   model=new BasicPitch(modelUrl);await model.model;modelReady();
   const frames:number[][]=[],onsets:number[][]=[],contours:number[][]=[];
   // Construct one input window at a time. This is equivalent to Basic
   // Pitch prepareData, without tf.signal.frame's undefined-dtype Fill call
   // on WASM, or whole-track concatenation/shader work on WebGL.
   const total=Math.ceil((samples.length+PREFIX_SAMPLES)/WINDOW_HOP);
   const originalFrames=Math.floor(samples.length*86/22050);let calculated=0;
   for(let i=0;i<total&&calculated<originalFrames;i++){
    tf.engine().startScope();
    try{
     const input=tf.tensor3d(audioWindow(samples,i),[1,WINDOW_SAMPLES,1]);
     const results=await model.evaluateSingleFrame(input,0);
     const values=results.map(t=>model!.unwrapOutput(t));
     const count=Math.min(values[0].shape[0],originalFrames-calculated);
     const rows=await Promise.all(values.map(t=>(count<t.shape[0]?t.slice([0,0],[count,-1]):t).array()));
     rows[0].forEach(r=>frames.push(r));rows[1].forEach(r=>onsets.push(r));rows[2].forEach(r=>contours.push(r));calculated+=count;
    }finally{tf.engine().endScope()}
    progress(Math.min(1,calculated/originalFrames));
   }
   // Look for sustained competition between pitches. Sparse recordings keep
   // the more sensitive decoder so short, quiet and isolated notes survive.
   const dense=frames.filter(row=>row.slice(19,67).filter(value=>value>.52).length>=3).length;
   const sparse=dense<=frames.length*.13?decodeNotes(frames,onsets,contours,.15,.15,3):null;
   const mix=sparse===null||looksBusy(sparse,samples.length/22050);
   const notes=mix?decodeNotes(frames,onsets,contours,.25,.23,6):sparse!;
   if(mix){
    const strict=decodeNotes(frames,onsets,contours,.5,.3,11);
    const byPitch=new Map<number,NoteEvent[]>();
    for(const note of strict){
     const peers=byPitch.get(note.midiPitch)??[];
     peers.push(note);byPitch.set(note.midiPitch,peers);
    }
    for(const note of notes){
     note.confirmed=byPitch.get(note.midiPitch)?.some(other=>Math.abs(other.startTime-note.startTime)<.10)??false;
     if(note.velocity>=.4&&note.midiPitch>=40)note.attack=pluckEvidence(samples,22050,note);
    }
   }
   progress(1);return {notes,backend,mix,elapsedMs:performance.now()-started};
  }catch(error){failures.push(`${backend}: ${String(error)}`);console.warn('FretSync backend failed; trying next option',backend,error)}
  finally{if(model)try{(await model.model).dispose()}catch{}}
 }
 throw new Error(failures.join('; '));
}

function decodeNotes(frames:number[][],onsets:number[][],contours:number[][],onset:number,frame:number,minLength:number):NoteEvent[]{
 return noteFramesToTime(addPitchBendsToNoteEvents(contours,outputToNotesPoly(frames,onsets,onset,frame,minLength))).map(n=>({
  startTime:n.startTimeSeconds,duration:n.durationSeconds,midiPitch:n.pitchMidi,velocity:n.amplitude,pitchBend:n.pitchBends||[]
 }));
}
