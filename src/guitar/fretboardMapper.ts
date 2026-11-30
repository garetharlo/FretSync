import type {Technique} from './technique';
export interface NoteEvent {
 startTime:number;duration:number;midiPitch:number;velocity:number;pitchBend:number[];
 attack?:{time:number;score:number};confirmed?:boolean;sourceStart?:number;
 /** Set when the tab has been moved onto the recording's clock: the note's time in the notes file, which corrections stay tied to. */
 fileStart?:number;
 /** A position given with the note by a prepared notes file (string 0 = low, as in Position). */
 fixed?:Position;
 /** Optional playing marks from a prepared notes file: techniques, and the size of a bend in semitones. */
 technique?:Technique[];bend?:number;
}
export interface Position { string:number; fret:number }
export interface MappedNote extends NoteEvent { position:Position|null; bendDuration?:number }
import {TUNING_PRESETS} from '../app/settings';
export const TUNINGS=TUNING_PRESETS;
export const ZONES:Record<string,[number,number]>={Auto:[0,22],Open:[0,4],'Frets 5–9':[5,9],'Frets 12–15':[12,15]};
export function candidates(pitch:number,tuning=TUNINGS.Standard,maxFret=22):Position[]{return tuning.flatMap((p,string)=>pitch-p>=0&&pitch-p<=maxFret?[{string,fret:pitch-p}]:[])}
export function clusters<T extends NoteEvent>(notes:T[]):T[][] {const groups:T[][]=[];for(const n of [...notes].sort((a,b)=>a.startTime-b.startTime)){const last=groups.at(-1);if(last&&Math.abs(last[0].startTime-n.startTime)<.05)last.push(n);else groups.push([n])}return groups}
const key=(n:NoteEvent)=>`${(n.sourceStart??n.startTime).toFixed(5)}:${n.midiPitch}`;
/** Transcribed tails may overlap by up to 30 ms at a legato transition. */
const allowedOverlap=.03;
/** A four-fret stretch is possible but awkward: an open string or a closer fret is preferred when one plays the same note. */
const STRETCH_COST=.3;
interface Held {position:Position;end:number}
interface State {positions:Position[];held:Held[];hand:number;cost:number;previous:number}

export function mapFretboard(notes:NoteEvent[],tuning=TUNINGS.Standard,zone='Auto',locks:Record<string,Position>={},maxFret=22,preferMiddle=false):MappedNote[]{
 return mapFretboardWithReport(notes,tuning,zone,locks,maxFret,preferMiddle).notes;
}

export function mapFretboardWithReport(notes:NoteEvent[],tuning=TUNINGS.Standard,zone='Auto',locks:Record<string,Position>={},maxFret=22,preferMiddle=false){
 const groups=clusters(notes.filter(n=>candidates(n.midiPitch,tuning,maxFret).length));
 const middle=preferMiddle&&zone==='Auto';
 let dropped=0;
 const bounds=ZONES[zone]||ZONES.Auto;
 const layers:State[][]=[];
 let previous:State[]=[{positions:[],held:[],hand:0,cost:0,previous:-1}];
 for(const [groupIndex,original] of groups.entries()){
  const onset=original[0].startTime;
  original.sort((a,b)=>Number(!!locks[key(b)])-Number(!!locks[key(a)])||b.velocity-a.velocity||a.startTime-b.startTime||a.midiPitch-b.midiPitch);
  const prior=previous.map(state=>state.held.filter(n=>n.end>onset+allowedOverlap));
  const place=(group:NoteEvent[])=>{
   const states=new Map<string,State>();
   const choices=group.map(note=>{
    const lock=locks[key(note)];
    return candidates(note.midiPitch,tuning,maxFret).filter(p=>!lock||p.string===lock.string&&p.fret===lock.fret);
   });
   const positions:Position[]=[];
   let playable=0;
   const enumerate=(index:number,lowest:number,highest:number,eligible:number[])=>{
    if(playable>=512)return;
    if(index<group.length){
     const current=group[index];
     for(const p of choices[index]){
      const low=p.fret===0?lowest:Math.min(lowest,p.fret);
      const high=Math.max(highest,p.fret);
      if(high-low>4)continue;
      const conflict=positions.some((q,i)=>{
       if(p.string!==q.string)return false;
       const other=group[i];
       const overlap=Math.min(current.startTime+current.duration,other.startTime+other.duration)-Math.max(current.startTime,other.startTime);
       return Math.abs(current.startTime-other.startTime)<.001||overlap>allowedOverlap;
      });
      if(conflict)continue;
      const next=eligible.filter(i=>prior[i].every(n=>n.position.string!==p.string||n.end<=current.startTime+allowedOverlap));
      if(!next.length)continue;
      positions.push(p);
      enumerate(index+1,low,high,next);
      positions.pop();
     }
     return;
    }
    const placed=positions.map((position,i)=>({position,end:group[i].startTime+group[i].duration}));
    const local=positions.reduce((cost,{fret})=>{
     const positionBias=middle?Math.max(5-fret,0,fret-9)*.6:0;
     return cost+Math.max(bounds[0]-fret,0,fret-bounds[1])*3+fret*.015+positionBias;
    },0);
    let viable=false;
    for(const i of eligible){
     const state=previous[i];
     const held=[...prior[i],...placed];
     const pressed=held.map(n=>n.position.fret).filter(f=>f>0);
     const minHand=Math.max(0,...pressed.map(f=>f-4));
     const maxHand=Math.min(21,...pressed);
     for(let hand=minHand;hand<=maxHand;hand++){
      viable=true;
      const crossing=Math.abs((positions[0]?.string??0)-(state.positions[0]?.string??0))*.04;
      const transition=layers.length?Math.abs(hand-state.hand)*12+crossing:0;
      // The index finger sits at the hand's fret (fret 1 in open position), so a fret four above it needs a full stretch.
      const stretch=positions.reduce((sum,{fret})=>sum+(fret>0&&fret-Math.max(hand,1)>=4?STRETCH_COST:0),0);
      const cost=state.cost+local+hand*.02+transition+stretch+(middle?Math.max(5-hand,0,hand-9)*.25:0);
      const signature=hand+'|'+held.map(n=>[n.position.string,n.position.fret,n.end].join(':')).sort().join('|');
      if((states.get(signature)?.cost??Infinity)<=cost)continue;
      states.set(signature,{positions:[...positions],held,hand,cost,previous:i});
     }
    }
    if(viable)playable++;
   };
   enumerate(0,Infinity,0,previous.map((_,i)=>i));
   return states;
  };
  let states=place(original);
  if(!states.size){
   const chosen:NoteEvent[]=[];
   for(const note of original){
    const trial=place([...chosen,note]);
    if(trial.size){chosen.push(note);states=trial}
   }
   dropped+=original.length-chosen.length;
   groups[groupIndex]=chosen;
   if(!chosen.length)states=place([]);
  }
  previous=[...states.values()].sort((a,b)=>a.cost-b.cost).slice(0,128);
  layers.push(previous);
 }
 let index=0;
 const out:MappedNote[][]=[];
 for(let g=groups.length-1;g>=0;g--){
  const state=layers[g][index];
  out[g]=groups[g].map((n,i)=>({...n,position:state.positions[i]}));
  index=state.previous;
 }
 return {notes:out.flat().sort((a,b)=>a.startTime-b.startTime),dropped};
}
export const noteName=(m:number)=>['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'][m%12]+(Math.floor(m/12)-1);
