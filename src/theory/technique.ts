import {CHORDS, mod, neckNotes, pitchClass} from './music';
import {midiLabel} from '../app/settings';
import {voicings, type Voicing} from './voicings';
import {ascendingAndDown, beatStep, patternNotes, type Exercise, type Step, type Pattern, type PracticeNote, type Stroke, type Pluck, type Voice} from './practiceModel';
import {leadMove, type LeadOptions} from './leadPatterns';
import {moveItems} from './leadData';

export const techniqueGroups=['Warm-up','Picking','Chord changes','Strumming','Fingerstyle','Muting','Lead moves','Timing'] as const;
export type TechniqueGroup=typeof techniqueGroups[number];
const item=(id:string,title:string,level:NonNullable<Exercise['level']>,description:string):Exercise=>({id,title,level,description});
export const techniqueItems:Record<TechniqueGroup,Exercise[]>={
 'Warm-up':[
  item('four-fingers','One finger per fret','Starter','Play four neighbouring frets with four fingers to get both hands moving together.'),
  item('order-1324','Finger order 1–3–2–4','Getting there','Swap your middle and ring fingers in the order so they learn to move independently.'),
  item('order-1243','Finger order 1–2–4–3','Getting there','Use your little finger before your ring finger to make the change feel familiar.'),
  item('order-4321','Finger order 4–3–2–1','Getting there','Start with your little finger and work back to your index finger on each string.'),
  item('fingers-down','Leave your fingers down','Getting there','Keep each finger pressed until you change strings to steady your fretting hand.'),
  item('wide','Stretch at fret 1','Stretch','Move the four-finger climb down to the wider frets and keep your hand relaxed.')
 ],
 'Picking':[
  item('one-string','Alternate on one string','Starter','Pick down and up four times per beat on the thick string, then try the thin string.'),
  item('across','Alternate across strings','Getting there','Keep switching down and up as you climb the four-fret shape across all six strings.'),
  item('outside','Outside crossing','Getting there','Pick the thinner string down and the thicker string up so the pick travels around the outside of the pair.'),
  item('inside','Inside crossing','Getting there','Pick the thicker string down and the thinner string up so the pick stays between the two strings.'),
  item('eighths','Eighths to sixteenths','Stretch','Play two notes per beat for a bar, then four per beat without speeding up the beat.')
 ],
 'Chord changes':[
  item('minute','One-minute changes','Starter','Switch between two chords for one minute and count the changes that ring clearly.'),
  item('on-beat','Change on the beat','Getting there','Strum each chord for four beats, then switch shapes on the next beat one.'),
  item('shared','Shared fingers','Getting there','Find a finger that can stay down or slide along a string to make the change easier.')
 ],
 'Strumming':[
  item('downs','Four downs','Starter','Play one downstroke on each beat to settle into the pulse.'),
  item('down-up','Down-up eighths','Starter','Play two strokes per beat and keep the upstrokes light.'),
  item('folk','Basic folk','Getting there','Leave the first upstroke and the last beat empty to practise keeping your hand moving.'),
  item('pop','Pop and rock','Getting there','Skip the downstroke on beat three but catch the upstroke just after it.'),
  item('accents','Accents on 2 and 4','Getting there','Play beats two and four a little louder to bring out the rhythm.'),
  item('offbeats','Offbeats only','Stretch','Play each upstroke between the beats while keeping your downstrokes in the air.')
 ],
 'Fingerstyle':[
  item('thumb','Thumb on the bass','Starter','Let your thumb (p) play the two bass notes of the chord in turn, one on each beat.'),
  item('pima','p–i–m–a','Starter','Thumb on the bass, then index, middle and ring finger up the three thin strings, one note after another.'),
  item('pami','p–a–m–i','Getting there','The same fingers coming back down: thumb, then ring, middle and index finger.'),
  item('pinch','Pinch','Getting there','Pluck the bass with your thumb and the thin string with your ring finger at the same time, then index, middle, index.'),
  item('rolling','p–i–m–a–m–i','Getting there','Roll up the strings and back down without a break: six even notes for every two beats.'),
  item('travis','Travis picking','Stretch','Keep your thumb going between two bass strings on every beat while your fingers add notes in between.')
 ],
 'Muting':[
  item('palm','Palm mute','Starter','Rest the side of your picking hand near the bridge for a short sound, then lift it and let the same notes ring.'),
  item('dead','Fretting-hand mute','Getting there','Ease the fretting pressure without lifting your fingers to make the third strum sound like a tap.'),
  item('quiet','Keep the other strings quiet','Stretch','Play a line on the second string while both hands stop the unused strings from ringing.')
 ],
 'Lead moves':moveItems,
 'Timing':[
  item('ladder','Subdivision ladder','Starter','Fit one, two, three and four notes into each beat, then come back down the ladder.'),
  item('four-beats','Change every four beats','Getting there','Change how many notes fit in a beat every four beats and keep playing through the change.'),
  item('hold','Hold the beat','Getting there','Keep playing at the same pace when the click drops out and hear where you land when it returns.'),
  item('backbeat','Clicks on 2 and 4 only','Stretch','Count all four beats while the click sounds only on beats two and four.')
 ]
};
export const beginnerChords=['A','Am','C','D','Dm','E','Em','G','F'] as const;
export type BeginnerChord=typeof beginnerChords[number];
export const suggestedPairs:[BeginnerChord,BeginnerChord][]=[
 ['A','D'],['D','E'],['A','E'],['Em','G'],['G','C'],['C','Am'],['Am','E'],['D','G'],['G','Em'],['F','C']
];

export interface TechniqueOptions extends LeadOptions {
 box:number; chord:BeginnerChord; otherChord:BeginnerChord; warmFret:number; timingString:number; silentBars:number;
}
export interface ChordShape {name:BeginnerChord; voicing?:Voicing; notes:PracticeNote[]}
export function techniqueChord(name:BeginnerChord,options:LeadOptions):ChordShape {
 const root=name[0],formula=CHORDS[name.length===2?'minor':'major'],{tuning,capo}=options;
 const voicing=voicings(tuning.map(n=>n-capo),capo,root,formula,1)[0];
 const notes=voicing?neckNotes(tuning.map(n=>n-capo),capo,root,formula)
  .filter(note=>voicing.frets[note.string]===note.fret)
  .map(note=>({...note,midi:note.midi+capo,name:midiLabel(note.midi+capo).slice(0,-1),finger:voicing.fingers[note.string]})):[];
 return {name,voicing,notes};
}
export function sharedFingers(first:ChordShape,second:ChordShape) {
 return first.notes.flatMap(from=>{
  const to=second.notes.find(n=>n.string===from.string&&n.finger===from.finger&&!!n.finger);
  return to?[{from,to}]:[];
 });
}

function noteAt(options:LeadOptions,string:number,fret:number,finger?:number):PracticeNote {
 const midi=options.tuning[string]+fret;
 return {string,fret,midi,name:midiLabel(midi).slice(0,-1),degreeLabel:'',root:false,finger};
}
function warmUp(options:TechniqueOptions,id:string):PracticeNote[] {
 const orders:Record<string,number[]>={'order-1324':[1,3,2,4],'order-1243':[1,2,4,3],'order-4321':[4,3,2,1]};
 const order=orders[id]??[1,2,3,4];
 const start=id==='wide'?1:Math.max(1,Math.min(19-options.capo,options.warmFret));
 const climb=options.tuning.flatMap((_,string)=>order.map(finger=>noteAt(options,string,start+finger-1,finger)));
 return ascendingAndDown(climb);
}
const repeat=<T>(count:number,make:(i:number)=>T):T[]=>Array.from({length:count},(_,i)=>make(i));
const played=(note:PracticeNote,beats:number,stroke?:Stroke):Step=>({...beatStep(note,beats),stroke});
const chordStep=(notes:PracticeNote[],beats:number,stroke:Stroke='down',accent=false):Step=>({
 beats,stroke,accent,strum:true,voices:notes.map(note=>({note}))
});
export const strumSlots:Record<string,string>={
 downs:'d.d.d.d.','down-up':'dudududu',folk:'d.dudu..',pop:'d.du.udu',
 accents:'d.DuduDu',offbeats:'.u.u.u.u'
};

/** The two bass notes of a chord for the thumb: its lowest note and a neighbouring bass string that also fits the chord. */
export function bassNotes(shape:ChordShape,options:LeadOptions):[PracticeNote,PracticeNote]|undefined{
 const low=[...shape.notes].sort((a,b)=>a.string-b.string)[0];
 if(!low||low.string>2)return undefined;
 const pcs=new Set(shape.notes.map(n=>n.midi%12));
 const onString=(string:number)=>shape.notes.find(n=>n.string===string)??
  // An open bass string whose note is in the chord (the open A under a D chord), when the shape leaves it free.
  (pcs.has(options.tuning[string]%12)&&string<low.string?noteAt(options,string,0,0):undefined);
 const order=low.string===0?[2,1]:low.string===1?[2,0]:[1,0];
 // Prefer a different note (E then B under Em), falling back to the same note an octave up.
 const candidates=order.flatMap(string=>{const other=string>low.string?shape.notes.find(n=>n.string===string):onString(string);return other?[other]:[]});
 const other=candidates.find(n=>n.midi%12!==low.midi%12)??candidates[0];
 return other?[low,other]:undefined;
}
/** Fingerstyle steps on a chord: thumb on the bass, i, m and a on strings 3, 2 and 1. */
function fingerstyle(id:string,shape:ChordShape,options:LeadOptions):Step[]{
 const bass=bassNotes(shape,options),treble=(string:number)=>shape.notes.find(n=>n.string===string);
 const pluck=(note:PracticeNote,finger:Pluck)=>({note,pluck:finger});
 const step=(voices:Voice[],beats:number,ring:number):Step=>({voices,beats,ring});
 const [g,b,e]=[3,4,5].map(treble);
 if(!bass)return [];
 const [low,other]=bass,P=pluck(low,'p'),P2=pluck(other,'p');
 if(id==='thumb')return repeat(8,i=>step([i%2?P2:P],1,1.5));
 if(!g||!b||!e)return [];
 const I=pluck(g,'i'),M=pluck(b,'m'),A=pluck(e,'a');
 if(id==='pima')return repeat(4,i=>[i%2?P2:P,I,M,A].map((v,j)=>step([v],.5,j?2-j*.5:2))).flat();
 if(id==='pami')return repeat(4,i=>[i%2?P2:P,A,M,I].map((v,j)=>step([v],.5,j?2-j*.5:2))).flat();
 if(id==='pinch')return repeat(4,i=>[[i%2?P2:P,A],[I],[M],[I]].map((v,j)=>step(v,.5,j?1:2))).flat();
 if(id==='rolling')return repeat(4,i=>[i%2?P2:P,I,M,A,M,I].map((v,j)=>step([v],1/3,j?1:2))).flat();
 // Travis: the thumb on every beat (low, other, low, other), fingers on the beat-one pinch and between the beats.
 return repeat(2,()=>[[P,M],[I],[P2],[M],[P],[I],[P2],[M]].map(v=>step(v,.5,1))).flat();
}

export function techniquePattern(group:TechniqueGroup,id:string,options:TechniqueOptions,chords?:[ChordShape,ChordShape]):Pattern {
 if(group==='Lead moves')return leadMove(id,options.box,options);
 const definition=techniqueItems[group].find(item=>item.id===id)!;
 let steps:Step[]=[],help:string|undefined,metronome:Pattern['metronome']='all';
 let slots=false;
 if(group==='Warm-up'){
  steps=warmUp(options,id).map(note=>beatStep(note,.5));
  if(id==='four-fingers')help='Start at fret 5: the frets are closer together there. Move to fret 1 when it feels easy.';
 }
 if(group==='Picking'){
  const pick=(notes:PracticeNote[],beats:number)=>notes.map((note,i)=>played(note,beats,i%2?'up':'down'));
  const low=noteAt(options,0,0,0);
  if(id==='one-string')steps=pick([low,noteAt(options,5,0,0)].flatMap(n=>repeat(8,()=>n)),.25);
  if(id==='across')steps=pick(warmUp(options,'four-fingers'),.5);
  if(id==='outside'||id==='inside'){
   const pair=[noteAt(options,2,5,1),noteAt(options,3,5,1)];
   if(id==='outside')pair.reverse();
   steps=pick(repeat(4,i=>pair.map(n=>noteAt(options,n.string,5+i%2,1+i%2))).flat(),.5);
  }
  if(id==='eighths')steps=[...pick(repeat(8,()=>low),.5),...pick(repeat(16,()=>low),.25)];
 }
 if(group==='Chord changes'){
  const [first,second]=chords!;
  if(id==='minute')return {...definition,steps:[],notes:[...first.notes,...second.notes],metronome};
  steps=[first,second].flatMap(shape=>repeat(4,i=>chordStep(shape.notes,1,'down',i===0)));
  if(id==='shared'){
   const shared=sharedFingers(first,second);
   help=shared.length?shared.map(({from,to})=>'Finger '+from.finger+' can '+(from.fret===to.fret?'stay put':'slide')+' on string '+(6-from.string)+'.').join(' '):
    'Lift and move your fingers together, then check each string rings.';
   const common=[...new Set(shared.map(({from})=>from.string))];
   steps=steps.map(step=>({...step,voices:step.voices.map(voice=>common.includes(voice.note.string)?
    {...voice,note:{...voice.note,box:0}}:voice)}));
  }
 }
 if(group==='Strumming'){
  const shape=chords![0];
  steps=[...strumSlots[id]].map(slot=>slot==='.'?{beats:.5,voices:[]}:chordStep(shape.notes,.5,slot==='u'?'up':'down',slot==='D'));
  help='Keep your hand moving down and up all the time; in an empty slot, miss the strings.';
  slots=true;
 }
 if(group==='Fingerstyle'){
  steps=fingerstyle(id,chords![0],options);
  const open=bassNotes(chords![0],options)?.[1];
  const unmarked=open&&!chords![0].notes.includes(open)?' Your thumb also plays the open '+open.name+' string here: it is part of the chord even though the chord box marks it x.':'';
  help=steps.length?'Picking hand: p = thumb, i = index, m = middle, a = ring finger. The thumb plays the bass strings; i, m and a each look after one thin string (G, B, high E). Let every note ring.'+unmarked:
   'In this tuning the '+chords![0].name+' shape leaves out a string this lesson needs. Choose another chord.';
 }
 if(group==='Muting'){
  if(id==='palm'){
   // This two-note shape uses a root and fifth on the two thickest strings.
   const root=mod(pitchClass(options.key)-options.tuning[0]);
   const fifth=mod(pitchClass(options.key)+7-options.tuning[1]);
   const max=22-options.capo;
   const low=root<=max?root:Math.max(0,root-12);
   const nearby=[fifth-12,fifth,fifth+12].filter(f=>f>=0&&f<=max).sort((a,b)=>Math.abs(a-low)-Math.abs(b-low))[0];
   const pair=[noteAt(options,0,low,1),...(nearby===undefined?[]:[noteAt(options,1,nearby,3)])];
   steps=[[noteAt(options,0,0,0)],pair].flatMap(notes=>repeat(8,i=>({
    beats:.5,voices:notes.map(note=>({note,move:i<4?'palm':undefined}))
   })));
  }
  if(id==='dead')steps=repeat(4,i=>{
   const step=chordStep(chords![0].notes,1);
   return i===2?{...step,voices:step.voices.map(voice=>({...voice,move:'dead'}))}:step;
  });
  if(id==='quiet'){
   steps=[5,7,8,7,5,8,7,5].map(fret=>beatStep(noteAt(options,4,fret,Math.min(4,fret-4))));
   help='Let your picking hand rest on the thicker strings. Let a fretting finger brush the thin string so it stays quiet.';
  }
 }
 if(group==='Timing'){
  const note=noteAt(options,options.timingString,0,0);
  if(id==='ladder'||id==='four-beats'){
   const levels=id==='ladder'?[1,2,3,4,3,2,1]:[1,2,3,4,3,2,1,4];
   steps=levels.flatMap(count=>repeat(count*4,()=>beatStep(note,1/count)));
  }
  if(id==='hold'){
   metronome='gap';
   steps=repeat((options.silentBars+4)*4,i=>({...beatStep(note,1),silentGuide:i>=8&&i<8+options.silentBars*4}));
  }
  if(id==='backbeat'){
   metronome='backbeat';
   steps=repeat(16,()=>beatStep(note,1));
  }
 }
 return {...definition,steps,notes:patternNotes(steps),metronome,silentBars:options.silentBars,help,slots};
}
