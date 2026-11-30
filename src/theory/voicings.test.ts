import {describe,it,expect} from 'vitest';
import {CHORDS,KEYS,notes,mod} from './music';
import {voicings,chordTones,compareVoicings,isChordRoot} from './voicings';
import {TUNING_PRESETS} from '../app/settings';
// Handwritten expected shapes, cross-checked against the JustinGuitar Chord Library
// (https://www.justinguitar.com/chords/a-major), Fender Play's C7 and dominant-7
// lessons, and the movable E- and A-shape barre patterns in Fender Play's CAGED lesson.
// Seventh shapes may omit the perfect fifth; their root, third and seventh are essential.
const beginner:[string,string,number[]][]=[
 ['C','major',[-1,3,2,0,1,0]],['D','major',[-1,-1,0,2,3,2]],['E','major',[0,2,2,1,0,0]],['F','major',[1,3,3,2,1,1]],['G','major',[3,2,0,0,0,3]],['A','major',[-1,0,2,2,2,0]],['B♭','major',[-1,1,3,3,3,1]],['B','minor',[-1,2,4,4,3,2]],['F♯','minor',[2,4,4,2,2,2]],['A','minor',[-1,0,2,2,1,0]],['D','minor',[-1,-1,0,2,3,1]],['E','minor',[0,2,2,0,0,0]],
 ['C','dominant7',[-1,3,2,3,1,0]],['D','dominant7',[-1,-1,0,2,1,2]],['E','dominant7',[0,2,0,1,0,0]],['G','dominant7',[3,2,0,0,0,1]],['A','dominant7',[-1,0,2,0,2,0]],['B','dominant7',[-1,2,1,2,0,2]],
 ['C','major7',[-1,3,2,0,0,0]],['D','major7',[-1,-1,0,2,2,2]],['F','major7',[-1,-1,3,2,1,0]],['A','minor7',[-1,0,2,0,1,0]],['D','minor7',[-1,-1,0,2,1,1]],['E','minor7',[0,2,0,0,0,0]],
 ['D','sus4',[-1,-1,0,2,3,3]],['D','sus2',[-1,-1,0,2,3,0]],['A','sus4',[-1,0,2,2,3,0]],['A','sus2',[-1,0,2,2,0,0]],['E','sus4',[0,2,2,2,0,0]],['C','add9',[-1,3,2,0,3,3]],
 // Transpose the E and A major/minor shapes by a fret offset; mute strings below root.
 ['G','minor',[3,5,5,3,3,3]],['C♯','major',[-1,4,6,6,6,4]],['C♯','minor',[-1,4,6,6,5,4]],
];
describe('beginner voicing source-of-truth table',()=>{
 for(const [root,quality,frets] of beginner)it(`${root} ${quality}: ${frets.join(' ')} first`,()=>{const tones=chordTones(root,CHORDS[quality]),midi=frets.flatMap((f,s)=>f<0?[]:[TUNING_PRESETS.Standard[s]+f]);expect(mod(Math.min(...midi))).toBe(notes(root,CHORDS[quality])[0].pc);expect(midi.every(n=>tones.allowed.includes(mod(n)))).toBe(true);expect(tones.required.every(p=>midi.some(n=>mod(n)===p))).toBe(true);expect(voicings(TUNING_PRESETS.Standard,0,root,CHORDS[quality])[0]?.frets).toEqual(frets)});
});
// Open-position chord-book shapes and the lower of the E- and A-form barres.
const fullShapes=[
 ['C','x32010','x35543','x32310'],
 ['C♯','x46664','x46654','x46464'],
 ['D','xx0232','xx0231','xx0212'],
 ['E♭','x68886','x68876','x68686'],
 ['E','022100','022000','020100'],
 ['F','133211','133111','131211'],
 ['F♯','244322','244222','242322'],
 ['G','320003','355333','320001'],
 ['A♭','466544','466444','464544'],
 ['A','x02220','x02210','x02020'],
 ['B♭','x13331','x13321','x13131'],
 ['B','x24442','x24432','x21202']
];

describe('first full shape on every root',()=>{
 it.each(fullShapes)('starts with the standard %s major, minor and dominant seventh shapes',(root,...expected)=>{
  const qualities=['major','minor','dominant7'];
  qualities.forEach((quality,i)=>{
   const frets=[...expected[i]].map(f=>f==='x'?-1:Number(f));
   const shapes=voicings(TUNING_PRESETS.Standard,0,root,CHORDS[quality]);
   expect(shapes[0].frets).toEqual(frets);
   expect(shapes[0].group).not.toBe('small');
  });
 });
});

describe('complete generator regression',()=>{
 for(const root of KEYS)for(const [quality,formula] of Object.entries(CHORDS))it(`${root} ${quality}: every generated shape fits four adjacent frets`,()=>{const all=voicings(TUNING_PRESETS.Standard,0,root,formula,Infinity),tones=chordTones(root,formula);expect(all.length).toBeGreaterThan(0);for(const v of all){const f=v.frets.filter(n=>n>0);expect(f.length?Math.max(...f)-Math.min(...f):0).toBeLessThanOrEqual(3);const pcs=v.frets.flatMap((f,s)=>f<0?[]:[mod(TUNING_PRESETS.Standard[s]+f)]);expect(pcs.every(p=>tones.allowed.includes(p))).toBe(true);expect(tones.required.every(p=>pcs.includes(p))).toBe(true);expect(Math.max(...v.fingers)).toBeLessThanOrEqual(4)}const visible=voicings(TUNING_PRESETS.Standard,0,root,formula);expect(visible[0]).toEqual(all[0]);for(const shape of visible){const pressed=shape.frets.filter(f=>f>0);expect(pressed.every(f=>f<=12)).toBe(true)}expect(visible[0].advanced).toBe(false);for(let i=1;i<visible.length;i++)expect(compareVoicings(visible[i-1],visible[i])).toBeLessThanOrEqual(0);let small=false,inversion=false;for(const v of all){if(v.group==='small'){expect(v.frets.filter(f=>f>=0)).toHaveLength(3);small=true;continue}expect(small).toBe(false);if(!v.rootPosition)inversion=true;else expect(inversion).toBe(false)}});
 it('C7 exists before result truncation with an omitted perfect fifth',()=>{const vs=voicings(TUNING_PRESETS.Standard,0,'C',CHORDS.dominant7,Infinity);expect(vs.find(v=>v.frets.join(',')==='-1,3,2,3,1,0')?.omittedFifth).toBe(true)});
});

describe('chord root pitch matching across all chord types',()=>{
 it('highlights exact C root notes in open C major (x 3 2 0 1 0) and not D string fret 2 (E)',()=>{
  const cMajor=voicings(TUNING_PRESETS.Standard,0,'C',CHORDS.major)[0];
  expect(cMajor.frets).toEqual([-1,3,2,0,1,0]);
  const rootFlags=cMajor.frets.map((fret,string)=>isChordRoot(TUNING_PRESETS.Standard[string],fret,'C'));
  // Strings 6..1: E(x)=false, A(3=C)=true, D(2=E)=false, G(0=G)=false, B(1=C)=true, e(0=E)=false
  expect(rootFlags).toEqual([false,true,false,false,true,false]);
 });
 it('matches root pitch class accurately across every chord type including capo',()=>{
  for(const [capo,roots] of [[0,['C','D','E','F','G','A','B♭','F♯']],[2,['C','G','E','A']]] as const){
   const tuning=TUNING_PRESETS.Standard.map(n=>n+capo);
   for(const root of roots){
    const rootPc=notes(root,CHORDS.major)[0].pc;
    for(const formula of Object.values(CHORDS)){
     const shape=voicings(tuning,capo,root,formula,1)[0];
     expect(shape).toBeDefined();
     let rootCount=0;
     shape.frets.forEach((fret,string)=>{
      const matched=isChordRoot(tuning[string],fret,root);
      const expected=fret>=0&&mod(tuning[string]+fret)===rootPc;
      expect(matched).toBe(expected);
      if(matched)rootCount++;
     });
     expect(rootCount).toBeGreaterThan(0);
    }
   }
  }
 });
});
