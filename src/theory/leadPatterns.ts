import {mod, neckNotes, pitchClass, SCALES, spell} from './music';
import {ascendingAndDown, beatStep, patternNotes, type Step, type Pattern, type PracticeNote, type Voice} from './practiceModel';
import {boxOneMoves, extension, licks, majorExtension, moveItems, positionItems, runItems, type LeadScale, type WrittenStep} from './leadData';

const standard=[40,45,50,55,59,64];
export const leadGroups=['Positions','Runs','Licks'] as const;
export type LeadGroup=typeof leadGroups[number];
export const leadItems={Positions:positionItems,Runs:runItems,Licks:licks};
export interface LeadOptions {key:string; scale:LeadScale; tuning:number[]; capo:number}
const isMajor=(options:LeadOptions)=>options.scale==='majorPentatonic';
const tonic=(options:LeadOptions)=>pitchClass(options.key);
const relativeMinor=(options:LeadOptions)=>mod(tonic(options)-(isMajor(options)?3:0));
const choices=(options:LeadOptions)=>neckNotes(options.tuning,options.capo,options.key,SCALES[options.scale]);
const interval=(note:PracticeNote,options:LeadOptions)=>mod(note.midi-tonic(options));
const isBlue=(note:PracticeNote,options:LeadOptions)=>interval(note,options)===6;
const finger=(fret:number,low:number)=>fret===0?0:Math.min(4,fret-low+1);
const range=(count:number)=>Array.from({length:count},(_,i)=>i);
const span=(frets:number[])=>Math.max(...frets)-Math.min(...frets);
const octaveFit=(frets:number[],max:number)=>{
 const low=Math.min(...frets),high=Math.max(...frets);
 if(low>=0&&high<=max)return 0;
 if(low<0&&high+12<=max)return 12;
 if(high>max&&low>=12)return -12;
 return undefined;
};

export function pentatonicBoxes(options:LeadOptions):PracticeNote[][] {
 const {key,tuning,capo}=options;
 const anchor=mod(relativeMinor(options)-tuning[0]);
 const pentatonic=SCALES[isMajor(options)?'majorPentatonic':'minorPentatonic'];
 // The scale's pitch classes repeat every 12 frets. Adjacent boxes share one note on each string.
 const octave=neckNotes(tuning,0,key,pentatonic,0,11);
 const starts=tuning.map((_,string)=>range(17).map(i=>anchor+i)
  .filter(fret=>octave.some(note=>note.string===string&&note.fret===mod(fret))));
 const all=choices(options);
 return range(5).map(box=>{
  const raw=starts.flatMap((frets,string)=>frets.slice(box,box+2).map(fret=>({string,fret})));
  const frets=raw.map(note=>note.fret);
  const shift=octaveFit(frets,22-capo);
  let picked=shift===undefined?[]:all.filter(note=>raw.some(p=>note.string===p.string&&note.fret===p.fret+shift));
  if(!picked.length||span(picked.map(note=>note.fret))>4){
   // With a different tuning or a high capo, choose an adjacent playable window.
   const windows=range(19-capo).map(low=>{
    const high=low+4;
    const inside=all.filter(n=>n.fret>=low&&n.fret<=high&&!isBlue(n,options));
    const notes=tuning.flatMap((_,string)=>inside.filter(n=>n.string===string).slice(0,2));
    const distance=Math.min(...[-12,0,12].map(o=>Math.abs(low-Math.min(...frets)-o)));
    return {notes,distance};
   });
   windows.sort((a,b)=>(b.notes.length-a.notes.length)*.6+a.distance-b.distance);
   picked=windows[0].notes;
  }
  const min=Math.min(...picked.map(n=>n.fret)),max=Math.max(...picked.map(n=>n.fret));
  if(options.scale==='blues'){
   picked=picked.filter(note=>!isBlue(note,options));
   picked.push(...all.filter(note=>isBlue(note,options)&&note.fret>=min&&note.fret<=max));
  }
  return picked.sort((a,b)=>a.string-b.string||a.fret-b.fret)
   .map(note=>({...note,box,finger:finger(note.fret,min),passing:isBlue(note,options)}));
 });
}

function writeSteps(data:WrittenStep[], options:LeadOptions, relativeMajor=false):Step[] {
 const {tuning,capo,key}=options;
 const max=22-capo, root=tonic(options), relativeShift=relativeMajor?-3:0;
 // All voices in the phrase share the same transposition and octave in tunings with standard intervals.
 const base=mod(root-tuning[0]), frets=data.flatMap(step=>step.voices.flatMap(v=>
  [v.offset,...(v.from===undefined?[]:[v.from])].map(offset=>base+offset+relativeShift)));
 let octave=octaveFit(frets,max);
 if(octave===0&&Math.max(...frets)+12<=max&&data.some(step=>step.voices.some(v=>
  (v.move==='vibrato'||v.bend)&&base+v.offset+relativeShift===0)))octave=12;
 const uniform=octave!==undefined&&tuning.every((midi,i)=>midi-tuning[0]===standard[i]-standard[0]);
 const all=choices(options);
 const low=Math.min(...frets)+(octave??0);
 const goal=Math.max(0,Math.min(low,max-4));
 function resolve(string:number,offset:number,passing=false):PracticeNote|undefined {
  const fret=base+offset+relativeShift+(octave??0);
  const targetPc=mod(standard[string]+5+offset+root-9+relativeShift);
  const match=(s:number,f:number):PracticeNote|undefined=>{
   const midi=tuning[s]+f;
   if(f<0||f>max||mod(midi)!==targetPc)return;
   const note=all.find(n=>n.string===s&&n.fret===f);
   if(note)return {...note,finger:finger(f,Math.max(0,low)),passing:passing||isBlue(note,options)};
   if(passing&&targetPc===mod(root+6))return {string:s,fret:f,midi,name:spell(key,6,5),degreeLabel:'♭5',root:false,passing:true,finger:finger(f,Math.max(0,low))};
  };
  if(uniform)return match(string,fret);
  const sameHand=range(5).flatMap(i=>range(6).flatMap(s=>match(s,goal+i)??[]));
  const available=sameHand.length?sameHand:range(max+1).flatMap(f=>range(6).flatMap(s=>match(s,f)??[]));
  return available.sort((a,b)=>Math.abs(a.fret-fret)-Math.abs(b.fret-fret)+2*(Math.abs(a.string-string)-Math.abs(b.string-string)))[0];
 }
 const steps:Step[]=[];
 for(const step of data){
  const voices:Voice[]=[];
  for(const written of step.voices){
   const {string,offset,from,move,bend,vibrato,passing}=written;
   const note=resolve(string,offset,passing);
   if(!note||voices.some(voice=>voice.note.string===note.string))continue;
   const source=from===undefined?undefined:resolve(string,from);
   const previous=steps.at(-1)?.voices.find(voice=>voice.note.string===note.string)?.note;
   const connected=move==='slide'?source?.string===note.string:
    move==='hammer'?previous&&previous.fret<note.fret:move==='pull'?previous&&previous.fret>note.fret:true;
   voices.push({note,move:connected?move:undefined,from:connected?source:undefined,bend,vibrato,targetPassing:bend===1});
  }
  if(voices.length)steps.push({voices,beats:step.beats});
 }
 return steps;
}

function scaleHelp(options:LeadOptions) {
 if(options.scale==='blues')return "The blue note: pass through it, don't stop on it.";
 if(isMajor(options))return options.key+' major pentatonic uses the '+spell(options.key,9,6)+' minor pentatonic shapes, three frets lower on the same string.';
}

function connectBoxes(boxes:PracticeNote[][]):Step[] {
 const steps:Step[]=[];
 for(const [i,box] of boxes.entries()){
  const third=box.filter(n=>n.string===3&&!n.passing);
  const from=boxes[i-1]?.filter(n=>n.string===3&&!n.passing).at(-1);
  const to=from&&(third.find(n=>n.fret>from.fret)??third.find(n=>n.fret!==from.fret));
  if(from&&to){
   steps.push(beatStep(from),{beats:1,voices:[{note:to,from,move:'slide'}]});
  }
  steps.push(...box.map(n=>beatStep(n)));
 }
 return steps;
}

export function positionPattern(id:string,options:LeadOptions):Pattern {
 const item=positionItems.find(exercise=>exercise.id===id)!;
 const boxes=pentatonicBoxes(options);
 if(id==='connect')return {...item,steps:connectBoxes(boxes),notes:boxes.flat(),help:scaleHelp(options)};
 if(id==='extension'){
  const steps=writeSteps(isMajor(options)?majorExtension:extension,options);
  return {...item,steps,notes:patternNotes(steps),help:scaleHelp(options)};
 }
 const notes=boxes[Number(id.slice(-1))-1];
 const shift=span(notes.map(n=>n.fret))===4?' Shift your hand slightly for the farthest fret.':'';
 return {...item,notes,steps:ascendingAndDown(notes).map(n=>beatStep(n)),help:[scaleHelp(options),shift.trim()].filter(Boolean).join(' ')};
}

export function runPattern(id:string,box:number,options:LeadOptions):Pattern {
 const item=runItems.find(exercise=>exercise.id===id)!;
 const notes=pentatonicBoxes(options)[box];
 const reversed=[...notes].reverse();
 const groups=(size:number,stride:number,sequence:PracticeNote[])=>sequence.flatMap((_,i)=>
  i%stride===0&&i+size<=sequence.length?sequence.slice(i,i+size):[]);
 let order=ascendingAndDown(notes),subdivision=2;
 if(id==='threes'||id==='fours'||id==='sixes'){
  const size=id==='threes'?3:id==='fours'?4:6;
  subdivision=size;
  const stride=size===6?2:1;
  order=[...groups(size,stride,notes),...groups(size,stride,reversed)];
 }
 if(id==='skip'){
  order=range(4).flatMap(string=>{
   const remote=notes.filter(n=>n.string===string+2);
   return notes.filter(n=>n.string===string).flatMap((note,i)=>remote.length?[note,remote[Math.min(i,remote.length-1)]]:[]);
  });
 }
 if(id==='pedal'){
  const high=notes.filter(n=>n.string>=3).sort((a,b)=>b.midi-a.midi);
  const b=high.find(n=>n.string===4&&!n.passing);
  const fixed=b&&high.some(n=>n.midi<b.midi)?b:high.find(n=>!n.passing)??notes.at(-1)!;
  order=high.filter(n=>n.midi<fixed.midi).flatMap(note=>[fixed,note]);
 }
 return {...item,notes,steps:order.map(n=>beatStep(n,1/subdivision)),help:scaleHelp(options)};
}

export function lickPattern(id:string,options:LeadOptions):Pattern {
 const lick=licks.find(exercise=>exercise.id===id)!;
 const major=isMajor(options);
 const steps=writeSteps(major&&lick.major?lick.major:lick.minor,options,major&&!lick.major);
 return {...lick,steps,notes:patternNotes(steps),help:[lick.box,scaleHelp(options)].filter(Boolean).join(' · ')};
}

export function leadMove(id:string,box:number,options:LeadOptions):Pattern {
 const item=moveItems.find(exercise=>exercise.id===id)!;
 const major=isMajor(options);
 const help=id==='vibrato'?'Even and in time, not a shake.':id==='half'?'Brush past the top of the bend before coming back.':undefined;
 if(options.tuning.every((midi,i)=>midi-options.tuning[0]===standard[i]-standard[0])){
  const majorVibrato:WrittenStep[]=[{beats:3,voices:[{string:5,offset:0,move:'vibrato'}]}];
  const reference:LeadOptions={...options,key:'A',tuning:standard,capo:0};
  const written=box===0?(major&&id==='vibrato'?majorVibrato:boxOneMoves[id]):
   generatedMove(id,box,reference).map(({beats,voices})=>({beats,voices:voices.map(({note,from,move,bend,vibrato})=>
    ({string:note.string,offset:note.fret-5,from:from===undefined?undefined:from.fret-5,move,bend,vibrato}))}));
  if(written.length){
   const steps=writeSteps(written,options,box===0&&major&&id!=='vibrato');
   if(steps.length===written.length&&steps.every((step,i)=>step.voices.length===written[i].voices.length))
    return {...item,steps,notes:patternNotes(steps),help};
  }
 }
 const steps=generatedMove(id,box,options);
 return {...item,steps,notes:patternNotes(steps),help};
}

function generatedMove(id:string,box:number,options:LeadOptions):Step[] {
 const boxes=pentatonicBoxes(options);
 const notes=boxes[box].filter(note=>!note.passing);
 const allowed=new Set(SCALES[options.scale].intervals.map(n=>mod(n+tonic(options))));
 const byString=[3,4,5,2,1,0].map(s=>notes.filter(n=>n.string===s));
 const ordered=byString.flat();
 const bendable=ordered.filter(n=>n.fret>0&&allowed.has(mod(n.midi+2)));
 const neighbour=(note:PracticeNote,offset:number)=>notes.find(other=>
  Math.abs(other.string-note.string)===1&&other.midi===note.midi+offset);
 const bends=bendable.map(note=>({note,move:'bend' as const,bend:2 as const}));
 const step=(beats:number,...voices:Voice[]):Step=>({beats,voices});
 const selected=bends.find(voice=>mod(voice.note.midi+2)===tonic(options))??bends[0];
 let steps:Step[]=[];
 if(id==='full')steps=bends.slice(0,2).map(voice=>step(2,voice));
 if(id==='half'){
  const note=byString[1].findLast(n=>n.fret>0)??ordered.find(n=>n.fret>0);
  if(note)steps=[step(1,{note,move:'bend',bend:1,targetPassing:true}),beatStep(note,1)];
 }
 if(id==='bend-vibrato'&&selected)steps=[step(3,{...selected,vibrato:true})];
 if(id==='release'){
  const bend=bends.find(voice=>notes.some(n=>n.string===voice.note.string&&n.fret<voice.note.fret))??selected;
  if(bend){
   const lower=notes.find(n=>n.string===bend.note.string&&n.fret<bend.note.fret);
   steps=[step(1,{...bend,move:'release'}),...(lower?[step(1,{note:lower,move:'pull'})]:[])];
  }
 }
 if(id==='unison'){
  const bend=bends.find(voice=>neighbour(voice.note,2));
  if(bend)steps=[step(2,bend,{note:neighbour(bend.note,2)!})];
  else{
   // Sometimes the matching note sits just outside the box. Choose the nearest playable pair.
   const all=choices(options);
   const near=all.filter(n=>Math.abs(n.fret-notes[0].fret)<=5&&n.fret>0);
   const pair=near.flatMap(note=>all.filter(other=>Math.abs(other.string-note.string)===1&&
    other.midi===note.midi+2&&Math.abs(other.fret-note.fret)<=4).map(other=>[note,other]));
   if(pair.length)steps=[step(2,{note:pair[0][0],move:'bend',bend:2},{note:pair[0][1]})];
  }
 }
 if(id==='hammer'){
  const pair=byString.find(string=>string.length>=2);
  if(pair){
   const [lower,upper]=pair;
   steps=[beatStep(lower),...Array.from({length:6},(_,i)=>step(.5,{note:i%2?lower:upper,move:i%2?'pull':'hammer'}))];
  }
 }
 if(id==='slide'){
  const stringNotes=choices(options).filter(n=>n.string===3&&!isBlue(n,options));
  const from=byString[0].at(-1)??ordered[0];
  const to=stringNotes.find(n=>n.fret>from.fret)??stringNotes.findLast(n=>n.fret<from.fret);
  if(to&&to.string===from.string)steps=[beatStep(from),step(1.5,{note:to,from,move:'slide'})];
 }
 if(id==='double'){
  const pairs=[4,3,2,1,0].map(s=>[notes.filter(n=>n.string===s),notes.filter(n=>n.string===s+1)]);
  const pair=pairs.find(strings=>strings.every(string=>string.length>=2))??pairs.find(strings=>strings.every(string=>string.length));
  if(pair)steps=[-1,0].map(i=>step(1,...pair.map(string=>({note:string.at(i)!}))));
 }
 if(id==='vibrato'){
  const note=ordered.find(n=>n.root&&n.fret>0)??ordered.find(n=>n.fret>0);
  if(note)steps=[step(3,{note,move:'vibrato'})];
 }
 const min=Math.min(...patternNotes(steps).map(n=>n.fret));
 for(const note of patternNotes(steps))if(note.finger===undefined)note.finger=finger(note.fret,min);
 return steps;
}
