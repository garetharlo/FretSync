import {calibrate,type Calibration} from './timing';
import type {Onset} from './onsets';

/** Strums closer together than this are one strum (a slow strum or a ringing chord can sound like two). */
export const CHANGE_GAP=.3;
/** How far ahead of the first beat the first strum may come and still count. */
export const EARLY=.15;

/**
 * Counts chord changes in a one-minute change test: one strum each time the new chord is down.
 * Times are seconds from the start of the take: the count-in clicks come first, the minute runs from `start` to `end`.
 */
export class ChangeCounter {
 private onsets:Onset[]=[];
 calibration?:Calibration;
 constructor(private countIn:readonly number[],private start:number,private end:number,private fallbackDelay:number){}
 hear(onset:Onset){this.onsets.push(onset)}
 /** Strums heard so far that fall inside the minute, `now` seconds into the take. */
 count(now:number){
  // The count-in clicks tell how long a sound takes to come back through the microphone.
  if(!this.calibration&&now>this.start+.36)this.calibration=calibrate(this.countIn,this.onsets,this.fallbackDelay);
  const delay=this.calibration?.delay??this.fallbackDelay;
  // A first strum often lands a little ahead of the beat; the last click is a whole beat earlier, so this stays clear of it.
  const from=this.start+delay-EARLY,to=Math.min(now,this.end+delay);
  let count=0,last=-Infinity;
  for(const {time} of this.onsets){
   if(time<from||time>to)continue;
   if(time-last>=CHANGE_GAP){count++;last=time}
  }
  return count;
 }
}
