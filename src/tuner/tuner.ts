import captureUrl from './capture.worklet.ts?worker&url';
import {audioRuntime} from '../audio/runtime';
import {microphone} from '../audio/microphone';
import {PitchSmoother,type PitchResult} from './pitch';

export class Tuner {
 onPitch=(pitch:PitchResult)=>{};
 onFailure=()=>{};
 private worker:Worker|null=null;
 private node:AudioWorkletNode|null=null;
 private source:AudioNode|null=null;
 private silent:GainNode|null=null;
 private busy=false;
 private smooth=new PitchSmoother();
 private generation=0;
 private registration:Promise<void>|undefined;
 private testSources:OscillatorNode[]=[];

 constructor(){audioRuntime.onStop(()=>this.stop())}

 async start(){
  this.stop();
  const token=this.generation;
  try{await audioRuntime.unlock()}catch(error){
   if(token!==this.generation)return false;
   throw error;
  }
  if(token!==this.generation)return false;
  let stream:MediaStream;
  try{stream=await microphone.start()}catch(error){
   if(token!==this.generation)return false;
   throw error;
  }
  if(token!==this.generation)return false;
  try{
   await this.registerCapture();
   if(token!==this.generation)return false;
   this.connect(audioRuntime.context.createMediaStreamSource(stream),token);
   return true;
  }catch(error){
   if(token!==this.generation)return false;
   this.stop();
   throw error;
  }
 }

 private registerCapture(){
  this.registration??=audioRuntime.context.audioWorklet.addModule(captureUrl).catch(error=>{
   this.registration=undefined;
   throw error;
  });
  return this.registration;
 }

 private connect(source:AudioNode,token:number){
  const ctx=audioRuntime.context;
  this.source=source;
  this.worker=new Worker(new URL('./pitch.worker.ts',import.meta.url),{type:'module'});
  this.worker.onerror=event=>{
   event.preventDefault();
   this.fail(token);
  };
  this.worker.onmessageerror=()=>this.fail(token);
  this.worker.onmessage=({data})=>{
   if(token!==this.generation)return;
   this.busy=false;
   this.onPitch({...data,frequency:this.smooth.push(data.frequency)});
  };
  this.node=new AudioWorkletNode(ctx,'fretsync-pitch-capture');
  this.node.port.onmessage=({data})=>{
   if(token!==this.generation||this.busy||!this.worker)return;
   this.busy=true;
   try{this.worker.postMessage(data,[data.samples.buffer])}catch{this.fail(token)}
  };
  this.silent=ctx.createGain();
  this.silent.gain.value=0;
  this.source.connect(this.node);
  this.node.connect(this.silent);
  this.silent.connect(ctx.destination);
 }

 private fail(token:number){
  if(token!==this.generation)return;
  this.stop();
  this.onFailure();
 }

 // Uses a generated signal and never requests a microphone.
 async test(frequency:number){
  this.stop();
  const token=this.generation;
  try{
   await audioRuntime.unlock();
   if(token!==this.generation)return false;
   await this.registerCapture();
   if(token!==this.generation)return false;
   const ctx=audioRuntime.context,mix=ctx.createGain();
   for(const [harmonic,volume] of [[1,.07],[2,.2],[3,.16]]){
    const osc=ctx.createOscillator(),gain=ctx.createGain();
    osc.frequency.value=frequency*harmonic;
    gain.gain.value=volume;
    osc.connect(gain);
    gain.connect(mix);
    this.testSources.push(osc);
    osc.start();
   }
   this.connect(mix,token);
   return true;
  }catch(error){
   if(token!==this.generation)return false;
   this.stop();
   throw error;
  }
 }

 stop(){
  this.generation++;
  this.worker?.terminate();
  this.worker=null;
  this.source?.disconnect();
  this.node?.port.close();
  this.node?.disconnect();
  this.silent?.disconnect();
  this.testSources.forEach(osc=>{try{osc.stop();osc.disconnect()}catch{}});
  this.testSources=[];
  this.source=null;
  this.node=null;
  this.silent=null;
  this.busy=false;
  this.smooth.reset();
  microphone.stop();
 }
}
