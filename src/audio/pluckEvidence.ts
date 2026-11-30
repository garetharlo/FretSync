import type {NoteEvent} from '../guitar/fretboardMapper';

export interface AttackEvidence {time:number;score:number}

// Measure pitched energy instead of a broadband transient. Drum hits can
// raise the overall level without producing a sustained guitar-like pitch.
export function pluckEvidence(samples:Float32Array,rate:number,note:NoteEvent):AttackEvidence{
 const frequency=440*2**((note.midiPitch-69)/12);
 const length=Math.max(32,Math.round(.036*rate));
 const amplitude=(time:number)=>{
  const end=Math.round(rate*time),start=Math.max(0,end-length);
  let sum=0;
  for(let harmonic=1;harmonic<=3;harmonic++){
   if(frequency*harmonic>=rate*.5)break;
   const omega=2*Math.PI*frequency*harmonic/rate;
   const coefficient=2*Math.cos(omega);
   let previous=0,older=0;
   for(let i=start;i<Math.min(end,samples.length);i++){
    const value=samples[i]+coefficient*previous-older;
    older=previous;previous=value;
   }
   sum+=Math.sqrt(Math.max(0,previous**2+older**2-coefficient*previous*older))*(harmonic===1?1:.7)*2/length;
  }
  return sum;
 };
 const start=note.startTime;
 const before=Math.max(amplitude(start-.10),amplitude(start-.055));
 const candidates=Array.from({length:17},(_,i)=>{
  const time=Math.max(0,start-.036+i*.009);
  return {time,amplitude:amplitude(time)};
 });
 const peak=Math.max(...candidates.map(n=>n.amplitude));
 const late=amplitude(start+.26);
 const rise=peak-before;
 const time=candidates.find(p=>p.amplitude>=before+.35*rise)?.time??start;
 const score=peak>.045&&rise>.03&&rise>before*.42&&late<peak*.83
  ?Math.min(1,rise/(peak+.035)) : 0;
 return {time,score};
}
