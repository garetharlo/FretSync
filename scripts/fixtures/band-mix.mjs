import {pluck} from './pluck.mjs';
import {waveFile} from './wave-file.mjs';

export const introLength=6,duration=30,tempo=120;
export const leadNotes=[57,60,62,64,67,64,62,60,59,62,65,67,69,67,65,62,60,64,67,69,71,69,67,64]
 .map((midiPitch,index)=>({midiPitch,startTime:introLength+index}));
export const cleanNotes=[60,62,64,65,67,69,71,72].map((midiPitch,index)=>({midiPitch,startTime:index*.85}));
const hz=pitch=>440*2**((pitch-69)/12);
const sine=(pitch,time)=>Math.sin(2*Math.PI*hz(pitch)*time);
const limit=value=>Math.max(0,Math.min(1,value));
const chords=[[45,52,57,60],[43,50,55,59],[41,48,53,57],[40,47,55,59]];
const bass=[33,31,29,28];
const voice=[72,71,69,67,65];
export function makeBandMix(pluckGain=.92){
 let seed=1731,storm=0;
 return waveFile(duration,22050,time=>{
  seed=(Math.imul(1664525,seed)+1013904223)>>>0;
  const noise=seed/2147483648-1;
  storm=.97*storm+.03*noise;
  const song=time-introLength,section=Math.max(0,Math.floor(song/4))%4;
  const mixPad=(index,gain)=>chords[index].reduce((sum,p)=>sum+gain*(sine(p,time)+.19*sine(p+12,time)),0);
  if(song<0){
   const slow=limit(time/.9)*limit((introLength-time)/.24);
   return mixPad(0,.11*slow)+mixPad(2,.063*slow)+storm*.45*(.65+.35*Math.sin(2.3*time));
  }
  const barTime=song%4,beat=song%(60/tempo),slot=song%1;
  const pad=mixPad(section,.044*limit(barTime/.24)*limit((4-barTime)/.22));
  const bottom=(sine(bass[section],beat)+.37*sine(bass[section]+12,beat))*.18*limit(beat/.018)*Math.exp(-7*beat);
  const drums=noise*.22*Math.exp(-55*beat);
  const lyric=song>=9&&song<14?.17*sine(voice[Math.floor(song)-9],time+.0015*Math.sin(time*32))*limit(slot/.14)*limit((1-slot)/.18):0;
  return pluck(leadNotes[Math.floor(song)].midiPitch,slot)*pluckGain+pad+bottom+drums+lyric;
 });
}
