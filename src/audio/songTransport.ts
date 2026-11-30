import type {TrainerState} from './trainer';
import type {Meter} from './barGrid';

export interface PositionAnchor {
 type:'position';
 revision:number;
 position:number;
 contextTime:number;
 advancesAt:number;
 playing:boolean;
 rate:number;
 trainer?:TrainerState|null;
}
export interface LoopPass {
 type:'loop';
 revision:number;
 hash:string;
 loadId:number;
 trainerId:number;
 trainer:TrainerState|null;
 completedSpeed:number;
 clean:boolean;
}
export type SourceReport=PositionAnchor|LoopPass;
export type SourceAction=
 |{type:'load';channels:Float32Array[];sampleRate:number;hash:string;loadId:number}
 |{type:'clear'}
 |{type:'settings';start:number;end:number;loop:boolean;bpm:number;count:boolean;beatsPerBar?:Meter}
 |{type:'seek';time:number}
 |{type:'pause'}
 |{type:'play';count:boolean}
 |{type:'rate';rate:number}
 |{type:'trainer';state:TrainerState|null;id:number}
 |{type:'reject'}
export type SourceCommand=SourceAction&{revision:number};

export function songTime(anchor:PositionAnchor,now:number,end:number){
 const elapsed=anchor.playing?Math.max(0,now-anchor.advancesAt):0;
 return Math.min(end,anchor.position+elapsed*anchor.rate);
}
