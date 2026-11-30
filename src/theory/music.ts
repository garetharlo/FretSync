export const mod=(n:number)=>((n%12)+12)%12;
const letters=['C','D','E','F','G','A','B'];const naturals=[0,2,4,5,7,9,11];
export const KEYS=['C','G','D','A','E','B','F♯','C♯','F','B♭','E♭','A♭','D♭','G♭','C♭'];
export const selectableRoots=(root:string)=>KEYS.includes(root)?KEYS:[...KEYS,root];
export function pitchClass(note:string){const index=letters.indexOf(note[0]);if(index<0)throw Error('Invalid note');return mod(naturals[index]+[...note.slice(1)].reduce((a,c)=>a+('♯#'.includes(c)?1:'♭b'.includes(c)?-1:0),0))}
export interface Formula {intervals:number[];degrees:number[]}
const f=(intervals:number[],degrees=intervals.map((_,i)=>i+1)):Formula=>({intervals,degrees});
export const SCALES:Record<string,Formula>={major:f([0,2,4,5,7,9,11]),naturalMinor:f([0,2,3,5,7,8,10]),harmonicMinor:f([0,2,3,5,7,8,11]),melodicMinor:f([0,2,3,5,7,9,11]),dorian:f([0,2,3,5,7,9,10]),phrygian:f([0,1,3,5,7,8,10]),lydian:f([0,2,4,6,7,9,11]),mixolydian:f([0,2,4,5,7,9,10]),locrian:f([0,1,3,5,6,8,10]),majorPentatonic:f([0,2,4,7,9],[1,2,3,5,6]),minorPentatonic:f([0,3,5,7,10],[1,3,4,5,7]),blues:f([0,3,5,6,7,10],[1,3,4,5,5,7]),wholeTone:f([0,2,4,6,8,10],[1,2,3,4,5,6]),chromatic:f([0,1,2,3,4,5,6,7,8,9,10,11],[1,2,2,3,3,4,5,5,6,6,7,7])};
export const CHORDS:Record<string,Formula>={major:f([0,4,7],[1,3,5]),minor:f([0,3,7],[1,3,5]),diminished:f([0,3,6],[1,3,5]),augmented:f([0,4,8],[1,3,5]),sus2:f([0,2,7],[1,2,5]),sus4:f([0,5,7],[1,4,5]),dominant7:f([0,4,7,10],[1,3,5,7]),major7:f([0,4,7,11],[1,3,5,7]),minor7:f([0,3,7,10],[1,3,5,7]),halfDiminished:f([0,3,6,10],[1,3,5,7]),diminished7:f([0,3,6,9],[1,3,5,7]),minorMajor7:f([0,3,7,11],[1,3,5,7]),add9:f([0,4,7,14],[1,3,5,9]),sixth:f([0,4,7,9],[1,3,5,6]),ninth:f([0,4,7,10,14],[1,3,5,7,9]),major9:f([0,4,7,11,14],[1,3,5,7,9]),minor9:f([0,3,7,10,14],[1,3,5,7,9]),eleventh:f([0,4,10,14,17],[1,3,7,9,11]),thirteenth:f([0,4,10,14,21],[1,3,7,9,13])};
export function spell(root:string,interval:number,degree:number){const index=(letters.indexOf(root[0])+degree-1)%7;let offset=mod(pitchClass(root)+interval-naturals[index]);if(offset>6)offset-=12;return letters[index]+(offset>=0?'♯'.repeat(offset):'♭'.repeat(-offset))}
const majorDegrees=[0,2,4,5,7,9,11];
export function notes(root:string,formula:Formula){
 return formula.intervals.map((interval,index)=>{
  const degree=formula.degrees[index];
  const difference=interval-(majorDegrees[(degree-1)%7]+12*Math.floor((degree-1)/7));
  const accidental=difference<0?'♭'.repeat(-difference):'♯'.repeat(difference);
  return {pc:mod(pitchClass(root)+interval),name:spell(root,interval,degree),degree,
   degreeLabel:accidental+degree,root:interval===0,interval};
 });
}
export interface NeckNote {string:number;fret:number;midi:number;name:string;degreeLabel:string;root:boolean}
export function neckNotes(tuning:number[],capo:number,root:string,formula:Formula,min=0,max=22-capo){const ns=notes(root,formula);return tuning.flatMap((open,string)=>Array.from({length:23-capo},(_,fret)=>({string,fret,midi:open+fret})).filter(n=>n.fret>=min&&n.fret<=max&&ns.some(p=>p.pc===mod(n.midi))).map(n=>({...n,...ns.find(p=>p.pc===mod(n.midi))!}))) }
export function threePerString(all:NeckNote[],start:number){let previous=start;return Array.from({length:6},(_,s)=>{const available=all.filter(n=>n.string===s);const runs=available.slice(0,-2).map((_,i)=>available.slice(i,i+3));runs.sort((a,b)=>Math.abs(a[0].fret-previous)-Math.abs(b[0].fret-previous));const selected=runs[0]||[];if(selected.length)previous=selected[0].fret;return selected}).flat()}
// C/A/G/E/D open chord root shapes, transposed to the selected tonic.
export function cagedZone(root:string,shape:number,transpose=0){const bases=[0,9,7,4,2];const shift=mod(pitchClass(root)-transpose-bases[shape]);return {min:shift,max:shift+(shape===2?5:4)}}
export function keyChords(root:string,minor=false){const ns=notes(root,SCALES[minor?'naturalMinor':'major']);return ns.map((n,i)=>{const pcs=[0,2,4].map(j=>ns[(i+j)%7].pc);const intervals=pcs.map(p=>mod(p-n.pc));const quality=intervals[1]===3?(intervals[2]===6?'diminished':'minor'):'major';return {root:n.name,quality,roman:(minor?['i','ii°','III','iv','v','VI','VII']:['I','ii','iii','IV','V','vi','vii°'])[i]}})}
export function reverseChords(pcs:number[]){const unique=[...new Set(pcs.map(mod))].sort((a,b)=>a-b);if(unique.length<2)return [];return KEYS.filter((k,i)=>KEYS.findIndex(x=>pitchClass(x)===pitchClass(k))===i).flatMap(root=>Object.entries(CHORDS).filter(([,f])=>{const target=notes(root,f).map(n=>n.pc).sort((a,b)=>a-b);return target.length===unique.length&&target.every((p,i)=>p===unique[i])}).map(([quality])=>({root,quality})))}
