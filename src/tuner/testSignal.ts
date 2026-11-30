export function guitarTestSignal(frequency:number,snrDb:number,sampleRate=44100,count=4096,phaseOffset=.08):Float32Array {
 const samples=new Float32Array(count);let seed=123456789,power=0;
 const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296*2-1};
 for(let i=0;i<count;i++){const t=i/sampleRate+phaseOffset;const value=.5*Math.min(1,t/.005)*Math.exp(-t*2)*(.28*Math.sin(2*Math.PI*frequency*t)+.85*Math.sin(4*Math.PI*frequency*t)+.65*Math.sin(6*Math.PI*frequency*t)+.16*Math.sin(8*Math.PI*frequency*t));samples[i]=value;power+=value*value}
 const noise=Float32Array.from({length:count},random);let noisePower=0;for(const n of noise)noisePower+=n*n;const gain=Math.sqrt(power/count)/10**(snrDb/20)/Math.sqrt(noisePower/count);for(let i=0;i<count;i++)samples[i]+=noise[i]*gain;return samples;
}
