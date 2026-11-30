export interface PitchResult {frequency:number|null;confidence:number;rms:number}
// YIN's cumulative mean-normalized difference finds the repeated waveform,
// rather than confusing a strong second/third harmonic with the string's pitch.
export function detectPitch(samples:Float32Array,sampleRate:number,minHz=40,maxHz=1500):PitchResult {
 let mean=0;for(const v of samples)mean+=v;mean/=samples.length;
 let energy=0;for(const v of samples)energy+=(v-mean)**2;const rms=Math.sqrt(energy/samples.length);
 if(rms<.002||samples.length<512)return {frequency:null,confidence:0,rms};
 const maxTau=Math.min(Math.floor(sampleRate/minHz),Math.floor(samples.length/2)-1),minTau=Math.max(2,Math.floor(sampleRate/maxHz)),size=Math.floor(samples.length/2);
 const difference=new Float64Array(maxTau+1),normalized=new Float64Array(maxTau+1);normalized[0]=1;
 for(let tau=1;tau<=maxTau;tau++){let sum=0;for(let j=0;j<size;j++){const delta=samples[j]-samples[j+tau];sum+=delta*delta}difference[tau]=sum}
 let cumulative=0;for(let tau=1;tau<=maxTau;tau++){cumulative+=difference[tau];normalized[tau]=cumulative>0?difference[tau]*tau/cumulative:1}
 let candidate=-1;
 for(let tau=minTau;tau<maxTau;tau++){if(normalized[tau]<.14){while(tau+1<=maxTau&&normalized[tau+1]<normalized[tau])tau++;candidate=tau;break}}
 if(candidate<0)return {frequency:null,confidence:0,rms};
 const confidence=1-normalized[candidate];if(confidence<.8)return {frequency:null,confidence,rms};
 const left=normalized[Math.max(1,candidate-1)],center=normalized[candidate],right=normalized[Math.min(maxTau,candidate+1)],denominator=left-2*center+right;
 const period=candidate+(Math.abs(denominator)>1e-12?.5*(left-right)/denominator:0),frequency=sampleRate/period;
 return {frequency:frequency>=minHz&&frequency<=maxHz?frequency:null,confidence,rms};
}
export const centsBetween=(frequency:number,target:number)=>1200*Math.log2(frequency/target);
export class PitchSmoother {
 private history:number[]=[];private candidate:number[]=[];
 reset(){this.history=[];this.candidate=[]}
 push(frequency:number|null):number|null {if(!frequency){this.reset();return null}const last=this.history.at(-1);if(last&&Math.abs(centsBetween(frequency,last))>500){this.candidate.push(frequency);if(this.candidate.length<3)return null;if(Math.abs(centsBetween(this.candidate[0],frequency))>100){this.candidate=[frequency];return null}this.history=[]}else this.candidate=[];this.history.push(frequency);this.history=this.history.slice(-5);const sorted=[...this.history].sort((a,b)=>a-b);return sorted[Math.floor(sorted.length/2)]}
}
