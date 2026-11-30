import {describe,it,expect} from 'vitest';
import {KEYS,SCALES,CHORDS,notes,pitchClass,keyChords,reverseChords,neckNotes,threePerString,cagedZone,mod} from './music';
import {fingerVoicing,voicings,chordTones} from './voicings';
import {TUNING_PRESETS} from '../app/settings';
describe('generated theory',()=>{
 for(const root of KEYS)for(const [name,formula] of Object.entries({...SCALES,...Object.fromEntries(Object.entries(CHORDS).map(([k,v])=>['chord'+k,v]))}))it(`${root} ${name} spelling and intervals`,()=>{const result=notes(root,formula);expect(result.map(n=>pitchClass(n.name))).toEqual(formula.intervals.map(i=>mod(pitchClass(root)+i)));expect(result.map(n=>n.name[0])).toEqual(formula.degrees.map(d=>'CDEFGAB'[('CDEFGAB'.indexOf(root[0])+d-1)%7]))});
 it('spells uncommon major keys and diminished seventh correctly',()=>{expect(notes('F♯',SCALES.major).map(n=>n.name)).toEqual(['F♯','G♯','A♯','B','C♯','D♯','E♯']);expect(notes('C♭',SCALES.major).map(n=>n.name)).toEqual(['C♭','D♭','E♭','F♭','G♭','A♭','B♭']);expect(notes('C',CHORDS.diminished7).map(n=>n.name)).toEqual(['C','E♭','G♭','B♭♭'])});
 it('generates major and natural minor key chords',()=>{expect(keyChords('C').map(c=>c.root+':'+c.quality)).toEqual(['C:major','D:minor','E:minor','F:major','G:major','A:minor','B:diminished']);expect(keyChords('A',true).map(c=>c.root)).toEqual(['A','B','C','D','E','F','G'])});
 it('reverse search ignores duplicate octaves and accepts inversions',()=>{expect(reverseChords([7,0,4,12])).toContainEqual({root:'C',quality:'major'});expect(reverseChords([0])).toEqual([])});
 it('three-note-per-string has three consecutive scale pitches per string',()=>{
  const all=neckNotes(TUNING_PRESETS.Standard,0,'C',SCALES.major);
  const shape=threePerString(all,5);
  const expected=[[45,47,48],[50,52,53],[55,57,59],[60,62,64],[64,65,67],[69,71,72]];
  for(let string=0;string<6;string++)expect(shape.filter(n=>n.string===string).map(n=>n.midi)).toEqual(expected[string]);
 });
});
describe('playable voicings',()=>{
 it('allows open-only chords without inventing fingers',()=>{expect(fingerVoicing([0,0,0,0,0,0])).toEqual({frets:[0,0,0,0,0,0],fingers:[0,0,0,0,0,0],barres:[]})});
 it('transposes CAGED anchors with capo or uniform detuning',()=>{expect(cagedZone('C',3)).toEqual({min:8,max:12});expect(cagedZone('D',3,2)).toEqual({min:8,max:12})});
 it('accepts F barre with consistent finger numbers',()=>{const v=fingerVoicing([1,3,3,2,1,1])!;expect(v).not.toBeNull();expect(v.fingers).toEqual([1,3,3,2,1,1]);expect(v.barres[0]).toEqual({fret:1,from:0,to:5,finger:1})});
 it('does not count a blocked barre as a single finger',()=>{expect(fingerVoicing([2,0,2,0,2,4])?.barres).toEqual([]);expect(fingerVoicing([2,0,2,3,4,5])).toBeNull();expect(fingerVoicing([1,6,6,6,-1,-1])).toBeNull()});
 for(const [tuningName,tuning] of Object.entries(TUNING_PRESETS))for(const root of ['C','F♯','B♭'])for(const [quality,formula] of Object.entries(CHORDS))it(`${tuningName} ${root} ${quality} playable and complete`,()=>{const vs=voicings(tuning,0,root,formula,8);expect(vs.length).toBeGreaterThan(0);for(const v of vs){expect(v.frets).toHaveLength(6);const pressed=v.frets.filter(f=>f>0);expect(Math.max(...pressed)-Math.min(...pressed)).toBeLessThanOrEqual(3);expect(Math.max(...v.fingers)).toBeLessThanOrEqual(4);const pcs=v.frets.flatMap((f,s)=>f<0?[]:[mod(tuning[s]+f)]);expect(chordTones(root,formula).required.every(pc=>pcs.includes(pc))).toBe(true);for(const b of v.barres)for(let s=b.from;s<=b.to;s++)expect(v.frets[s]).toBeGreaterThanOrEqual(b.fret)}});
 it('respects capo physical fret limit',()=>{for(const v of voicings(TUNING_PRESETS.Standard.map(n=>n+12),12,'C',CHORDS.major))expect(v.frets.every(f=>f<=10)).toBe(true)});
});

