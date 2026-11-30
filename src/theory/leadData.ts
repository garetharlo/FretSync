import type {Articulation, Exercise} from './practiceModel';

export const leadScales = {minorPentatonic:'Minor pentatonic',blues:'Blues',majorPentatonic:'Major pentatonic'} as const;
export type LeadScale = keyof typeof leadScales;
export const positionItems: Exercise[] = [
 ...Array.from({length:5},(_,i)=>({id:'box'+(i+1),title:'Box '+(i+1),
  description:[
   'Learn the first shape so you have a place to start a solo.',
   'Start on the upper edge of Box 1 and find the next set of notes.',
   'Use the middle shape to move between the lower and higher boxes.',
   'Learn a higher spot for phrases that climb the neck.',
   'Follow this shape back to Box 1 an octave higher.'
  ][i]})),
 {id:'connect',title:'Connect the boxes',description:'Climb all five shapes, using a slide on the third string to change position.'},
 {id:'extension',title:'Extension box',description:'Shift above Box 1 for a small shape that gives you room for bends and longer phrases.'}
];
export const runItems: Exercise[] = [
 {id:'up-down',title:'Up and down',description:'Go from the thickest string to the thinnest and back to learn the shape in both directions.'},
 {id:'threes',title:'Groups of three',description:'Play three notes, start again one note farther along, and keep the rhythm even.'},
 {id:'fours',title:'Groups of four',description:'Play four notes and move the starting point one note at a time.'},
 {id:'sixes',title:'Groups of six',description:'Play six notes, step back four, and repeat with six even notes per beat.'},
 {id:'skip',title:'Skipping strings',description:'Leave one string between the two notes in each pair to practise wider jumps.'},
 {id:'pedal',title:'Pedal note',description:'Return to the same high note between the notes of a descending line.'}
];
export const moveItems: Exercise[] = [
 {id:'hammer',title:'Hammer-on and pull-off',level:'Starter',description:'Pick once, then tap a higher fret and pull back to a lower one to keep the notes flowing.'},
 {id:'slide',title:'Slide to change box',level:'Starter',description:'Keep the string pressed as you slide your finger into the next shape.'},
 {id:'double',title:'Double-stop',level:'Starter',description:'Sound two strings together, then move both fingers to the next pair.'},
 {id:'vibrato',title:'Vibrato',level:'Getting there',description:'Gently vary the pitch of a held note to give it movement.'},
 {id:'half',title:'Half bend',level:'Getting there',description:'Push the string up one fret’s worth for a brief blues curl.'},
 {id:'full',title:'Full bend',level:'Getting there',description:'Push the string up two frets’ worth and listen for the scale note you are aiming for.'},
 {id:'release',title:'Pre-bend and release',level:'Stretch',description:'Bend before you pick, then let the pitch fall and pull off to the lower note.'},
 {id:'unison',title:'Unison bend',level:'Stretch',description:'Bend one string until it matches the note ringing on the neighbouring string.'},
 {id:'bend-vibrato',title:'Bend and vibrato',level:'Stretch',description:'Reach the target of a full bend and gently pulse around it while the note rings.'}
];

// Frets are offsets from the A on the low E string. Pairs in a beat sound together.
export interface WrittenVoice {
 string: number;
 offset: number;
 move?: Articulation;
 from?: number;
 bend?: 1 | 2;
 vibrato?: boolean;
 passing?: boolean;
}
export interface WrittenStep { beats:number; voices:WrittenVoice[] }
const n=(string:number,fret:number,move?:Articulation,extra?:Partial<WrittenVoice>):WrittenVoice=>
 ({string,offset:fret-5,move,...extra});
const b=(string:number,fret:number,bend:1|2=2,vibrato=false)=>n(string,fret,'bend',{bend,vibrato});
const s=(string:number,from:number,to:number)=>n(string,to,'slide',{from:from-5});
const beat=(beats:number,...voices:WrittenVoice[]):WrittenStep=>({beats,voices});
const line=(...voices:WrittenVoice[])=>voices.map(voice=>beat(.5,voice));
export const extension=[beat(1,b(4,8)),...line(n(4,10),n(5,10),n(5,12)),beat(1,n(4,10))];
const majorExtension=[beat(1,b(4,5)),...line(n(4,7),n(5,5),n(5,7)),beat(1,n(5,5))];
export {majorExtension};

export interface Lick extends Exercise {
 box: string;
 move: string;
 minor: WrittenStep[];
 major?: WrittenStep[];
}
export const licks: Lick[] = [
 {id:'root-bend',title:'Bend and come home',box:'Box 1',move:'full',
  description:'Bend a note, then let the key’s home note finish the phrase.',
  minor:[beat(1,b(4,8)),beat(1,n(5,5))],major:[beat(1,b(3,4)),beat(1,n(5,5))]},
 {id:'triplet',title:'Repeating triplet',box:'Box 1',move:'hammer',
  description:'Pull off to the lower fret and pick the next string in three even notes.',
  minor:[n(5,8),n(5,5,'pull'),n(4,8)].map(v=>beat(1/3,v))},
 {id:'unison-root',title:'Two notes meet',box:'Box 1',move:'unison',
  description:'Bring two strings to the same pitch with a bend, then finish on the key’s home note.',
  minor:[beat(1,b(4,8),n(5,5)),beat(1,n(5,5))],
  major:[beat(1,b(3,4),n(4,2)),beat(1,n(5,5))]},
 {id:'double-slide',title:'Slide two strings down',box:'Boxes 1 and 2',move:'double',
  description:'Slide two notes down together and land on a lower pair.',
  minor:[beat(.5,n(4,10),n(5,10)),beat(.5,s(4,10,8),s(5,10,8)),beat(1,n(4,5),n(5,5))]},
 {id:'climb-slide',title:'Climb into Box 2',box:'Boxes 1 and 2',move:'slide',
  description:'Climb through the first shape and slide on the third string to reach the next one.',
  minor:line(n(2,5),n(2,7),n(3,5),n(3,7),s(3,7,9),n(4,8))},
 {id:'prebend',title:'Let the bend fall',box:'Box 1',move:'release',
  description:'Start with the string already bent, then release and pull off to descend.',
  minor:[beat(1,n(3,7,'release',{bend:2})),...line(n(3,5,'pull'),n(2,7),n(2,5))]},
 {id:'hammer-run',title:'Hammer up two strings',box:'Box 1',move:'hammer',
  description:'Pick the first note of each pair and tap the second with your fretting hand.',
  minor:line(n(3,5),n(3,7,'hammer'),n(4,5),n(4,8,'hammer'))},
 {id:'high-home',title:'Find home up high',box:'Extension box',move:'vibrato',
  description:'Explore the thin strings above Box 1 and settle on the key’s home note.',
  minor:[...line(n(4,10),n(5,10),n(5,12),n(5,10)),beat(1,n(4,10,'vibrato'))],
  major:[...line(n(4,5),n(4,7),n(5,7)),beat(1,n(5,5,'vibrato'))]},
 {id:'blue-pass',title:'Pass through the blue note',box:'Box 1',move:'slide',
  description:'Touch the note halfway between two frets of the scale, then come straight back.',
  minor:line(n(3,7),n(3,8,undefined,{passing:true}),n(3,7)),
  major:line(n(4,5),n(4,4,undefined,{passing:true}),n(4,5))},
 {id:'ending',title:'Land on beat one',box:'Box 1',move:'vibrato',
  description:'Leave space after the climb and let the key’s home note ring on the next downbeat.',
  minor:[beat(1,n(2,7)),beat(1,n(3,5)),beat(.5,n(3,7)),beat(.5,n(4,5)),beat(1,n(4,8)),beat(4,n(5,5,'vibrato'))],
  major:[beat(1,n(2,4)),beat(1,n(3,2)),beat(.5,n(3,4)),beat(.5,n(4,2)),beat(1,n(4,5)),beat(4,n(5,5,'vibrato'))]}
];

export const boxOneMoves: Record<string,WrittenStep[]> = {
 full:[beat(2,b(3,7)),beat(2,b(4,8))],
 half:[beat(1,b(4,8,1)),beat(1,n(4,8))],
 release:[beat(1,n(3,7,'release',{bend:2})),beat(1,n(3,5,'pull'))],
 unison:[beat(2,b(3,7),n(4,5))],
 'bend-vibrato':[beat(3,b(4,8,2,true))],
 hammer:line(n(3,5),n(3,7,'hammer'),n(3,5,'pull'),n(3,7,'hammer'),n(3,5,'pull'),n(3,7,'hammer'),n(3,5,'pull')),
 slide:[beat(.5,n(3,7)),beat(1.5,s(3,7,9))],
 double:[beat(1,n(4,8),n(5,8)),beat(1,n(4,5),n(5,5))],
 vibrato:[beat(3,n(5,5,'vibrato'))]
};
