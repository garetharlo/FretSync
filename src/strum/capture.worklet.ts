declare const sampleRate:number;declare const currentTime:number;
declare class AudioWorkletProcessor {port:MessagePort;constructor()}
declare function registerProcessor(name:string,ctor:typeof AudioWorkletProcessor):void;
/** Passes microphone audio on in 512-sample pieces, each stamped with the audio-clock time of its first sample. */
class StrumCapture extends AudioWorkletProcessor {
 private chunk=new Float32Array(512);private filled=0;private time=0;
 process(inputs:Float32Array[][]){
  const input=inputs[0]?.[0];
  if(!input)return true;
  for(let i=0;i<input.length;i++){
   if(this.filled===0)this.time=currentTime+i/sampleRate;
   this.chunk[this.filled++]=input[i];
   if(this.filled===this.chunk.length){
    this.port.postMessage({samples:this.chunk,time:this.time},[this.chunk.buffer]);
    this.chunk=new Float32Array(512);this.filled=0;
   }
  }
  return true;
 }
}
registerProcessor('fretsync-strum-capture',StrumCapture);export {};
