import {describe,expect,it} from 'vitest';
import {midiFrequency} from '../app/settings';
import {detectPitch,centsBetween} from '../tuner/pitch';
import {renderExerciseAudio,renderGuitarPluck} from './guitarSynth';

function rms(samples:Float32Array,start:number,end:number){
 let sum=0;
 const from=Math.max(0,start),to=Math.min(samples.length,end);
 for(let i=from;i<to;i++)sum+=samples[i]*samples[i];
 return Math.sqrt(sum/Math.max(1,to-from));
}

function highFreqRatio(samples:Float32Array,start:number,end:number){
 let diff=0,total=0;
 const from=Math.max(1,start),to=Math.min(samples.length,end);
 for(let i=from;i<to;i++){
  const d=samples[i]-samples[i-1];
  diff+=d*d;
  total+=samples[i]*samples[i];
 }
 return total>0?Math.sqrt(diff/total):0;
}

describe('Karplus-Strong plucked guitar synthesizer',()=>{
 it.each([40,45,50,55,59,64,69,76,81,86])('matches exact pitch across the guitar neck for MIDI %i',midi=>{
  for(const sampleRate of [44100,48000]){
   const samples=new Float32Array(Math.round(sampleRate*.6));
   renderGuitarPluck(samples,sampleRate,midi,440);
   const start=Math.round(sampleRate*.04);
   const windowLen=Math.round(sampleRate*.12);
   const result=detectPitch(samples.slice(start,start+windowLen),sampleRate);
   expect(result.frequency,`MIDI ${midi} @ ${sampleRate}Hz`).not.toBeNull();
   const target=midiFrequency(midi,440);
   expect(Math.abs(centsBetween(result.frequency!,target)),`MIDI ${midi} @ ${sampleRate}Hz`).toBeLessThan(3);
  }
 });

 it('renders bends, releases and slides to exact target pitches',()=>{
  const sr=44100;
  // Release from +2 semitones down to base note A4 (440 Hz)
  const release=new Float32Array(Math.round(sr*.6));
  renderExerciseAudio(release,sr,[{midi:69,at:0,duration:.55,glide:{from:2,to:0,seconds:.16}}],440);
  const relStart=detectPitch(release.slice(400,4496),sr);
  const relEnd=detectPitch(release.slice(10000,14096),sr);
  expect(relStart.frequency!).toBeGreaterThan(relEnd.frequency!);
  expect(Math.abs(centsBetween(relEnd.frequency!,440))).toBeLessThan(3);

  // Slide up from -2 semitones into E4 (MIDI 64)
  const slide=new Float32Array(Math.round(sr*.6));
  renderExerciseAudio(slide,sr,[{midi:64,at:0,duration:.55,glide:{from:-2,to:0,seconds:.16}}],440);
  const slideStart=detectPitch(slide.slice(400,4496),sr);
  const slideEnd=detectPitch(slide.slice(10000,14096),sr);
  expect(slideStart.frequency!).toBeLessThan(slideEnd.frequency!);
  expect(Math.abs(centsBetween(slideEnd.frequency!,midiFrequency(64,440)))).toBeLessThan(3);
 });

 it('exhibits natural plucked-string decay and high-frequency damping over time',()=>{
  const sr=44100;
  const samples=new Float32Array(Math.round(sr*1.1));
  renderGuitarPluck(samples,sr,52,440); // E3
  const early=rms(samples,Math.round(sr*.01),Math.round(sr*.12));
  const mid=rms(samples,Math.round(sr*.3),Math.round(sr*.45));
  const late=rms(samples,Math.round(sr*.75),Math.round(sr*.95));
  expect(early).toBeGreaterThan(mid);
  expect(mid).toBeGreaterThan(late);
  expect(late).toBeGreaterThan(.002);

  // Upper harmonics decay faster than the fundamental (real string physics)
  const earlyBrightness=highFreqRatio(samples,Math.round(sr*.005),Math.round(sr*.06));
  const lateBrightness=highFreqRatio(samples,Math.round(sr*.45),Math.round(sr*.65));
  expect(earlyBrightness).toBeGreaterThan(lateBrightness);
 });

 it('distinguishes normal pluck, legato, palm mute, dead mute and metronome clicks',()=>{
  const sr=44100;
  const renderTone=(tone?:'legato'|'palm'|'dead'|'tick',duration=.5)=>{
   const buf=new Float32Array(Math.round(sr*.6));
   renderExerciseAudio(buf,sr,[{midi:57,at:0,duration,tone}],440);
   return buf;
  };
  const normal=renderTone(undefined,.5);
  const legato=renderTone('legato',.5);
  const palm=renderTone('palm',.15);
  const dead=renderTone('dead',.08);
  const tick=renderTone('tick',.075);

  // Palm mute and dead note decay much faster than an open plucked string
  expect(rms(normal,Math.round(sr*.12),Math.round(sr*.25))).toBeGreaterThan(rms(palm,Math.round(sr*.12),Math.round(sr*.25))*4);
  expect(rms(palm,Math.round(sr*.03),Math.round(sr*.08))).toBeGreaterThan(rms(dead,Math.round(sr*.03),Math.round(sr*.08)));

  // Legato has a gentler initial onset transient than a picked note
  expect(rms(legato,0,Math.round(sr*.008))).toBeLessThan(rms(normal,0,Math.round(sr*.008)));

  // Metronome click is crisp and decays to silence quickly
  expect(rms(tick,0,Math.round(sr*.02))).toBeGreaterThan(.02);
  expect(rms(tick,Math.round(sr*.065),Math.round(sr*.12))).toBeLessThan(.0005);
 });

 it('normalizes six-string chord strums safely without clipping or non-finite samples',()=>{
  const sr=44100;
  const chord=[40,47,52,56,59,64]; // E major open chord
  const events=chord.map((midi,i)=>({midi,at:i*.02,duration:1.2,gain:1.17}));
  const samples=new Float32Array(Math.round(sr*1.5));
  renderExerciseAudio(samples,sr,events,440);
  let peak=0;
  for(const s of samples){
   expect(Number.isFinite(s)).toBe(true);
   peak=Math.max(peak,Math.abs(s));
  }
  expect(peak).toBeGreaterThan(.3);
  expect(peak).toBeLessThanOrEqual(.850001);
 });
});
