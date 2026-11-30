import processorUrl from './metronome.worklet.ts?worker&url';
import {audioRuntime} from '../audio/runtime';
import {normalizeMetronome,type MetronomeConfig,type Tick} from './schedule';

export class Metronome {
 playing=false;
 onTick=(tick:Tick)=>{};
 private node:AudioWorkletNode|null=null;
 private registration:Promise<void>|undefined;
 private generation=0;

 constructor(){audioRuntime.onStop(()=>this.stop())}

 async start(config:MetronomeConfig){
  const token=++this.generation;
  try{
   await audioRuntime.unlock();
   if(token!==this.generation)return false;
   const ctx=audioRuntime.context;
   this.registration??=ctx.audioWorklet.addModule(processorUrl).catch(error=>{
    this.registration=undefined;
    throw error;
   });
   await this.registration;
   if(token!==this.generation)return false;
   if(!this.node){
    this.node=new AudioWorkletNode(ctx,'fretsync-metronome',{numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[1]});
    this.node.connect(ctx.destination);
    this.node.port.onmessage=({data})=>{if(this.playing&&data.run===this.generation)this.onTick(data)};
   }
   this.playing=true;
   this.node.port.postMessage({type:'start',run:token,config:normalizeMetronome(config)});
   return true;
  }catch(error){
   if(token!==this.generation)return false;
   this.stop();
   throw error;
  }
 }

 volume(volume:number){this.node?.port.postMessage({type:'volume',volume})}
 stop(){
  this.generation++;
  this.playing=false;
  if(this.node){
   this.node.port.postMessage({type:'stop'});
   this.node.port.close();
   this.node.disconnect();
   this.node=null;
  }
 }
}
