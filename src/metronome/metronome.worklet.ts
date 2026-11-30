import {MetronomeSchedule,normalizeMetronome,type MetronomeConfig,type Tick} from './schedule';
declare const sampleRate:number;declare const currentFrame:number;
declare class AudioWorkletProcessor {port:MessagePort;constructor()}
declare function registerProcessor(name:string,ctor:typeof AudioWorkletProcessor):void;
class MetronomeProcessor extends AudioWorkletProcessor {
 private run=0;private schedule:MetronomeSchedule|null=null;private config=normalizeMetronome({});private age=10000;private frequency=1000;private amplitude=0;
 constructor(){super();this.port.onmessage=({data})=>{if(data.type==='volume')this.config.volume=Math.max(0,Math.min(1,data.volume));if(data.type==='stop'){this.schedule=null;this.age=10000}if(data.type==='start'){this.run=data.run;this.config=normalizeMetronome(data.config);this.schedule=new MetronomeSchedule(this.config,sampleRate,currentFrame+128)}}}
 process(_:Float32Array[][],outputs:Float32Array[][]){const output=outputs[0]?.[0];if(!output)return true;for(let i=0;i<output.length;i++){if(this.schedule&&currentFrame+i>=this.schedule.nextFrame){const tick:Tick=this.schedule.next();this.port.postMessage({...tick,run:this.run});this.age=0;const base=this.config.sound==='bright'?1900:this.config.sound==='soft'?650:1150;this.frequency=base*(tick.accent?1.35:tick.part>0?.65:1);this.amplitude=this.config.volume*(tick.accent?.45:tick.part>0?.16:.3)}const seconds=this.age++/sampleRate;output[i]=seconds<.045?this.amplitude*Math.exp(-seconds*180)*(Math.sin(2*Math.PI*this.frequency*seconds)+.2*Math.sin(2*Math.PI*this.frequency*1.47*seconds)):0}return true}
}
registerProcessor('fretsync-metronome',MetronomeProcessor);export {};
