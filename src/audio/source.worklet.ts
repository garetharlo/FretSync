import {Stretch} from '@soundtouchjs/core';
import {completePass,type TrainerState} from './trainer';
import type {SourceCommand,SourceReport} from './songTransport';

declare const sampleRate:number;
declare const currentFrame:number;
declare class AudioWorkletProcessor {port:MessagePort}
declare function registerProcessor(name:string,ctor:typeof AudioWorkletProcessor):void;

export class FretSource extends AudioWorkletProcessor {
 private channels:Float32Array[]=[];
 private sourceRate=sampleRate;
 private position=0;
 private readPosition=0;
 private start=0;
 private end=0;
 private rate=.75;
 private bpm=100;
 private beatsPerBar=4;
 private loop=true;
 private countIn=true;
 private playing=false;
 private clean=true;
 private beats=0;
 private beatProgress=0;
 private clickAge=0;
 private blocks=0;
 private dirty=true;
 private revision=0;
 private hash='';
 private loadId=0;
 private trainerId=0;
 private trainer:TrainerState|null=null;
 private stretch=new Stretch({createBuffers:true,sampleRate});
 private inputSamples=new Float32Array(0);
 private outputSamples=new Float32Array(256);

 constructor(){
  super();
  this.stretch.tempo=this.rate;
  this.port.onmessage=({data}:{data:SourceCommand})=>this.command(data);
 }

 private command(data:SourceCommand){
  this.revision=data.revision;
  this.dirty=true;
  switch(data.type){
   case 'load':
    this.channels=data.channels;this.sourceRate=data.sampleRate;
    this.hash=data.hash;this.loadId=data.loadId;
    this.start=0;this.end=this.channels[0].length;this.position=0;
    this.playing=false;this.beats=0;this.clean=true;this.trainer=null;
    this.resetStretch();
    break;
   case 'clear':
    this.channels=[];this.position=0;this.playing=false;this.beats=0;this.trainer=null;
    this.resetStretch();
    break;
   case 'settings':{
    const start=data.start*this.sourceRate,end=data.end*this.sourceRate;
    this.loop=data.loop;this.bpm=data.bpm;this.beatsPerBar=data.beatsPerBar??4;this.countIn=data.count;
    if(!this.countIn)this.beats=0;
    if(start!==this.start||end!==this.end){
     this.resetPassCredit();
     this.start=start;this.end=end;
     if(this.beats>0){
      this.position=start;
      this.beginCount();
     }else if(this.playing&&(this.position<start||this.position>=end)){
      this.position=start;
     }
     this.clean=Math.abs(this.position-this.start)<.00001;
     this.resetStretch();
    }
    break;
   }
   case 'seek':{
    this.position=data.time*this.sourceRate;
    if(this.position<this.start||this.position>=this.end){
     this.resetPassCredit();
     if(this.beats>0)this.beats=0;
    }
    this.clean=Math.abs(this.position-this.start)<.00001;
    this.resetStretch();
    break;
   }
   case 'pause':
    this.playing=false;this.beats=0;
    break;
   case 'play':
    if(this.position<this.start||this.position>=this.end){
     this.position=this.start;this.clean=true;
     this.resetStretch();
    }
    this.playing=this.end>this.start;
    if(data.count&&this.countIn)this.beginCount();
    break;
   case 'rate':
    if(this.playing&&this.position>this.start&&this.rate!==data.rate)this.clean=false;
    this.setRate(data.rate);
    if(this.trainer)this.trainer.speed=data.rate*100;
    break;
   case 'trainer':
    this.trainer=data.state;this.trainerId=data.id;
    if(this.trainer)this.setRate(this.trainer.speed/100);
    break;
   case 'reject':
    if(this.trainer)this.trainer.rejected=true;
    break;
  }
 }

 private resetStretch(){
  this.stretch.clear();
  this.readPosition=this.position;
 }

 private setRate(rate:number){
  if(this.rate===rate)return;
  this.rate=rate;
  this.stretch.tempo=rate;
  this.resetStretch();
 }

 private beginCount(){
  this.beats=this.beatsPerBar;this.beatProgress=0;this.clickAge=0;
 }
 private resetPassCredit(){
  if(this.trainer)this.trainer={...this.trainer,passes:0,rejected:false};
 }

 private post(report:SourceReport){this.port.postMessage(report)}

 private boundary(){
  const completedSpeed=this.rate*100,clean=this.clean&&!this.trainer?.rejected;
  if(!this.loop){
   if(this.start===0&&Math.abs(this.end-this.channels[0].length)<1e-7){
    this.post({type:'loop',revision:this.revision,hash:this.hash,loadId:this.loadId,trainerId:this.trainerId,trainer:null,
     completedSpeed,clean});
   }
   this.position=this.end;this.playing=false;this.dirty=true;
   return;
  }
  this.position=this.start;
  if(this.trainer&&this.clean)this.trainer=completePass(this.trainer);
  else if(this.trainer)this.trainer={...this.trainer,rejected:false};
  if(this.trainer)this.setRate(this.trainer.speed/100);
  this.resetStretch();
  this.post({type:'loop',revision:this.revision,hash:this.hash,loadId:this.loadId,trainerId:this.trainerId,trainer:this.trainer,
   completedSpeed,clean});
  this.clean=true;
  if(this.countIn)this.beginCount();
  this.dirty=true;
 }

 private read(channel:Float32Array,position:number){
  if(position<this.start||position>=this.end)return 0;
  const frame=Math.floor(position),fraction=position-frame;
  const next=frame+1<this.end?channel[frame+1]??0:0;
  return (channel[frame]??0)*(1-fraction)+next*fraction;
 }

 private fill(samples:Float32Array,position:number,frames:number){
  const left=this.channels[0],right=this.channels[1]??left,step=this.sourceRate/sampleRate;
  for(let i=0;i<frames;i++){
   samples[i*2]=this.read(left,position+i*step);
   samples[i*2+1]=this.read(right,position+i*step);
  }
 }

 private renderAudio(output:Float32Array[],offset:number,frames:number){
  const step=this.rate*this.sourceRate/sampleRate;
  if(this.outputSamples.length<frames*2)this.outputSamples=new Float32Array(frames*2);
  const out=this.outputSamples;
  if(this.rate===1)this.fill(out,this.position,frames);
  else{
   const input=this.stretch.inputBuffer!,processed=this.stretch.outputBuffer!;
   if(processed.frameCount<frames){
    // Look ahead within this pass. Zero padding past B lets WSOLA finish
    // without borrowing samples from the next pass at a different tempo.
    const needed=this.stretch.inputChunkSize+this.stretch.overlapLength;
    if(this.inputSamples.length<needed*2)this.inputSamples=new Float32Array(needed*2);
    while(processed.frameCount<frames){
     const count=Math.max(1,needed-input.frameCount);
     this.fill(this.inputSamples,this.readPosition,count);
     input.putSamples(this.inputSamples,0,count);
     this.readPosition+=count*this.sourceRate/sampleRate;
     this.stretch.process();
    }
   }
   processed.extract(out,0,frames);
   processed.receive(frames);
  }
  for(let i=0;i<frames;i++){
   const position=this.position+i*step;
   const fade=Math.max(0,Math.min(1,(position-this.start)/128,(this.end-position)/128));
   for(let c=0;c<output.length;c++)output[c][offset+i]=out[2*i+Math.min(c,1)]*fade;
  }
  this.position+=step*frames;
 }

 process(_inputs:Float32Array[][],outputs:Float32Array[][]){
  const output=outputs[0],frames=output?.[0]?.length??0;
  if(!frames||!this.channels.length)return true;
  let i=0;
  while(i<frames&&this.playing){
   if(this.position>=this.end-1e-7)this.boundary();
   if(!this.playing)break;
   if(this.beats>0){
    const age=this.clickAge++;
    const value=age<sampleRate*.045?Math.sin(2*Math.PI*1200*age/sampleRate)*.17*Math.exp(-age/(sampleRate*.008)):0;
    for(const channel of output)channel[i]=value;
    this.beatProgress+=this.bpm*this.rate/(60*sampleRate);
    if(this.beatProgress>=1-1e-12){this.beatProgress=Math.max(0,this.beatProgress-1);this.beats--;this.clickAge=0}
    i++;
    continue;
   }
   const step=this.rate*this.sourceRate/sampleRate;
   const count=Math.min(frames-i,Math.max(1,Math.ceil((this.end-this.position-1e-7)/step)));
   this.renderAudio(output,i,count);
   i+=count;
  }
  if(this.dirty||this.playing&&++this.blocks%8===0){
   const contextTime=(currentFrame+frames)/sampleRate;
   const advancesAt=contextTime+(this.beats?Math.max(0,this.beats-this.beatProgress)*60/(this.bpm*this.rate):0);
   this.post({type:'position',revision:this.revision,position:this.position/this.sourceRate,
    contextTime,advancesAt,playing:this.playing,rate:this.rate,trainer:this.trainer});
   this.dirty=false;
  }
  return true;
 }
}

registerProcessor('fret-source',FretSource);
