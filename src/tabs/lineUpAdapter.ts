/**
 * The line-up step for a tab: places a tab's notes on the open recording's own clock.
 * The engine lives in src/lineup/ (built separately). It runs in a Web Worker (src/tabs/lineUp.worker.ts) because it can take tens of
 * seconds. When the engine is not there, this module does NOT pretend: it places the notes at the tab's own times, says
 * `engine:'fallback'` and carries the warning "Timing not lined up yet, use Timing", which the notes file and the sheet both show.
 */
import {findTabCopy} from '../content/en';

export interface TabNote {start:number;duration:number;midi:number;string:number;fret:number;technique?:string[];bend?:number}
export interface LineUpInput {tabNotes:TabNote[];tabTotalSeconds:number;audio:Float32Array;sampleRate:number}
export interface LineUpSection {start:number;end:number;tabNotes:number;share:number;chance:number;status:string}
export interface LineUpOutcome {
 /** 'engine' = the real line-up ran; 'fallback' = nothing was lined up, the notes sit at the tab's own times. */
 engine:'engine'|'fallback';
 knots:[number,number][];extRatio:number;notes:TabNote[];confidence:number;
 sections:LineUpSection[];unconfirmed:[number,number][];fit:{ratio:number;offset:number};warnings:string[];
}

/** Tied notes extend the previous note (same string and pitch, ending where the tie starts); dead notes are dropped. A port of merge_ties in tab_to_notes.py. */
export function mergeTies(notes:readonly TabNote[]):TabNote[]{
 const sorted=[...notes].sort((a,b)=>a.start-b.start||a.string-b.string);
 const out:TabNote[]=[],last=new Map<string,TabNote>();
 for(const original of sorted){
  const tech=original.technique??[];
  if(tech.includes('dead'))continue;
  const key=original.string+':'+original.midi;
  let note=original;
  if(tech.includes('tie')){
   const before=last.get(key);
   if(before&&note.start<=before.start+before.duration+0.06){before.duration=Math.round((note.start+note.duration-before.start)*1000)/1000;continue}
   note={...note,technique:tech.filter(t=>t!=='tie')}; // a tie with nothing to tie to (across a repeat jump) stays as an ordinary note
  }
  note={...note};out.push(note);last.set(key,note);
 }
 return out;
}

/** The honest "no line-up": notes at the tab's own times, confidence 0, and a warning that says so. */
export function noLineUp(input:Pick<LineUpInput,'tabNotes'|'tabTotalSeconds'>):LineUpOutcome{
 return {engine:'fallback',knots:[],extRatio:1,notes:input.tabNotes.map(n=>({...n})),confidence:0,sections:[],unconfirmed:[],fit:{ratio:1,offset:0},warnings:[findTabCopy.notLinedUpWarning]};
}

/** Messages the worker sends back. */
export type LineUpMessage={type:'progress';fraction:number}|{type:'done';result:Omit<LineUpOutcome,'engine'>}|{type:'missing'}|{type:'error';message:string};
export interface LineUpWorker {
 postMessage(message:unknown,transfer?:Transferable[]):void;
 terminate():void;
 onmessage:((event:{data:LineUpMessage})=>void)|null;
 onerror:((event:{message?:string})=>void)|null;
}
const defaultWorker=():LineUpWorker=>new Worker(new URL('./lineUp.worker.ts',import.meta.url),{type:'module'}) as unknown as LineUpWorker;

/** Thrown when the owner pressed Cancel. */
export class LineUpCancelled extends Error{constructor(){super('Line-up cancelled')}}
export interface LineUpOptions {signal?:AbortSignal;timeoutMs?:number}
/** A generous limit: at least 2 minutes, or 3 times the recording's length when that is longer. */
export function lineUpTimeoutMs(input:Pick<LineUpInput,'audio'|'sampleRate'>):number{
 const seconds=input.sampleRate>0?input.audio.length/input.sampleRate:0;
 return Math.max(120,3*seconds)*1000;
}

/**
 * Runs the engine in a worker. Resolves with the engine's answer, or with {@link noLineUp} only when the engine reports it is not present.
 * A failure (the engine's own, a crashed or unmakeable worker, or running out of time) rejects: it is never hidden behind the fallback.
 * Aborting `options.signal` stops the worker and rejects with {@link LineUpCancelled}.
 */
export function runLineUp(input:LineUpInput,onProgress?:(fraction:number)=>void,makeWorker:()=>LineUpWorker=defaultWorker,options:LineUpOptions={}):Promise<LineUpOutcome>{
 return new Promise((resolve,reject)=>{
  const {signal}=options;
  const timeoutMs=options.timeoutMs??lineUpTimeoutMs(input);
  if(signal?.aborted){reject(new LineUpCancelled());return}
  let worker:LineUpWorker|undefined,timer:ReturnType<typeof setTimeout>|undefined;
  const onAbort=()=>{finish();reject(new LineUpCancelled())};
  const finish=()=>{
   if(timer!==undefined)clearTimeout(timer);
   signal?.removeEventListener('abort',onAbort);
   if(worker){worker.onmessage=null;worker.onerror=null;worker.terminate()}
  };
  try{worker=makeWorker()}catch(error){finish();reject(error instanceof Error?error:new Error('The line-up could not start.'));return}
  const w=worker;
  w.onmessage=({data})=>{
   if(data.type==='progress'){onProgress?.(Math.max(0,Math.min(1,data.fraction)));return}
   finish();
   if(data.type==='missing')resolve(noLineUp(input));
   else if(data.type==='error')reject(new Error(data.message));
   else resolve({engine:'engine',...data.result});
  };
  w.onerror=event=>{finish();reject(new Error(event.message?'The line-up stopped unexpectedly ('+event.message+').':'The line-up stopped unexpectedly.'))};
  signal?.addEventListener('abort',onAbort,{once:true});
  timer=setTimeout(()=>{finish();reject(new Error('It took too long, so FretSync stopped it.'))},timeoutMs);
  try{w.postMessage(input,[input.audio.buffer])}catch(error){finish();reject(error instanceof Error?error:new Error(String(error)))}
 });
}

/** One channel from an AudioBuffer-like thing: the average of its channels (a copy; the original is left alone). */
export function toMono(channels:readonly Float32Array[]):Float32Array{
 if(channels.length===1)return channels[0].slice();
 const out=new Float32Array(channels[0].length);
 for(const channel of channels)for(let i=0;i<out.length;i++)out[i]+=channel[i]/channels.length;
 return out;
}
