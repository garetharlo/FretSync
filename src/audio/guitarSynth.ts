import {midiFrequency} from '../app/settings';

export interface GuitarSoundEvent {
 midi:number;
 at:number;
 duration:number;
 glide?:{from:number;to:number;seconds:number};
 vibrato?:number;
 tone?:'legato'|'palm'|'dead'|'tick';
 gain?:number;
}

const clamp=(value:number,min:number,max:number)=>Math.max(min,Math.min(max,value));

function createRng(seed:number){
 let state=(seed>>>0)||1;
 return ()=>{
  state=(state+0x6d2b79f5)>>>0;
  let t=Math.imul(state^(state>>>15),1|state);
  t=(t+Math.imul(t^(t>>>7),61|t))^t;
  return (((t^(t>>>14))>>>0)/4294967296)*2-1;
 };
}

interface Biquad {b0:number;b1:number;b2:number;a1:number;a2:number}

function peakingEq(sampleRate:number,frequency:number,q:number,gainDb:number):Biquad {
 const f0=clamp(frequency,20,sampleRate*.42);
 const a=10**(gainDb/40);
 const w0=2*Math.PI*f0/sampleRate;
 const cosW=Math.cos(w0);
 const alpha=Math.sin(w0)/(2*q);
 const a0=1+alpha/a;
 return {
  b0:(1+alpha*a)/a0,
  b1:(-2*cosW)/a0,
  b2:(1-alpha*a)/a0,
  a1:(-2*cosW)/a0,
  a2:(1-alpha/a)/a0
 };
}

function lowpassBiquad(sampleRate:number,frequency:number,q:number):Biquad {
 const f0=clamp(frequency,20,sampleRate*.42);
 const w0=2*Math.PI*f0/sampleRate;
 const cosW=Math.cos(w0);
 const alpha=Math.sin(w0)/(2*q);
 const a0=1+alpha;
 return {
  b0:((1-cosW)/2)/a0,
  b1:(1-cosW)/a0,
  b2:((1-cosW)/2)/a0,
  a1:(-2*cosW)/a0,
  a2:(1-alpha)/a0
 };
}

function highpassBiquad(sampleRate:number,frequency:number,q:number):Biquad {
 const f0=clamp(frequency,20,sampleRate*.42);
 const w0=2*Math.PI*f0/sampleRate;
 const cosW=Math.cos(w0);
 const alpha=Math.sin(w0)/(2*q);
 const a0=1+alpha;
 return {
  b0:((1+cosW)/2)/a0,
  b1:-(1+cosW)/a0,
  b2:((1+cosW)/2)/a0,
  a1:(-2*cosW)/a0,
  a2:(1-alpha)/a0
 };
}

function runBiquad(samples:Float32Array,filter:Biquad){
 const {b0,b1,b2,a1,a2}=filter;
 let x1=0,x2=0,y1=0,y2=0;
 for(let i=0;i<samples.length;i++){
  const x0=samples[i];
  const y0=b0*x0+b1*x1+b2*x2-a1*y1-a2*y2;
  x2=x1;x1=x0;y2=y1;y1=y0;
  samples[i]=y0;
 }
}

/**
 * Shape raw plucked-string waveguide output with guitar body warmth,
 * pickup/string presence, sub-bass cleanup, and natural high-end roll-off.
 */
export function applyGuitarBody(samples:Float32Array,sampleRate:number){
 runBiquad(samples,highpassBiquad(sampleRate,55,.707));
 runBiquad(samples,peakingEq(sampleRate,185,1.1,3));
 runBiquad(samples,peakingEq(sampleRate,2300,1.1,2.2));
 runBiquad(samples,lowpassBiquad(sampleRate,5200,.707));
}

/**
 * Mix a crisp woody metronome click (distinct from guitar strings).
 */
export function mixMetronomeTick(samples:Float32Array,sampleRate:number,event:GuitarSoundEvent,referenceA:number){
 const begin=Math.round(event.at*sampleRate);
 if(begin>=samples.length)return;
 const count=Math.min(samples.length-begin,Math.round(Math.min(event.duration,.06)*sampleRate));
 if(count<=0)return;
 const hz=midiFrequency(event.midi,referenceA);
 const gain=event.gain??.5;
 for(let i=0;i<count;i++){
  const time=i/sampleRate;
  const env=Math.exp(-time*125)*Math.min(1,time/.0012);
  const click=Math.sin(2*Math.PI*hz*time)+.22*Math.sin(2*Math.PI*hz*1.47*time);
  samples[begin+i]+=click*.2*gain*env;
 }
}

/**
 * Extended Karplus-Strong physical-modeling plucked guitar string.
 * Uses 4-point cubic Lagrange fractional delay and a linear-phase 3-point symmetric
 * loop filter (exact 1.0-sample phase delay) for sub-cent pitch accuracy across
 * the fretboard, including smooth continuous bends, releases, slides, and vibrato.
 */
export function mixGuitarNote(samples:Float32Array,sampleRate:number,event:GuitarSoundEvent,referenceA:number){
 const begin=Math.round(event.at*sampleRate);
 if(begin>=samples.length||begin<0)return;
 const count=Math.min(samples.length-begin,Math.round(event.duration*sampleRate));
 if(count<=0)return;
 const {glide,vibrato,tone}=event;
 const gain=event.gain??1;
 const baseHz=midiFrequency(event.midi,referenceA);
 const startSemi=glide?glide.from:0;
 const minSemi=Math.min(0,glide?Math.min(glide.from,glide.to):0)-(vibrato??0);
 const startHz=Math.max(25,baseHz*2**(startSemi/12));
 const minHz=Math.max(25,baseHz*2**(minSemi/12));
 const startPeriod=sampleRate/startHz;
 const maxPeriod=sampleRate/minHz;

 let ringSize=64;
 while(ringSize<Math.ceil(maxPeriod)+16)ringSize<<=1;
 const mask=ringSize-1;
 const ring=new Float32Array(ringSize);
 const initLen=Math.min(ringSize-4,Math.max(8,Math.ceil(startPeriod)+8));

 // Craft the pluck excitation: seeded noise -> pick softness filter -> pick-position comb -> DC/RMS normalize.
 const rng=createRng((Math.round(event.midi*131)^Math.imul(begin+1,2654435761))>>>0);
 const excitation=new Float32Array(initLen);
 for(let i=0;i<initLen;i++)excitation[i]=rng();

 const pickAlpha=tone==='legato'?.16:tone==='palm'?.34:tone==='dead'?.5:
  clamp(.62-(event.midi-40)*.006+(gain>1.05?.08:0),.28,.68);
 const filterPasses=tone==='legato'?2:1;
 for(let pass=0;pass<filterPasses;pass++){
  let state=0;
  for(let i=0;i<initLen;i++){
   state+=pickAlpha*(excitation[i]-state);
   excitation[i]=state;
  }
 }

 const pickPos=tone==='legato'?.32:tone==='palm'?.15:.21;
 const pickMix=tone==='dead'?.35:.72;
 const pickDelay=Math.max(1,Math.min(initLen-1,Math.round(startPeriod*pickPos)));
 const combed=new Float32Array(initLen);
 for(let i=0;i<initLen;i++){
  combed[i]=excitation[i]-(i>=pickDelay?pickMix*excitation[i-pickDelay]:0);
 }

 let mean=0;
 for(let i=0;i<initLen;i++)mean+=combed[i];
 mean/=initLen;
 let power=0;
 for(let i=0;i<initLen;i++){
  const centered=combed[i]-mean;
  combed[i]=centered;
  power+=centered*centered;
 }
 const rms=Math.sqrt(power/initLen)||1;
 const targetRms=tone==='dead'?.34:.42;
 const norm=targetRms/rms;
 for(let i=0;i<initLen;i++){
  ring[(ringSize-initLen+i)&mask]=combed[i]*norm;
 }

 // String sustain (T60) and symmetric 3-point low-pass damping coefficient c (0 <= c <= 0.25).
 const normalT60=clamp(3.6-(event.midi-40)*.045,1.3,3.8);
 const t60=tone==='dead'?.055:tone==='palm'?.16:tone==='legato'?normalT60*.85:normalT60;
 const normalC=clamp(.18-(event.midi-40)*.0028,.05,.2);
 const dampC=tone==='dead'?.25:tone==='palm'?.24:tone==='legato'?Math.min(.22,normalC+.03):normalC;
 const centerW=1-2*dampC;

 const attackSamples=Math.max(1,Math.min(Math.floor(count*.25),Math.round(sampleRate*(tone==='legato'?.012:.0018))));
 const releaseSamples=Math.max(1,Math.min(Math.floor(count*.35),Math.round(sampleRate*.045)));
 const modulated=!!(glide||vibrato);
 const glideSeconds=glide?Math.max(1e-6,glide.seconds):1;

 // Pre-compute constant loop coefficients when pitch is steady.
 const steadyDelay=clamp(startPeriod-1,2,ringSize-5);
 const steadyInt=Math.floor(steadyDelay);
 const steadyFrac=steadyDelay-steadyInt;
 const sc0=-steadyFrac*(steadyFrac-1)*(steadyFrac-2)/6;
 const sc1=(steadyFrac+1)*(steadyFrac-1)*(steadyFrac-2)/2;
 const sc2=-(steadyFrac+1)*steadyFrac*(steadyFrac-2)/2;
 const sc3=(steadyFrac+1)*steadyFrac*(steadyFrac-1)/6;
 const steadyLoopGain=Math.min(.9985,Math.exp(-6.907755/(startHz*t60)));

 let prevRaw1=0,prevRaw2=0;
 const level=gain*(tone==='dead'?.42:.56);

 for(let i=0;i<count;i++){
  let raw:number,loopGain:number;
  if(modulated){
   const time=i/sampleRate;
   const glideProgress=glide?Math.min(1,time/glideSeconds):1;
   const semi=glide?glide.from+(glide.to-glide.from)*glideProgress:0;
   const pulse=vibrato&&glideProgress===1?vibrato*Math.min(1,(time-(glide?.seconds??0))*4)*Math.sin(time*Math.PI*10):0;
   const hz=Math.max(25,baseHz*2**((semi+pulse)/12));
   const delay=clamp(sampleRate/hz-1,2,ringSize-5);
   const intPart=Math.floor(delay);
   const frac=delay-intPart;
   const c0=-frac*(frac-1)*(frac-2)/6;
   const c1=(frac+1)*(frac-1)*(frac-2)/2;
   const c2=-(frac+1)*frac*(frac-2)/2;
   const c3=(frac+1)*frac*(frac-1)/6;
   const ym1=ring[(i-intPart+1)&mask];
   const y0=ring[(i-intPart)&mask];
   const y1=ring[(i-intPart-1)&mask];
   const y2=ring[(i-intPart-2)&mask];
   raw=c0*ym1+c1*y0+c2*y1+c3*y2;
   loopGain=Math.min(.9985,Math.exp(-6.907755/(hz*t60)));
  }else{
   const ym1=ring[(i-steadyInt+1)&mask];
   const y0=ring[(i-steadyInt)&mask];
   const y1=ring[(i-steadyInt-1)&mask];
   const y2=ring[(i-steadyInt-2)&mask];
   raw=sc0*ym1+sc1*y0+sc2*y1+sc3*y2;
   loopGain=steadyLoopGain;
  }

  const filtered=loopGain*(dampC*raw+centerW*prevRaw1+dampC*prevRaw2);
  prevRaw2=prevRaw1;
  prevRaw1=raw;
  ring[i&mask]=filtered;

  let env=1;
  if(i<attackSamples)env*=i/attackSamples;
  const remaining=count-i;
  if(remaining<releaseSamples){
   env*=.5*(1-Math.cos(Math.PI*remaining/releaseSamples));
  }

  let sample=filtered;
  if(tone==='dead'&&i<sampleRate*.015){
   sample+=rng()*.18*Math.exp(-(i/sampleRate)*200);
  }
  samples[begin+i]+=sample*level*env;
 }
}

/**
 * Render an entire exercise (guitar notes + optional metronome clicks) into a mono PCM buffer.
 */
export function renderExerciseAudio(samples:Float32Array,sampleRate:number,events:readonly GuitarSoundEvent[],referenceA:number){
 let hasGuitar=false;
 for(const event of events){
  if(event.tone==='tick')continue;
  hasGuitar=true;
  mixGuitarNote(samples,sampleRate,event,referenceA);
 }
 if(hasGuitar)applyGuitarBody(samples,sampleRate);
 for(const event of events){
  if(event.tone==='tick')mixMetronomeTick(samples,sampleRate,event,referenceA);
 }
 let peak=0;
 for(let i=0;i<samples.length;i++)peak=Math.max(peak,Math.abs(samples[i]));
 if(peak>.85){
  const scale=.85/peak;
  for(let i=0;i<samples.length;i++)samples[i]*=scale;
 }
}

/**
 * Render a single plucked guitar note into a mono PCM buffer (e.g. for fretboard auditioning).
 */
export function renderGuitarPluck(samples:Float32Array,sampleRate:number,midi:number,referenceA:number){
 const duration=samples.length/sampleRate;
 mixGuitarNote(samples,sampleRate,{midi,at:0,duration},referenceA);
 applyGuitarBody(samples,sampleRate);
 let peak=0;
 for(let i=0;i<samples.length;i++)peak=Math.max(peak,Math.abs(samples[i]));
 if(peak>.85){
  const scale=.85/peak;
  for(let i=0;i<samples.length;i++)samples[i]*=scale;
 }
}
