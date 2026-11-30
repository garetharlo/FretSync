import {CHORDS, mod, pitchClass, spell} from '../theory/music';
import {voicings} from '../theory/voicings';

/** Chord qualities a jam track can use. */
export type Quality='major'|'minor'|'dominant7'|'minor7'|'major7';
export interface JamChord {root:string;quality:Quality;name:string}
const suffix:Record<Quality,string>={major:'',minor:'m',dominant7:'7',minor7:'m7',major7:'maj7'};
export const chordName=(root:string,quality:Quality)=>root+suffix[quality];

export interface Progression {id:string;name:string;bars:string;minor?:boolean;scale:string}
/** Numerals count from the key note: capitals are major chords, small letters minor, ♭ lowers by a half step. */
export const progressions:Progression[]=[
 {id:'blues',name:'12-bar blues',bars:'I7 IV7 I7 I7 IV7 IV7 I7 I7 V7 IV7 I7 V7',scale:'blues'},
 {id:'pop',name:'Pop: I–V–vi–IV',bars:'I V vi IV',scale:'majorPentatonic'},
 {id:'rock',name:'Rock: I–IV–V–IV',bars:'I IV V IV',scale:'majorPentatonic'},
 {id:'doowop',name:'Fifties: I–vi–IV–V',bars:'I vi IV V',scale:'majorPentatonic'},
 {id:'sad',name:'Sad pop: vi–IV–I–V',bars:'vi IV I V',scale:'majorPentatonic'},
 {id:'jazz',name:'Jazz: ii–V–I',bars:'ii7 V7 Imaj7 Imaj7',scale:'major'},
 {id:'minor-rock',name:'Minor rock: i–♭VII–♭VI–♭VII',bars:'i bVII bVI bVII',minor:true,scale:'minorPentatonic'},
 {id:'minor-blues',name:'Minor blues',bars:'i7 i7 i7 i7 iv7 iv7 i7 i7 bVI7 V7 i7 V7',minor:true,scale:'minorPentatonic'},
 {id:'flamenco',name:'Spanish: i–♭VII–♭VI–V',bars:'i bVII bVI V',minor:true,scale:'harmonicMinor'}
];

const numerals=['I','II','III','IV','V','VI','VII'],steps=[0,2,4,5,7,9,11];
/** One numeral such as "bVII", "ii7" or "Imaj7" in a key. */
export function numeralChord(key:string,token:string):JamChord{
 const match=/^(b|#)?(iii|ii|iv|vii|vi|v|i|III|II|IV|VII|VI|V|I)(maj7|7)?$/.exec(token);
 if(!match)throw new Error('Unknown chord numeral '+token);
 const [,shift,numeral,extra]=match,degree=numerals.indexOf(numeral.toUpperCase());
 const minor=numeral===numeral.toLowerCase();
 const interval=mod(steps[degree]+(shift==='b'?-1:shift==='#'?1:0));
 const root=spell(key,interval,degree+1);
 const quality:Quality=extra==='maj7'?'major7':extra==='7'?minor?'minor7':'dominant7':minor?'minor':'major';
 return {root,quality,name:chordName(root,quality)};
}
const enharmonic:Record<string,string>={'A♭':'G♯','D♭':'C♯','G♭':'F♯','C♭':'B','E♭':'D♯','B♭':'A♯','F♭':'E'};
const awkward=(chords:JamChord[])=>chords.some(c=>/♭♭|♯♯|^[FC]♭|^[EB]♯/.test(c.root));
/** The key as the chords are best spelled: A♭ minor reads more easily as G♯ minor (no F♭ or double flats). */
export function spelledKey(key:string,progression:Progression){
 const chords=progression.bars.split(' ').map(token=>numeralChord(key,token));
 return awkward(chords)&&enharmonic[key]&&!awkward(progression.bars.split(' ').map(token=>numeralChord(enharmonic[key],token)))?enharmonic[key]:key;
}
export const progressionChords=(key:string,progression:Progression)=>{
 const spelled=spelledKey(key,progression);
 return progression.bars.split(' ').map(token=>numeralChord(spelled,token));
};

/** His own chords, one per bar, typed like "A D E7 F#m". Returns undefined with the word it could not read. */
export function parseChords(text:string):{chords:JamChord[]}|{error:string}{
 const words=text.trim().split(/[\s,|]+/).filter(Boolean);
 if(!words.length)return {error:'Type one chord per bar, for example: A D E A'};
 if(words.length>32)return {error:'Use at most 32 bars.'};
 const chords:JamChord[]=[];
 for(const word of words){
  const match=/^([A-Ga-g])([#♯b♭]?)(maj7|M7|m7|min7|min|m|7)?$/.exec(word);
  if(!match)return {error:'“'+word+'” is not a chord FretSync knows. Use names like A, Am, A7, Am7 or Amaj7.'};
  const root=match[1].toUpperCase()+(match[2]==='#'||match[2]==='♯'?'♯':match[2]?'♭':'');
  const quality:Quality=({'maj7':'major7','M7':'major7','m7':'minor7','min7':'minor7','min':'minor','m':'minor','7':'dominant7'} as Record<string,Quality>)[match[3]??'']??'major';
  chords.push({root,quality,name:chordName(root,quality)});
 }
 return {chords};
}

export type DrumSound='kick'|'snare'|'rim'|'hat'|'open'|'ride'|'chick'|'shaker'|'crash'|'stick';
export type ChordInstrument='keys'|'organ'|'guitar';
interface Hit {step:number;len:number;gain?:number;stroke?:'down'|'up';short?:boolean}
type BassNote=[step:number,note:string,len:number];
export interface Style {
 id:string;name:string;blurb:string;tempo:number;
 /** Steps per beat: 4 for straight sixteenths, 3 for a triplet (shuffle or swing) feel. */
 grid:3|4;
 /** Late sixteenths, as a share of a step (a light swing). */
 swing?:number;
 /** One bar of each drum: X loud, x normal, o soft, . rest. */
 drums:Partial<Record<DrumSound,string>>;
 /** Bass notes: R root, 3 third, 5 fifth, 6 sixth, b7 flat seventh, 8 octave, A a half step below the next chord; walk = a walking line. */
 bass:BassNote[]|'walk';
 comp:{instrument:ChordInstrument;hits:Hit[];sevenths?:Sevenths;power?:boolean};
}
const hits=(list:[number,number,number?,('down'|'up')?,boolean?][])=>list.map(([step,len,gain,stroke,short])=>({step,len,gain,stroke,short}));
const strum=(pattern:string)=>[...pattern].flatMap((c,i):Hit[]=>c==='.'?[]:[{step:i*2,len:2,gain:c==='D'?1:c==='d'?.85:.6,stroke:c==='u'?'up':'down'}]);

export const styles:Style[]=[
 {id:'rock',name:'Rock',blurb:'Straight eighths, big snare on 2 and 4.',tempo:104,grid:4,
  drums:{kick:'X.......x.x.....',snare:'....X.......X...',hat:'x.x.x.x.x.x.x.x.',crash:'X...............'},
  bass:[[0,'R',2],[2,'R',2],[4,'R',2],[6,'R',2],[8,'R',2],[10,'R',2],[12,'5',2],[14,'8',2]],
  comp:{instrument:'guitar',hits:strum('Dd.uDdud')}},
 {id:'shuffle',name:'Blues shuffle',blurb:'Swung triplet groove with a walking boogie bass.',tempo:100,grid:3,
  drums:{kick:'x.....x.....',snare:'...X.....X..',ride:'x.xx.xx.xx.x',chick:'...x.....x..'},
  bass:[[0,'R',2],[2,'3',1],[3,'5',2],[5,'6',1],[6,'b7',2],[8,'6',1],[9,'5',2],[11,'3',1]],
  comp:{instrument:'keys',sevenths:'dominant',hits:hits([[2,1,.6],[5,1,.75],[8,1,.6],[11,1,.75]])}},
 {id:'slow-blues',name:'Slow blues',blurb:'Slow 12/8 feel with an organ pad.',tempo:60,grid:3,
  drums:{kick:'x.....x..o..',snare:'...X.....X..',hat:'xoo.oo.oo.oo'},
  bass:[[0,'R',3],[3,'3',3],[6,'5',3],[9,'6',3]],
  comp:{instrument:'organ',sevenths:'dominant',hits:hits([[0,12,.8]])}},
 {id:'funk',name:'Funk',blurb:'Busy sixteenths, short choppy guitar.',tempo:96,grid:4,
  drums:{kick:'X..x..x...x..x..',snare:'....X..o.o..X..o',hat:'XxxxXxxxXxxxXxxx'},
  bass:[[0,'R',2],[3,'8',1],[6,'R',1],[7,'b7',1],[10,'5',2],[13,'8',1],[14,'R',1]],
  comp:{instrument:'guitar',sevenths:'dominant',hits:hits([[2,1,.55,'up',true],[4,1,.9,'down',true],[6,1,.55,'up',true],[10,1,.55,'up',true],[12,1,.9,'down',true],[14,1,.55,'up',true]])}},
 {id:'ballad',name:'Pop ballad',blurb:'Slow and soft, piano holding the chords.',tempo:72,grid:4,
  drums:{kick:'x.....x.x.......',snare:'....x.......x...',hat:'o.o.o.o.o.o.o.o.'},
  bass:[[0,'R',6],[6,'R',2],[8,'5',8]],
  comp:{instrument:'keys',hits:hits([[0,8,.8],[8,4,.55],[12,4,.6]])}},
 {id:'reggae',name:'Reggae',blurb:'One drop: kick on beat 3, chops on the offbeats.',tempo:76,grid:4,swing:.15,
  drums:{kick:'........X.......',rim:'........x.......',hat:'x.o.x.o.x.o.x.o.'},
  bass:[[0,'R',3],[4,'5',2],[7,'8',1],[10,'R',2],[12,'5',2]],
  comp:{instrument:'guitar',hits:hits([[4,1,.8,'down',true],[12,1,.8,'down',true],[6,1,.4,'down',true],[14,1,.4,'down',true]])}},
 {id:'country',name:'Country',blurb:'Boom-chicka: bass on 1 and 3, guitar on 2 and 4.',tempo:112,grid:4,
  drums:{kick:'x.......x.......',snare:'....x.......x...',hat:'xoxoxoxoxoxoxoxo'},
  bass:[[0,'R',4],[4,'5',2],[8,'5',4],[12,'R',2],[14,'3',2]],
  comp:{instrument:'guitar',hits:hits([[4,2,.85,'down'],[6,2,.5,'up'],[12,2,.85,'down'],[14,2,.5,'up']])}},
 {id:'swing',name:'Jazz swing',blurb:'Walking bass, ride cymbal, light piano.',tempo:132,grid:3,
  drums:{ride:'x..x.xx..x.x',chick:'...x.....x..',kick:'o.....o.....'},
  bass:'walk',
  comp:{instrument:'keys',sevenths:'major',hits:hits([[0,2,.6],[5,3,.5]])}},
 {id:'bossa',name:'Bossa nova',blurb:'Gentle Brazilian groove with a clicking rim.',tempo:124,grid:4,
  drums:{kick:'x..xx..xx..xx..x',rim:'x..x..x...x..x..',shaker:'xoxoxoxoxoxoxoxo'},
  bass:[[0,'R',6],[6,'5',2],[8,'5',6],[14,'R',2]],
  comp:{instrument:'guitar',sevenths:'major',hits:hits([[0,2,.6],[3,2,.5],[6,2,.55],[10,2,.5],[12,2,.55]])}},
 {id:'folk',name:'Acoustic folk',blurb:'Strummed guitar and a shaker, no drum kit.',tempo:96,grid:4,
  drums:{shaker:'xoxoXoxoxoxoXoxo',kick:'o.......o.......'},
  bass:[[0,'R',8],[8,'5',8]],
  comp:{instrument:'guitar',hits:strum('D.du.udu')}}
];

export interface DrumEvent {sound:DrumSound;at:number;gain:number}
export interface BassEvent {midi:number;at:number;duration:number;gain:number}
export interface ChordEvent {instrument:ChordInstrument;midis:number[];at:number;duration:number;gain:number;stroke:'down'|'up';short:boolean}
export interface Arrangement {
 intro:number;bar:number;bars:number;length:number;beat:number;chords:JamChord[];
 drums:DrumEvent[];bass:BassEvent[];chordEvents:ChordEvent[];
}

/** Sevenths: 'dominant' adds a flat seventh to major chords (blues, funk), 'major' a major seventh (bossa, jazz). */
type Sevenths=false|'dominant'|'major';
const seventhQuality=(quality:Quality,sevenths:Sevenths):Quality=>!sevenths?quality:quality==='minor'?'minor7':
 quality==='major'?sevenths==='major'?'major7':'dominant7':quality;
const intervalsOf=(quality:Quality,sevenths:Sevenths)=>CHORDS[seventhQuality(quality,sevenths)].intervals;
const bassInterval:Record<string,(q:Quality)=>number>={R:()=>0,'3':q=>q.startsWith('minor')?3:4,'5':()=>7,'6':()=>9,b7:q=>q==='major7'?11:10,'8':()=>12};
/** A root in the bass range E1 (28) to D#2 (39). */
const bassRoot=(root:string)=>28+mod(pitchClass(root)-4);

/** Close voicing near the previous chord, so the keys move smoothly. */
function keysVoicing(chord:JamChord,sevenths:Sevenths,previous:number[]|undefined){
 const pcs=intervalsOf(chord.quality,sevenths).map(i=>mod(pitchClass(chord.root)+i));
 const options:number[][]=[];
 for(let low=52;low<=64;low++){
  if(!pcs.includes(mod(low)))continue;
  const voiced=[low];
  for(let n=low+1;voiced.length<pcs.length&&n<low+13;n++)if(pcs.includes(mod(n))&&!voiced.some(v=>mod(v)===mod(n)))voiced.push(n);
  if(voiced.length===pcs.length)options.push(voiced);
 }
 const centre=(v:number[])=>v.reduce((a,b)=>a+b,0)/v.length;
 const target=previous?centre(previous):60;
 return options.sort((a,b)=>Math.abs(centre(a)-target)-Math.abs(centre(b)-target))[0];
}

const standard=[40,45,50,55,59,64];
/** The chord as a guitarist would finger it (lowest position first), or a power chord. */
const shapeCache=new Map<string,number[]>();
function guitarVoicing(chord:JamChord,sevenths:Sevenths,power:boolean){
 const key=chord.name+sevenths+power;
 let shape=shapeCache.get(key);
 if(!shape)shapeCache.set(key,shape=findGuitarVoicing(chord,sevenths,power));
 return shape;
}
function findGuitarVoicing(chord:JamChord,sevenths:Sevenths,power:boolean){
 const root=40+mod(pitchClass(chord.root)-4);
 if(power)return [root,root+7,root+12];
 const quality=seventhQuality(chord.quality,sevenths);
 const shape=voicings(standard,0,chord.root,CHORDS[quality],1)[0];
 if(!shape)return intervalsOf(chord.quality,false).map(i=>root+12+i);
 return shape.frets.flatMap((fret,string)=>fret<0?[]:[standard[string]+fret]);
}

function rng(seed:number){let s=seed>>>0||1;return ()=>((s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296)}

/** Lay out a looping jam track: a one-bar count-in, then the progression once (the player loops it). */
export function arrange(style:Style,chords:JamChord[],tempo:number):Arrangement{
 if(!chords.length)throw new Error('A jam track needs at least one chord');
 const beat=60/tempo,bar=4*beat,step=beat/style.grid,intro=bar,bars=chords.length,length=bars*bar;
 const random=rng(chords.length*31+tempo);
 const human=(spread:number)=>(random()*2-1)*spread;
 const timeOf=(barIndex:number,index:number)=>{
  const swing=style.swing&&style.grid===4&&index%2===1?style.swing*step:0;
  return intro+barIndex*bar+index*step+swing;
 };
 const drums:DrumEvent[]=[],bass:BassEvent[]=[],chordEvents:ChordEvent[]=[];
 for(let n=0;n<4;n++)drums.push({sound:'stick',at:n*beat,gain:n===0?1:.8});
 let previous:number[]|undefined;
 chords.forEach((chord,b)=>{
  const next=chords[(b+1)%bars];
  for(const [sound,line] of Object.entries(style.drums) as [DrumSound,string][]){
   [...line].forEach((mark,index)=>{
    if(mark==='.')return;
    if(sound==='crash'&&b%4!==0)return;
    const level=mark==='X'?1:mark==='x'?.78:.42;
    drums.push({sound,at:timeOf(b,index)+random()*.004,gain:level*(1+human(.06))});
   });
  }
  const root=bassRoot(chord.root);
  if(style.bass==='walk'){
   // Root, a chord note, another chord note, then a half step into the next chord.
   const chordTones=intervalsOf(chord.quality,'dominant');
   const line=[root,root+chordTones[1],root+chordTones[2],bassRoot(next.root)+(random()<.5?-1:1)];
   line.forEach((midi,i)=>bass.push({midi,at:timeOf(b,i*style.grid)+random()*.005,duration:beat*.95,gain:i===0?.95:.8}));
  }else for(const [index,note,len] of style.bass){
   const midi=note==='A'?bassRoot(next.root)-1:root+bassInterval[note](chord.quality);
   bass.push({midi,at:timeOf(b,index)+random()*.004,duration:len*step*.92,gain:(index===0?.95:.8)*(1+human(.05))});
  }
  const {instrument,hits:list,sevenths=false,power=false}=style.comp;
  const voiced=instrument==='guitar'?guitarVoicing(chord,sevenths,power):previous=keysVoicing(chord,sevenths,previous);
  for(const hit of list)chordEvents.push({instrument,midis:voiced,at:timeOf(b,hit.step)+random()*.005,duration:hit.len*step*(hit.short?.5:.95),
   gain:(hit.gain??.8)*(1+human(.05)),stroke:hit.stroke??'down',short:!!hit.short});
 });
 return {intro,bar,bars,length,beat,chords,drums,bass,chordEvents};
}

/** The bar playing `elapsed` seconds after the start, or -1 during the count-in. */
export const barAt=(arrangement:Arrangement,elapsed:number)=>elapsed<arrangement.intro?-1:
 Math.floor(((elapsed-arrangement.intro)%arrangement.length)/arrangement.bar);
