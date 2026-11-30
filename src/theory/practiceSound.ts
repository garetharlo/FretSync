import {barBeats, patternBeats, tickTimes, type Pattern, type Step, type Voice} from './practiceModel';
import type {SoundEvent} from './player';

export function voiceSound(voice:Voice,at:number,duration:number,gain=1):SoundEvent {
 const {note,move,bend,from,vibrato}=voice;
 const event:SoundEvent={midi:note.midi,at,duration,gain};
 const travel=Math.min(.24,duration*.56);
 if(move==='bend')event.glide={from:0,to:bend!,seconds:travel};
 if(move==='release')event.glide={from:bend!,to:0,seconds:travel};
 if(move==='slide'&&from)event.glide={from:from.midi-note.midi,to:0,seconds:travel};
 if(move==='vibrato'||vibrato)event.vibrato=vibrato?.24:.38;
 if(move==='hammer'||move==='pull'){event.tone='legato';event.gain=gain*.65}
 if(move==='palm'||move==='dead'){event.tone=move;event.duration=Math.min(duration,move==='palm'?.15:.08)}
 return event;
}
function click(at:number,accent:boolean):SoundEvent {
 return {midi:accent?92:84,at,duration:.075,tone:'tick',gain:accent?.6:.39};
}
export function stepSound(step:Step,at:number,duration:number){
 const voices=step.stroke==='up'?[...step.voices].reverse():step.voices;
 return voices.map((voice,i)=>{
  const spread=step.strum?Math.min(.026,duration/10)*i:0;
  return voiceSound(voice,at+spread,Math.max(.045,duration*.94-spread),step.accent?1.17:1);
 });
}
export function practiceSound(pattern:Pattern,bpm:number,countIn:boolean,seconds?:number,clickTempo=bpm){
 const secondsPerBeat=60/bpm;
 const intro=countIn?barBeats*60/clickTempo:0;
 const events=countIn?tickTimes(clickTempo,barBeats).map(t=>click(t.time,t.accent)):[];
 const length=seconds??patternBeats(pattern.steps)*secondsPerBeat;
 if(pattern.metronome){
  events.push(...tickTimes(bpm,Math.round(length/secondsPerBeat*1e6)/1e6,pattern.metronome,pattern.silentBars)
   .map(t=>click(intro+t.time,t.accent)));
 }
 const starts:number[]=[];
 let beats=0;
 for(const step of pattern.steps){
  const at=beats*secondsPerBeat;
  starts.push(at);
  // Ringing notes stop at the end of the pattern (with the synth's own release) instead of being cut by the loop.
  const sounding=step.ring===undefined?step.beats*secondsPerBeat:Math.min(step.ring*secondsPerBeat,length-at);
  if(!step.silentGuide)events.push(...stepSound(step,intro+at,sounding));
  beats+=step.beats;
 }
 return {events,starts,intro,length};
}
