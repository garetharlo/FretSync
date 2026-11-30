import {audioRuntime} from '../audio/runtime';
import type {Arrangement} from './arrange';
import {JAM_PARTS, renderJam, type JamPart, type RenderedJam} from './synth';

/**
 * Plays a jam track: the count-in once, then the three parts looping in step on the shared audio clock.
 * Each part has its own volume so it can be muted while playing.
 */
export class JamPlayer {
 private generation=0;private sources:AudioBufferSourceNode[]=[];private gains=new Map<JamPart,GainNode>();
 private began=-1;private worker:Worker|undefined;private pending=new Map<number,{resolve:(r:RenderedJam)=>void;reject:(e:Error)=>void}>();private nextId=0;
 private unregister=audioRuntime.onStop(()=>this.stop());
 muted=new Set<JamPart>();
 get playing(){return this.began>=0}
 /** Seconds since the count-in began, or -1 when stopped. */
 /** Seconds since the count-in began as heard (allowing for the device's output delay), or -1 when stopped. */
 get elapsed(){if(this.began<0)return -1;const ctx=audioRuntime.context;return audioRuntime.time-this.began-(ctx.outputLatency||0)-(ctx.baseLatency||0)}

 private render(arrangement:Arrangement,rate:number,referenceA:number):Promise<RenderedJam>{
  if(typeof Worker==='undefined')return Promise.resolve(renderJam(arrangement,rate,referenceA));
  if(!this.worker){
   this.worker=new Worker(new URL('./render.worker.ts',import.meta.url),{type:'module'});
   this.worker.onmessage=({data})=>{this.pending.get(data.id)?.resolve(data);this.pending.delete(data.id)};
   // If the worker cannot load or the render fails, say so instead of waiting for ever.
   const fail=()=>{for(const {reject} of this.pending.values())reject(new Error('The jam track could not be prepared'));this.pending.clear();this.worker?.terminate();this.worker=undefined};
   this.worker.onerror=fail;this.worker.onmessageerror=fail;
  }
  const id=++this.nextId;
  return new Promise((resolve,reject)=>{this.pending.set(id,{resolve,reject});this.worker!.postMessage({id,arrangement,rate,referenceA})});
 }

 /** Prepare and start the track. False if stopped or replaced while it was being prepared. */
 async play(arrangement:Arrangement,referenceA:number){
  this.stop();
  const generation=this.generation;
  await audioRuntime.unlock();
  if(generation!==this.generation)return false;
  const ctx=audioRuntime.context;
  const rendered=await this.render(arrangement,ctx.sampleRate,referenceA);
  if(generation!==this.generation)return false;
  const buffer=(samples:Float32Array)=>{const b=ctx.createBuffer(1,samples.length,ctx.sampleRate);b.getChannelData(0).set(samples);return b};
  const start=ctx.currentTime+.06,loopAt=start+rendered.countIn.length/ctx.sampleRate;
  const count=ctx.createBufferSource();count.buffer=buffer(rendered.countIn);count.start(start);
  // Through a centred panner like the band, so the count-in is no louder than the parts.
  if(ctx.createStereoPanner){const centre=ctx.createStereoPanner();count.connect(centre);centre.connect(ctx.destination)}else count.connect(ctx.destination);
  this.sources=[count];
  // Drums in the middle, bass a touch left, chords a touch right, as a band would stand.
  const pan:Record<JamPart,number>={drums:0,bass:-.15,chords:.25};
  for(const part of JAM_PARTS){
   const source=ctx.createBufferSource();source.buffer=buffer(rendered.loops[part]);source.loop=true;
   const gain=ctx.createGain();gain.gain.value=this.muted.has(part)?0:1;
   let last:AudioNode=gain;
   if(ctx.createStereoPanner){const panner=ctx.createStereoPanner();panner.pan.value=pan[part];gain.connect(panner);last=panner}
   source.connect(gain);last.connect(ctx.destination);source.start(loopAt);
   this.sources.push(source);this.gains.set(part,gain);
  }
  this.began=start;
  return true;
 }

 setMuted(part:JamPart,muted:boolean){
  if(muted)this.muted.add(part);else this.muted.delete(part);
  const gain=this.gains.get(part);
  if(gain)gain.gain.setTargetAtTime(muted?0:1,audioRuntime.time,.015);
 }

 stop(){
  this.generation++;
  for(const source of this.sources){try{source.stop()}catch{}source.disconnect()}
  for(const gain of this.gains.values())gain.disconnect();
  this.sources=[];this.gains.clear();this.began=-1;
 }

 destroy(){this.stop();this.unregister();this.worker?.terminate();this.worker=undefined;this.pending.clear()}
}
