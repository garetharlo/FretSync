import captureUrl from './capture.worklet.ts?worker&url';
import {audioRuntime} from '../audio/runtime';
import {microphone} from '../audio/microphone';
import {OnsetDetector,type Onset} from './onsets';

/** Listens for strums through the microphone. Onset times are on the shared audio clock. */
export class StrumListener {
 onOnset=(onset:Onset)=>{};
 private node:AudioWorkletNode|null=null;private source:AudioNode|null=null;private silent:GainNode|null=null;
 private testSource:AudioBufferSourceNode|null=null;private generation=0;private registration:Promise<void>|undefined;private usesMic=false;private opening=0;
 private unregister=audioRuntime.onStop(()=>this.stop());

 /** Open the microphone and start listening. False if stopped meanwhile; throws if the microphone cannot start. */
 async start(){
  this.stop();
  const token=this.generation;
  await audioRuntime.unlock();
  if(token!==this.generation)return false;
  // If stop() comes while the permission prompt is open, it must still close the microphone.
  this.opening=token;
  let stream:MediaStream;
  try{stream=await microphone.start()}finally{if(this.opening===token)this.opening=0}
  if(token!==this.generation)return false;
  this.usesMic=true;
  await this.register();
  if(token!==this.generation)return false;
  this.connect(audioRuntime.context.createMediaStreamSource(stream),token);
  return true;
 }

 /** Testing only: load the capture code ahead of time so the prepared recording starts on cue. */
 async prepare(){await audioRuntime.unlock();await this.register()}

 /** Testing only: listen to a prepared recording, starting at audio-clock time `at`, instead of the microphone. */
 async startTest(samples:Float32Array,at:number){
  this.stop();
  const token=this.generation;
  await audioRuntime.unlock();
  await this.register();
  if(token!==this.generation)return false;
  const ctx=audioRuntime.context,buffer=ctx.createBuffer(1,samples.length,ctx.sampleRate);
  buffer.getChannelData(0).set(samples);
  const source=ctx.createBufferSource();source.buffer=buffer;
  this.testSource=source;this.connect(source,token);
  const late=Math.max(0,ctx.currentTime-at);
  source.start(at+late,late);
  return true;
 }

 /** The delay the browser reports between playing a sound and hearing it back (used when the clicks are not heard). */
 get reportedDelay(){
  const ctx=audioRuntime.context;
  return (ctx.outputLatency||0)+(ctx.baseLatency||0)+.01;
 }

 private register(){
  this.registration??=audioRuntime.context.audioWorklet.addModule(captureUrl).catch(error=>{this.registration=undefined;throw error});
  return this.registration;
 }

 private connect(source:AudioNode,token:number){
  const ctx=audioRuntime.context,detector=new OnsetDetector(ctx.sampleRate);
  this.source=source;
  this.node=new AudioWorkletNode(ctx,'fretsync-strum-capture');
  this.node.port.onmessage=({data})=>{
   if(token!==this.generation)return;
   for(const onset of detector.push(data.samples,data.time))this.onOnset(onset);
  };
  // The worklet only runs while connected to the output, so route it through a muted gain.
  this.silent=ctx.createGain();this.silent.gain.value=0;
  source.connect(this.node);this.node.connect(this.silent);this.silent.connect(ctx.destination);
 }

 stop(){
  this.generation++;
  try{this.testSource?.stop()}catch{}
  this.testSource=null;
  this.source?.disconnect();this.node?.port.close();this.node?.disconnect();this.silent?.disconnect();
  this.source=null;this.node=null;this.silent=null;
  if(this.usesMic||this.opening){this.usesMic=false;this.opening=0;microphone.stop()}
 }

 destroy(){this.stop();this.unregister()}
}
