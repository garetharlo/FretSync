import {midiFrequency} from '../app/settings';
import {applyGuitarBody, mixGuitarNote} from '../audio/guitarSynth';
import type {Arrangement, BassEvent, ChordEvent, DrumEvent, DrumSound} from './arrange';

export type JamPart='drums'|'bass'|'chords';
export const JAM_PARTS:JamPart[]=['drums','bass','chords'];

const TABLE=4096,sine=new Float32Array(TABLE+1);
for(let i=0;i<=TABLE;i++)sine[i]=Math.sin(2*Math.PI*i/TABLE);
/** Sine of a phase given in cycles (fast table lookup). */
const sin=(cycles:number)=>{const x=(cycles-Math.floor(cycles))*TABLE,i=x|0;return sine[i]+(sine[i+1]-sine[i])*(x-i)};

function noise(seed:number){let s=seed>>>0||1;return ()=>((s=(Math.imul(s,1664525)+1013904223)>>>0)/2147483648)-1}

/** One hit of each drum, made once per sample rate and then mixed in as often as needed. */
const drumCache=new Map<string,Float32Array>();
function drum(sound:DrumSound,rate:number){
 const key=sound+rate;
 const cached=drumCache.get(key);
 if(cached)return cached;
 const seconds:Record<DrumSound,number>={kick:.45,snare:.28,rim:.06,hat:.07,open:.4,ride:.9,chick:.06,shaker:.08,crash:1.8,stick:.05};
 const out=new Float32Array(Math.round(seconds[sound]*rate)),random=noise(sound.length*977+7);
 let phase=0,last=0,last2=0;
 // High-passed noise: the bright hiss of cymbals and snare wires.
 const hiss=()=>{const x=random(),y=x-last;last=x;const z=y-last2;last2=y;return z*.5};
 const metal=(t:number,base:number)=>[1,1.47,2.03,2.76,3.71,4.93].reduce((sum,ratio,i)=>sum+sin(base*ratio*t)*(i%2?.7:1),0)/6;
 for(let i=0;i<out.length;i++){
  const t=i/rate;
  let v=0;
  if(sound==='kick'){
   phase+=(48+120*Math.exp(-t*32))/rate;
   v=sin(phase)*Math.exp(-t*7)*Math.min(1,t/.002)+random()*Math.exp(-t*400)*.25;
  }else if(sound==='snare')v=(sin(185*t)*.5*Math.exp(-t*28)+sin(330*t)*.25*Math.exp(-t*34))+hiss()*1.1*Math.exp(-t*15);
  else if(sound==='rim')v=(sin(1650*t)*.6+sin(820*t)*.5)*Math.exp(-t*95);
  else if(sound==='hat')v=hiss()*Math.exp(-t*75)*.9;
  else if(sound==='open')v=(hiss()*.8+metal(t,3400)*.25)*Math.exp(-t*7.5);
  else if(sound==='chick')v=(hiss()*.6+metal(t,3000)*.3)*Math.exp(-t*65);
  else if(sound==='ride')v=(metal(t,2400)*.55*Math.exp(-t*3.6)+hiss()*.35*Math.exp(-t*12))*Math.min(1,t/.0015);
  else if(sound==='shaker')v=hiss()*Math.min(1,t/.012)*Math.exp(-t*55)*.8;
  else if(sound==='crash')v=(hiss()*.7+metal(t,3100)*.35)*Math.exp(-t*2.4);
  else v=(sin(2500*t)*.6+sin(1150*t)*.5)*Math.exp(-t*130);
  out[i]=v;
 }
 drumCache.set(key,out);
 return out;
}
const drumLevel:Record<DrumSound,number>={kick:.95,snare:.5,rim:.32,hat:.2,open:.18,ride:.15,chick:.18,shaker:.12,crash:.22,stick:.35};

export function renderDrums(samples:Float32Array,rate:number,events:readonly DrumEvent[]){
 for(const {sound,at,gain} of events){
  const hit=drum(sound,rate),begin=Math.round(at*rate),level=gain*drumLevel[sound];
  const end=Math.min(samples.length,begin+hit.length);
  for(let i=Math.max(0,begin);i<end;i++)samples[i]+=hit[i-begin]*level;
 }
}

/** A fingered electric bass: bright at the start, the upper harmonics fading first. */
export function renderBass(samples:Float32Array,rate:number,events:readonly BassEvent[],referenceA:number){
 for(const {midi,at,duration,gain} of events){
  const hz=midiFrequency(midi,referenceA),begin=Math.round(at*rate),release=.04;
  const count=Math.min(samples.length-begin,Math.round((duration+release)*rate));
  const harmonics=Array.from({length:9},(_,k)=>({ratio:k+1,level:1/Math.pow(k+1,1.25),decay:1.4+1.6*k})).filter(h=>h.ratio*hz<4000);
  for(let i=0;i<count;i++){
   const t=i/rate;
   const env=Math.min(1,t/.004)*(t>duration?Math.max(0,1-(t-duration)/release):1);
   let v=0;
   for(const h of harmonics)v+=sin(hz*h.ratio*t)*h.level*Math.exp(-t*h.decay);
   samples[begin+i]+=v*env*gain*.42;
  }
 }
}

function renderKeys(samples:Float32Array,rate:number,event:ChordEvent,referenceA:number){
 const organ=event.instrument==='organ',release=organ?.06:.09;
 for(const midi of event.midis){
  const hz=midiFrequency(midi,referenceA),begin=Math.round(event.at*rate);
  const count=Math.min(samples.length-begin,Math.round((event.duration+release)*rate));
  for(let i=0;i<count;i++){
   const t=i/rate;
   const env=Math.min(1,t/(organ?.012:.003))*(t>event.duration?Math.max(0,1-(t-event.duration)/release):1);
   let v;
   // Organ: steady drawbars with a gentle rotating-speaker wobble. Keys: an electric piano with a bell-like tine.
   if(organ)v=(sin(hz*.5*t)*.45+sin(hz*t)+sin(hz*2*t)*.5+sin(hz*3*t)*.3+sin(hz*4*t)*.18)*(1+.12*sin(5.6*t))*.5;
   else v=sin(hz*t)*Math.exp(-t*1.6)+sin(hz*2*t)*.32*Math.exp(-t*3.2)+sin(hz*3*t)*.1*Math.exp(-t*6)+sin(hz*14.2*t)*.14*Math.exp(-t*30);
   samples[begin+i]+=v*env*event.gain*(organ?.09:.16);
  }
 }
}

export function renderChords(samples:Float32Array,rate:number,events:readonly ChordEvent[],referenceA:number){
 let guitar=false;
 for(const event of events){
  if(event.instrument!=='guitar'){renderKeys(samples,rate,event,referenceA);continue}
  guitar=true;
  // A strum reaches the strings one after another: low to high going down, high to low (top strings only) going up.
  const strings=event.stroke==='up'?[...event.midis].reverse().slice(0,4):event.midis;
  const spread=event.short?.006:event.stroke==='up'?.008:.011;
  strings.forEach((midi,i)=>mixGuitarNote(samples,rate,{midi,at:event.at+i*spread,duration:event.duration,
   gain:event.gain*(event.stroke==='up'?.75:1)*.55,tone:event.short?'palm':undefined},referenceA));
 }
 if(guitar)applyGuitarBody(samples,rate);
}

export interface RenderedJam {countIn:Float32Array;loops:Record<JamPart,Float32Array>}
/**
 * Render each part separately (so any can be muted while playing) as one seamless loop of the progression.
 * Sound still ringing at the end of the loop is folded back onto its start, as it is heard when the loop repeats.
 * All parts share one level so muting one never changes the others.
 */
export function renderJam(arrangement:Arrangement,rate:number,referenceA:number):RenderedJam{
 const {intro,length}=arrangement,tail=2,introSamples=Math.round(intro*rate),loopSamples=Math.round(length*rate);
 const total=introSamples+loopSamples+Math.round(tail*rate);
 const full:Record<JamPart,Float32Array>={drums:new Float32Array(total),bass:new Float32Array(total),chords:new Float32Array(total)};
 renderDrums(full.drums,rate,arrangement.drums);
 renderBass(full.bass,rate,arrangement.bass,referenceA);
 renderChords(full.chords,rate,arrangement.chordEvents,referenceA);
 const countIn=full.drums.slice(0,introSamples);
 const loops={} as Record<JamPart,Float32Array>;
 for(const part of JAM_PARTS){
  const loop=full[part].slice(introSamples,introSamples+loopSamples);
  for(let i=introSamples+loopSamples,j=0;i<total;i++,j=(j+1)%loopSamples)loop[j]+=full[part][i];
  loops[part]=loop;
 }
 let peak=0;
 for(let i=0;i<loopSamples;i++)peak=Math.max(peak,Math.abs(loops.drums[i]+loops.bass[i]+loops.chords[i]));
 for(let i=0;i<countIn.length;i++)peak=Math.max(peak,Math.abs(countIn[i]));
 const scale=peak>.85?.85/peak:1;
 if(scale<1){for(const part of JAM_PARTS)loops[part].forEach((v,i,a)=>{a[i]=v*scale});countIn.forEach((v,i,a)=>{a[i]=v*scale})}
 return {countIn,loops};
}
