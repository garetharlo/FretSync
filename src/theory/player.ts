import {audioRuntime} from '../audio/runtime';
import {renderExerciseAudio,type GuitarSoundEvent} from '../audio/guitarSynth';
export type SoundEvent = GuitarSoundEvent;
interface ExerciseLoop {from?:number;repetitions?:number;complete?:()=>void}
/** Render the whole exercise once; AudioBufferSource looping stays on the shared audio clock. */
export class ExercisePlayer {
 private generation=0;private unregister:()=>void;private source:AudioBufferSourceNode|undefined;private began=0;private length=0;private events:SoundEvent[]=[];private repeating=false;private loopFrom=0;
 constructor(){this.unregister=audioRuntime.onStop(()=>this.stop())}
 get playing(){return !!this.source}
 destroy(){this.stop();this.unregister()}
 async play(events:SoundEvent[],seconds:number,referenceA:number,loop:boolean,options:ExerciseLoop={}){this.stop();const generation=this.generation;await audioRuntime.unlock();if(generation!==this.generation)return;const ctx=audioRuntime.context;const buffer=ctx.createBuffer(1,Math.ceil(seconds*ctx.sampleRate),ctx.sampleRate),samples=buffer.getChannelData(0);
 renderExerciseAudio(samples,ctx.sampleRate,events,referenceA);
 const source=ctx.createBufferSource();source.buffer=buffer;source.loop=loop;source.loopStart=options.from??0;source.loopEnd=seconds;
 source.connect(ctx.destination);this.events=events;this.length=seconds;this.repeating=loop;this.loopFrom=source.loopStart;
 this.began=ctx.currentTime+.025;this.source=source;source.start(this.began);
 if(loop&&options.repetitions)source.stop(this.began+this.loopFrom+(seconds-this.loopFrom)*options.repetitions);
 source.onended=()=>{
  source.disconnect();
  if(this.source===source){this.source=undefined;options.complete?.()}
 };
 }
 get elapsed(){return this.source?audioRuntime.time-this.began:-1}
 /** Audio-clock time the current sound buffer started, or -1 when nothing plays. */
 get startedAt(){return this.source?this.began:-1}
 active(){let elapsed=this.elapsed;if(elapsed<0)return [];if(this.repeating&&elapsed>=this.loopFrom)elapsed=this.loopFrom+(elapsed-this.loopFrom)%(this.length-this.loopFrom);return this.events.filter(e=>e.tone!=='tick'&&elapsed>=e.at&&elapsed<e.at+e.duration).map(e=>e.midi)}
 stop(){this.generation++;if(this.source){try{this.source.stop()}catch{}this.source.disconnect();this.source=undefined}this.events=[]}
}
