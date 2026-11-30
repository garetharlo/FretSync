import {waveFile} from './wave-file.mjs';

const rate=44100, beat=.72;
export const hardMixDuration=34;
export const hardMixRatios=[1,.5,.25];
export const hardMixTruth=[
 [67,4.05,2.1],[69,6.15,.72],[71,6.87,1.72,1],[67,9.03,2.88],
 [64,12.12,.69],[66,12.81,1.35],[67,14.24,2.75,-1],[62,17.29,1.22],
 [64,18.51,.64],[67,19.15,2.22],[69,21.54,1.51,1],[66,23.22,2.04],
 [64,25.5,.62],[62,26.12,1.53],[67,27.78,2.84,-1],[64,31.03,2.23],
].map(([midiPitch,startTime,duration,bend=0])=>({midiPitch,startTime,duration,bend}));
const chords=[[45,60,64,72],[41,57,65,69],[48,60,67,74],[43,59,62,71]];
const melody=[72,74,76,72,69,67,71,74,77,76,72,71];
const omega=pitch=>2*Math.PI*440*2**((pitch-69)/12);
const clamp=x=>Math.max(0,Math.min(1,x));

function reverb(delay,gain){
 const line=new Float32Array(Math.round(rate*delay));
 let index=0;
 return input=>{
  const echo=line[index];
  line[index]=input+echo*.39;
  index=(index+1)%line.length;
  return input+echo*gain;
 };
}

function stems(){
 const count=rate*hardMixDuration;
 const left=new Float32Array(count),right=new Float32Array(count);
 const guitarL=new Float32Array(count),guitarR=new Float32Array(count);
 const roomL=reverb(.107,.29),roomR=reverb(.143,.26);
 const ampL=reverb(.119,.31),ampR=reverb(.173,.28);
 let seed=395,noteIndex=0,phase=0,previousPitch=0,guitarEnergy=0,bandEnergy=0;
 const chordHz=chords.map(chord=>chord.map(omega));
 const vocals=melody.map(omega);
 for(let i=0;i<count;i++){
  const time=i/rate;
  const beatIndex=Math.floor(time/beat),pulse=time-beatIndex*beat;
  const chord=chordHz[Math.floor(beatIndex/4)%chords.length];
  const bassHz=chord[0]*(beatIndex%4===3?1.4983:1);
  const bass=(Math.sin(bassHz*pulse)+.45*Math.sin(2*bassHz*pulse)+.19*Math.sin(3*bassHz*pulse))
   *.19*clamp(pulse/.012)*Math.exp(-3.7*pulse);
  const keyStep=Math.floor((time+.12)/(beat*.5)),keyTime=(time+.12)%(beat*.5);
  const keyHz=chord[1+(keyStep*2+Math.floor(keyStep/4))%3];
  const keys=(Math.sin(keyHz*keyTime)+.48*Math.sin(keyHz*2.002*keyTime)+.2*Math.sin(keyHz*3.011*keyTime))
   *.13*clamp(keyTime/.017)*Math.exp(-5.5*keyTime);
  const pad=.026*(Math.sin(chord[1]*time)+Math.sin(chord[2]*time+.3)+Math.sin(chord[3]*time+.4));
  const phrase=(time+.21)%(beat*1.5),voiceHz=vocals[Math.floor((time+.21)/(beat*1.5))%vocals.length];
  const voicedPhase=voiceHz*phrase+1.1*Math.sin(2*Math.PI*5.3*phrase);
  const voice=.126*clamp(phrase/.12)*clamp((beat*1.5-phrase)/.24)*
   (Math.sin(voicedPhase)+.4*Math.sin(2*voicedPhase)+.27*Math.sin(3*voicedPhase)+.3*Math.sin(5*voicedPhase));
  seed=(Math.imul(1664525,seed)+1013904223)>>>0;
  const noise=seed/2147483648-1;
  const hit=beatIndex%2===0?.20*Math.sin(2*Math.PI*(49*pulse+.9*(1-Math.exp(-65*pulse))))*Math.exp(-22*pulse):
   .22*noise*Math.exp(-34*pulse);
  const drums=hit+.064*noise*Math.exp(-60*(time%(beat*.5)));
  left[i]=roomL(bass+.79*voice+keys+pad+drums);
  right[i]=roomR(.94*bass+voice+.68*keys+1.16*pad+.83*drums);

  if(noteIndex+1<hardMixTruth.length&&time>=hardMixTruth[noteIndex+1].startTime)noteIndex++;
  const note=hardMixTruth[noteIndex],age=time-note.startTime;
  let guitar=0;
  if(age>=0&&age<note.duration){
   const legato=noteIndex>0&&note.startTime-(hardMixTruth[noteIndex-1].startTime+hardMixTruth[noteIndex-1].duration)<.025;
   if(!previousPitch)previousPitch=note.midiPitch;
   const pitch=note.midiPitch+(legato?(previousPitch-note.midiPitch)*(1-clamp(age/.046)):0)
    +note.bend*clamp((age-note.duration*.57)/.28)+.08*Math.sin(age*33)*clamp(age/.35);
   phase=(phase+omega(pitch)/rate)%(2*Math.PI);
   const pick=(legato?.07:.48)*Math.exp(-11*age);
   const envelope=clamp(age/(legato?.042:.013))*clamp((note.duration-age)/.064)*Math.exp(-.43*age);
   guitar=envelope*Math.tanh(1.25*(Math.sin(phase)+(.34+pick)*Math.sin(2*phase)+
    (.18+pick*.8)*Math.sin(3*phase)+(.08+pick*.5)*Math.sin(4*phase)+.05*Math.sin(6*phase)));
   if(legato?age>=.046:true)previousPitch=note.midiPitch;
  }
  guitarL[i]=ampL(guitar);
  guitarR[i]=ampR(.86*guitar);
  if(time>=hardMixTruth[0].startTime){
   guitarEnergy+=guitarL[i]**2+guitarR[i]**2;
   bandEnergy+=left[i]**2+right[i]**2;
  }
 }
 return {left,right,guitarL,guitarR,unity:Math.sqrt(bandEnergy/guitarEnergy)};
}

// Set guitar-to-band RMS after reverb over the lead section, then apply
// common gain to both stems to keep their ratio through PCM conversion.
export function makeHardMixes(ratios=hardMixRatios){
 const {left,right,guitarL,guitarR,unity}=stems();
 return ratios.map(ratio=>{
  const gain=ratio*unity;
  let peak=0;
  for(let i=0;i<left.length;i++){
   peak=Math.max(peak,Math.abs(left[i]+gain*guitarL[i]),Math.abs(right[i]+gain*guitarR[i]));
  }
  const level=.9/peak;
  return waveFile(hardMixDuration,rate,(_time,index)=>[
   level*(left[index]+gain*guitarL[index]),level*(right[index]+gain*guitarR[index])
  ],2);
 });
}
