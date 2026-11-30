declare const sampleRate:number;declare const currentTime:number;
declare class AudioWorkletProcessor {port:MessagePort;constructor()}
declare function registerProcessor(name:string,ctor:typeof AudioWorkletProcessor):void;
class PitchCapture extends AudioWorkletProcessor {
 private buffer=new Float32Array(4096);private write=0;private hop=0;
 process(inputs:Float32Array[][]){const input=inputs[0]?.[0];if(!input)return true;for(const sample of input){this.buffer[this.write]=sample;this.write=(this.write+1)%4096;if(++this.hop>=2048){this.hop=0;const samples=new Float32Array(4096);for(let i=0;i<4096;i++)samples[i]=this.buffer[(this.write+i)%4096];this.port.postMessage({samples,sampleRate,time:currentTime},[samples.buffer])}}return true}
}
registerProcessor('fretsync-pitch-capture',PitchCapture);export {};
