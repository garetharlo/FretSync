import type {Onset} from './onsets';

/** Within this many seconds of the beat counts as on time. */
export const ON_TIME=.03;
/** Furthest an onset may be from its strum and still count for it. */
export const MAX_WINDOW=.12;
/** An onset this close to a click, and not much louder than the clicks were, is the click itself. */
const CLICK_ZONE=.035,CLICK_LOUDER=1.5;
/** An onset reaches the scorer up to this long after it happened (analysis frame, audio chunk, message). */
const DELIVERY=.06;

export interface Calibration {delay:number;clickStrength?:number;heardClicks:boolean}

const median=(values:number[])=>{const sorted=[...values].sort((a,b)=>a-b);return sorted[sorted.length>>1]};

/**
 * Measure the sound's trip from speaker to microphone using the count-in clicks (times in seconds from the start of the take).
 * When the clicks are not heard (headphones), fall back to the delay the browser reports.
 */
export function calibrate(clicks:readonly number[],onsets:readonly Onset[],fallbackDelay:number):Calibration{
 const heard=clicks.map(click=>onsets.find(onset=>onset.time>=click-.02&&onset.time<=click+.35)).flatMap((onset,i)=>
  onset?[{delay:onset.time-clicks[i],strength:onset.strength}]:[]);
 const delays=heard.map(h=>h.delay);
 if(heard.length>=Math.min(2,clicks.length)&&heard.length&&Math.max(...delays)-Math.min(...delays)<=.04)
  return {delay:median(delays),clickStrength:median(heard.map(h=>h.strength)),heardClicks:true};
 return {delay:fallbackDelay,heardClicks:false};
}

export type Verdict='on'|'early'|'late'|'missed';
export const verdict=(error:number|null):Verdict=>error===null?'missed':Math.abs(error)<=ON_TIME?'on':error<0?'early':'late';

export interface StrumResult {index:number;time:number;error:number|null;verdict:Verdict}

/**
 * Pairs heard onsets with the strums that should have been played. Strums can be added pass by pass while a loop plays.
 * All times are seconds from the start of the take; onsets are added as heard, before the delay is known.
 */
export class StrumScorer {
 private strums:{index:number;time:number}[]=[];private onsets:Onset[]=[];private clicks:number[]=[];
 private used=new Set<Onset>();private settled=0;
 calibration?:Calibration;
 addStrums(strums:readonly {index:number;time:number}[]){this.strums.push(...strums)}
 addClicks(times:readonly number[]){this.clicks.push(...times)}
 hear(onset:Onset){this.onsets.push(onset)}
 /** Onsets heard so far (for calibration). */
 get heard():readonly Onset[]{return this.onsets}
 private isClick(onset:Onset,time:number){
  const strength=this.calibration?.clickStrength;
  return strength!==undefined&&onset.strength<strength*CLICK_LOUDER&&this.clicks.some(click=>Math.abs(click-time)<=CLICK_ZONE);
 }
 private window(i:number){
  const here=this.strums[i].time,before=this.strums[i-1]?.time,after=this.strums[i+1]?.time;
  const gap=Math.min(before===undefined?Infinity:here-before,after===undefined?Infinity:after-here);
  return Math.min(MAX_WINDOW,gap*.45);
 }
 /** Score every strum whose listening window has closed by `now`. Returns only the newly scored strums. */
 settle(now:number):StrumResult[]{
  const delay=this.calibration?.delay;
  if(delay===undefined)return [];
  const results:StrumResult[]=[];
  while(this.settled<this.strums.length){
   const i=this.settled,strum=this.strums[i],window=this.window(i);
   if(now-delay<strum.time+window+DELIVERY)break;
   let best:Onset|undefined,error=Infinity;
   for(const onset of this.onsets){
    if(this.used.has(onset))continue;
    const time=onset.time-delay,offset=time-strum.time;
    if(Math.abs(offset)>window||Math.abs(offset)>=Math.abs(error)||this.isClick(onset,time))continue;
    best=onset;error=offset;
   }
   if(best)this.used.add(best);
   const result=best?error:null;
   results.push({index:strum.index,time:strum.time,error:result,verdict:verdict(result)});
   this.settled++;
  }
  // Forget what can no longer matter, so a long loop does not keep growing (keep one scored strum for the window maths).
  const oldest=this.strums[this.settled]?.time??Infinity;
  this.onsets=this.onsets.filter(onset=>onset.time-delay>=oldest-MAX_WINDOW-.05);
  this.used=new Set(this.onsets.filter(onset=>this.used.has(onset)));
  if(this.settled>1){this.strums.splice(0,this.settled-1);this.settled=1}
  this.clicks=this.clicks.filter(click=>click>=Math.min(oldest,this.strums.at(-1)?.time??Infinity)-1);
  return results;
 }
}

export interface TimingSummary {played:number;onTime:number;early:number;late:number;missed:number;average?:number}
export function summarise(results:readonly StrumResult[]):TimingSummary{
 const errors=results.flatMap(r=>r.error===null?[]:[r.error]);
 return {
  played:results.length,onTime:results.filter(r=>r.verdict==='on').length,early:results.filter(r=>r.verdict==='early').length,
  late:results.filter(r=>r.verdict==='late').length,missed:results.filter(r=>r.verdict==='missed').length,
  average:errors.length?errors.reduce((a,b)=>a+b,0)/errors.length:undefined
 };
}
/** "+78" for 78 ms late, "−42" for 42 ms early. */
export const formatError=(error:number)=>{const ms=Math.round(error*1000);return ms>0?'+'+ms:ms<0?'−'+-ms:'0'};
