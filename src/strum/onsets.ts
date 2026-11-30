/** A sudden rise in sound, such as a strum or a click. time is on the audio clock (seconds). */
export interface Onset {time:number;strength:number}

const SIZE=1024,HOP=256,HISTORY=20,MIN_GAP=.07;

function fft(re:Float64Array,im:Float64Array){
 const n=re.length;
 for(let i=1,j=0;i<n;i++){
  let bit=n>>1;
  for(;j&bit;bit>>=1)j^=bit;
  j^=bit;
  if(i<j){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]]}
 }
 for(let size=2;size<=n;size<<=1){
  const step=-2*Math.PI/size,half=size/2;
  for(let i=0;i<n;i+=size)for(let k=0;k<half;k++){
   const c=Math.cos(step*k),s=Math.sin(step*k),a=i+k,b=a+half;
   const tr=re[b]*c-im[b]*s,ti=re[b]*s+im[b]*c;
   re[b]=re[a]-tr;im[b]=im[a]-ti;re[a]+=tr;im[a]+=ti;
  }
 }
}

/**
 * Finds strums in live microphone audio (spectral flux with a threshold that follows the room's noise).
 * Feed it audio in any chunk size; it reports each onset about 12 ms after it happens.
 */
export class OnsetDetector {
 private ring=new Float32Array(SIZE);private filled=0;private sinceHop=0;
 private window=Float64Array.from({length:SIZE},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/SIZE));
 private previous=new Float64Array(SIZE/2);private flux:number[]=[];private frameTimes:number[]=[];
 private last=-Infinity;
 constructor(private sampleRate:number){}
 reset(){this.ring.fill(0);this.filled=0;this.sinceHop=0;this.previous.fill(0);this.flux=[];this.frameTimes=[];this.last=-Infinity}
 /** time is the audio-clock time of samples[0]. */
 push(samples:Float32Array,time:number):Onset[]{
  const found:Onset[]=[];
  for(let i=0;i<samples.length;i++){
   this.ring[this.filled%SIZE]=samples[i];this.filled++;
   if(this.filled<SIZE||++this.sinceHop<HOP)continue;
   this.sinceHop=0;
   // The frame ends at samples[i]; report its middle.
   const onset=this.frame(time+(i+1-SIZE/2)/this.sampleRate);
   if(onset)found.push(onset);
  }
  return found;
 }
 private frame(time:number):Onset|undefined{
  const re=new Float64Array(SIZE),im=new Float64Array(SIZE),start=this.filled%SIZE;
  for(let i=0;i<SIZE;i++)re[i]=this.ring[(start+i)%SIZE]*this.window[i];
  fft(re,im);
  let flux=0;
  for(let k=2;k<SIZE/2;k++){
   const level=Math.log1p(100*Math.hypot(re[k],im[k]));
   flux+=Math.max(0,level-this.previous[k]);this.previous[k]=level;
  }
  this.flux.push(flux);this.frameTimes.push(time);
  if(this.flux.length>HISTORY+2){this.flux.shift();this.frameTimes.shift()}
  // Decide on the frame before this one, once we know it was a peak.
  const n=this.flux.length;
  if(n<3)return;
  const peak=this.flux[n-2],peakTime=this.frameTimes[n-2];
  if(!(peak>this.flux[n-3]&&peak>=this.flux[n-1]))return;
  const history=this.flux.slice(0,n-2).sort((a,b)=>a-b);
  const median=history[history.length>>1];
  const spread=history.map(v=>Math.abs(v-median)).sort((a,b)=>a-b)[history.length>>1];
  if(peak<=median+Math.max(6*spread,median*.35)+1||peakTime-this.last<MIN_GAP)return;
  this.last=peakTime;
  return {time:peakTime,strength:peak-median};
 }
}
