import {midiFrequency,soundingTuning,type AppSettings} from '../app/settings';
import {centsBetween} from './pitch';

export function tunerTarget(hz:number,settings:AppSettings,mode:string){
 const tuning=soundingTuning(settings);
 const midi=69+12*Math.log2(hz/settings.referenceA);
 const string=mode==='chromatic'?null:mode==='auto'?
  tuning.reduce((best,n,index)=>Math.abs(n-midi)<Math.abs(tuning[best]-midi)-1e-9?index:best,0):
  Number(mode);
 const target=string===null?Math.round(midi):tuning[string];
 const cents=centsBetween(hz,midiFrequency(target,settings.referenceA));
 return {string,target,cents,matched:Math.abs(cents)<=5};
}
