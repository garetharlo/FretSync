import {CHORDS,mod,notes,pitchClass,type Formula} from './music';
export function isChordRoot(openMidi:number,fret:number,root:string){return fret>=0&&mod(openMidi+fret)===pitchClass(root)}
export interface Barre {fret:number;from:number;to:number;finger:number}
export interface Fingering {frets:number[];fingers:number[];barres:Barre[]}
export type VoicingGroup='open'|'barre'|'neck'|'bass'|'small';
export interface Voicing extends Fingering {rank:number[];rootPosition:boolean;bassMidi:number;group:VoicingGroup;advanced:boolean;omittedFifth:boolean}
// Teaching defaults for standard string intervals. The generator must still
// validate each shape's pitches, capo limit, span, and finger count.
const beginnerShapes:Record<number,Record<string,string>>={
 0:{major:'x32010',dominant7:'x32310',major7:'x32000',add9:'x32033'},
 2:{major:'xx0232',minor:'xx0231',dominant7:'xx0212',major7:'xx0222',minor7:'xx0211',sus4:'xx0233',sus2:'xx0230'},
 4:{major:'022100',minor:'022000',dominant7:'020100',minor7:'020000',sus4:'022200'},
 5:{major:'133211',major7:'xx3210'},
 7:{major:'320003',dominant7:'320001'},
 9:{major:'x02220',minor:'x02210',dominant7:'x02020',minor7:'x02010',sus4:'x02230',sus2:'x02200'},
 11:{dominant7:'x21202'}
};
const movableShapes:Record<string,[number[],number[]]>={
 major:[[0,2,2,1,0,0],[-1,0,2,2,2,0]],
 minor:[[0,2,2,0,0,0],[-1,0,2,2,1,0]],
 dominant7:[[0,2,0,1,0,0],[-1,0,2,0,2,0]]
};
function beginnerShape(root:number,quality:string){
 const open=beginnerShapes[root]?.[quality];
 if(open)return open;
 const shapes=movableShapes[quality];
 if(!shapes)return;
 const e=mod(root-4),a=mod(root-9);
 const capo=e<=a?e:a;
 return shapes[e<=a?0:1].map(f=>f<0?'x':String(f+capo)).join('');
}
/** Open strings are excluded: four adjacent frets have highest - lowest <= 3. */
export function fingerVoicing(frets:number[]):Fingering|null {
 const pressed=frets.filter(f=>f>0);
 if(!pressed.length)return frets.some(f=>f===0)?{frets:[...frets],fingers:frets.map(()=>0),barres:[]}:null;
 if(Math.max(...pressed)-Math.min(...pressed)>3)return null;
 const fingers=frets.map(()=>0),barres:Barre[]=[];let finger=0;
 for(const fret of [...new Set(pressed)].sort((a,b)=>a-b)){
  for(let start=0;start<6;start++)if(frets[start]===fret&&!fingers[start]){
   let end=start;for(let i=start+1;i<6&&frets[i]>=fret;i++)if(frets[i]===fret)end=i;
   finger++;if(finger>4)return null;
   for(let i=start;i<=end;i++)if(frets[i]===fret)fingers[i]=finger;
   if(end>start)barres.push({fret,from:start,to:end,finger});
  }
 }
 return {frets:[...frets],fingers,barres};
}
/** In a seventh chord the perfect fifth may be omitted; altered fifths remain essential. */
export function chordTones(root:string,formula:Formula){
 const tones=notes(root,formula),hasSeventh=formula.degrees.includes(7);
 return {allowed:tones.map(n=>n.pc),required:tones.filter(n=>!(hasSeventh&&n.degree===5&&mod(n.interval)===7)).map(n=>n.pc)};
}
export function compareVoicings(a:Voicing,b:Voicing){for(let i=0;i<a.rank.length;i++){const delta=a.rank[i]-b.rank[i];if(delta)return delta}return a.frets.join(',').localeCompare(b.frets.join(','))}
export function voicings(tuning:number[],capo:number,root:string,formula:Formula,limit=16):Voicing[]{
 const {allowed,required}=chordTones(root,formula),tones=notes(root,formula),rootPc=tones[0].pc,result=new Map<string,Voicing>(),max=22-capo;
 const standard=[40,45,50,55,59,64],transpose=tuning[0]-standard[0];
 const quality=Object.keys(CHORDS).find(key=>CHORDS[key]===formula);
 const preferred=quality&&tuning.every((note,i)=>note===standard[i]+transpose)?
  beginnerShape(mod(rootPc-transpose),quality):undefined;
 for(let low=1;low<=max;low++){
  const candidates=tuning.map(open=>[-1,...Array.from({length:max+1},(_,f)=>f).filter(f=>(f===0||(f>=low&&f<=low+3))&&allowed.includes(mod(open+f)))]);
  const visit=(frets:number[])=>{if(frets.length<6){for(const f of candidates[frets.length])visit([...frets,f]);return}
   const midi=frets.flatMap((f,s)=>f<0?[]:[tuning[s]+f]),pcs=midi.map(mod);if(midi.length<3||required.some(p=>!pcs.includes(p)))return;
   const fingering=fingerVoicing(frets);if(!fingering)return;
   const pressed=frets.filter(f=>f>0),highest=pressed.length?Math.max(...pressed):0,lowest=pressed.length?Math.min(...pressed):0,span=highest-lowest,bassMidi=Math.min(...midi),rootPosition=mod(bassMidi)===rootPc;
   const first=frets.findIndex(f=>f>=0),last=frets.findLastIndex(f=>f>=0),holes=frets.slice(first,last+1).filter(f=>f<0).length,trailingMutes=5-last;
   const advanced=highest>5&&frets.includes(0),fingerCount=Math.max(...fingering.fingers);
   const ease=fingerCount+fingering.barres.length*1.5+holes*4+trailingMutes*2;
   const shape=frets.map(f=>f<0?'x':String(f)).join('');
   const beginner=preferred===shape;
   const small=midi.length<4;
   const rank=[small?1:0,rootPosition?0:1,advanced?1:0,beginner?0:1,lowest<=4?0:1,ease,span,-midi.length,highest];
   const group:VoicingGroup=small?'small':!rootPosition?'bass':advanced?'neck':frets.includes(0)?'open':fingering.barres.length?'barre':'neck';
   result.set(frets.join(','),{...fingering,rank,rootPosition,bassMidi,group,advanced,omittedFifth:allowed.some(p=>!pcs.includes(p))});
  };visit([]);
 }
 const generated=[...result.values()];
 const hasSimpleRoot=generated.some(v=>v.rootPosition&&!v.advanced);
 const sorted=generated.filter(v=>hasSimpleRoot||!v.advanced).sort(compareVoicings);
 const mostAccessible=sorted.filter(v=>v.frets.every(f=>f<=12));
 if(!Number.isFinite(limit))return sorted;
 if(mostAccessible.length<=limit)return mostAccessible;
 if(limit<=0)return [];
 // Keep the best choice, then reserve a few genuinely different practice regions/bass choices.
 const selected=mostAccessible.slice(0,Math.max(1,limit-6));
 for(const [lo,hi] of [[5,9],[10,12]]){const v=mostAccessible.find(v=>v.rootPosition&&!v.advanced&&Math.max(...v.frets)>=lo&&Math.max(...v.frets)<=hi);if(v&&!selected.includes(v)&&selected.length<limit)selected.push(v)}
 for(const group of ['bass','small'] as const){
  const v=mostAccessible.find(shape=>shape.group===group);
  if(v&&!selected.includes(v)&&selected.length<limit)selected.push(v);
 }
 for(const v of mostAccessible)if(!selected.includes(v)&&selected.length<limit)selected.push(v);
 return selected.sort(compareVoicings);
}
