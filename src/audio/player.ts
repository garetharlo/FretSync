import {audioRuntime} from './runtime';
import {renderGuitarPluck} from './guitarSynth';
import {settingsStore} from '../app/settingsStore';
import type {BarGrid} from './barGrid';
import {songTime,type LoopPass,type PositionAnchor,type SourceAction,type SourceReport} from './songTransport';
import type {TrainerState} from './trainer';
import sourceUrl from './source.worklet.ts?worker&url';

export class Player {
 get context(){return audioRuntime.context}
 constructor(){audioRuntime.onStop(()=>this.pause())}
 buffer:AudioBuffer|null=null;
 rate=.75;
 loopStart=0;
 loopEnd=0;
 loop=true;
 bpm=100;
 bars:BarGrid|null=null;
 countIn=true;
 playing=false;
 onLoop=(_event:LoopPass,_current:boolean)=>{};
 onTrainer=(_state:TrainerState)=>{};
 private position=0;
 private anchor:PositionAnchor|null=null;
 private source:AudioWorkletNode|null=null;
 private ready:Promise<void>|null=null;
 private revision=0;
 private playToken=0;
 private loadId=0;
 private trainerId=0;
 private plucks=new Map<AudioBufferSourceNode,GainNode>();

 get time(){
  const anchor=this.anchor;
  return anchor?songTime(anchor,this.context.currentTime,anchor.playing?this.loopEnd:this.buffer?.duration??this.loopEnd):this.position;
 }

 private async init(){
  this.ready??=(async()=>{
   await this.context.audioWorklet.addModule(sourceUrl);
   this.source=new AudioWorkletNode(this.context,'fret-source',{numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[2]});
   this.source.connect(this.context.destination);
   this.source.port.onmessage=({data}:{data:SourceReport})=>{
    if(data.type==='loop'){
     const current=data.loadId===this.loadId&&data.trainerId===this.trainerId&&data.revision===this.revision;
     if(current&&data.trainer)this.rate=data.trainer.speed/100;
     this.onLoop(data,current);
    }else if(data.revision===this.revision){
     this.anchor=data;
     this.position=data.position;
     this.playing=data.playing;
     if(data.trainer)this.onTrainer(data.trainer);
    }
   };
  })().catch(error=>{this.ready=null;throw error});
  await this.ready;
 }

 private send(command:SourceAction,transfer:Transferable[]=[]){
  this.source?.port.postMessage({...command,revision:++this.revision},transfer);
 }

 clear(duration=0){
  this.pause();
  this.loadId++;
  this.buffer=null;this.anchor=null;this.position=0;this.loopStart=0;this.loopEnd=duration;
  this.send({type:'clear'});
 }

 async prepare(buffer:AudioBuffer){
  await this.init();
  const channels=Array.from({length:Math.min(2,buffer.numberOfChannels)},(_,i)=>buffer.getChannelData(i).slice());
  return (hash:string)=>{
   this.pause();
   this.buffer=buffer;this.anchor=null;this.loopStart=0;this.loopEnd=buffer.duration;this.position=0;
   this.send({type:'load',channels,sampleRate:buffer.sampleRate,hash,loadId:++this.loadId},channels.map(c=>c.buffer));
   this.send({type:'rate',rate:this.rate});
   this.settings();
  };
 }

 settings(){
  this.send({type:'settings',start:this.loopStart,end:this.loopEnd,loop:this.loop,bpm:this.bars?.bpm??this.bpm,
   beatsPerBar:this.bars?.beats,count:this.countIn});
 }

 async play(count=false){
  if(!this.buffer||this.playing)return;
  const token=++this.playToken;
  await this.context.resume();
  if(token!==this.playToken)return;
  if(this.time<this.loopStart||this.time>=this.loopEnd)this.seek(this.loopStart);
  this.settings();
  this.anchor=null;
  this.send({type:'play',count});
  this.playing=true;
 }

 pause(){
  this.playToken++;
  this.position=this.time;
  this.anchor=null;
  this.playing=false;
  this.send({type:'pause'});
  this.stopPlucks();
 }

 private stopPlucks(){
  if(!this.plucks.size)return;
  const now=this.context.currentTime,end=now+.008;
  for(const [source,output] of this.plucks){
   try{
    output.gain.setValueAtTime(output.gain.value,now);
    output.gain.linearRampToValueAtTime(0,end);
    source.stop(end);
   }catch{}
  }
  this.plucks.clear();
 }

 audition(notes:number[]){
  this.stopPlucks();
  for(const midi of notes)this.pluck(midi);
 }

 seek(time:number){
  this.anchor=null;
  this.position=Math.max(0,Math.min(this.buffer?.duration||this.loopEnd,time));
  this.send({type:'seek',time:this.position});
 }

 setRate(rate:number){
  this.rate=Math.max(.4,Math.min(1.2,rate));
  this.send({type:'rate',rate:this.rate});
 }

 setTrainer(state:TrainerState|null){
  this.send({type:'trainer',state,id:++this.trainerId});
  if(state)this.rate=state.speed/100;
 }
 rejectPass(){this.send({type:'reject'})}

 pluck(midi:number){
  void this.context.resume();
  const sr=this.context.sampleRate;
  const buffer=this.context.createBuffer(1,Math.round(sr*.8),sr),samples=buffer.getChannelData(0);
  renderGuitarPluck(samples,sr,midi,settingsStore.value.referenceA);
  const source=this.context.createBufferSource();
  const output=this.context.createGain();
  source.buffer=buffer;
  source.connect(output);
  output.connect(this.context.destination);
  this.plucks.set(source,output);
  source.onended=()=>{source.disconnect();output.disconnect();this.plucks.delete(source)};
  source.start();
 }
}
