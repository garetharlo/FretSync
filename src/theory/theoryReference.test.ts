import {describe,expect,it} from 'vitest';
import {CHORDS,SCALES,notes} from './music';

const unicode=(value:string)=>value.replaceAll('#','♯').replaceAll('b','♭');
const pitches=(value:string)=>value.split(' ').map(unicode);
const names=(root:string,formula:typeof SCALES.major)=>notes(unicode(root),formula).map(note=>note.name);

// Written key signatures and the actual lowered third, sixth and seventh for
// each natural minor. Harmonic minor retains the major seventh, and ascending
// melodic minor retains both the major sixth and seventh.
const keys=[
 ['C','C D E F G A B','Eb Ab Bb'],
 ['G','G A B C D E F#','Bb Eb F'],
 ['D','D E F# G A B C#','F Bb C'],
 ['A','A B C# D E F# G#','C F G'],
 ['E','E F# G# A B C# D#','G C D'],
 ['B','B C# D# E F# G# A#','D G A'],
 ['F#','F# G# A# B C# D# E#','A D E'],
 ['C#','C# D# E# F# G# A# B#','E A B'],
 ['F','F G A Bb C D E','Ab Db Eb'],
 ['Bb','Bb C D Eb F G A','Db Gb Ab'],
 ['Eb','Eb F G Ab Bb C D','Gb Cb Db'],
 ['Ab','Ab Bb C Db Eb F G','Cb Fb Gb'],
 ['Db','Db Eb F Gb Ab Bb C','Fb Bbb Cb'],
 ['Gb','Gb Ab Bb Cb Db Eb F','Bbb Ebb Fb'],
 ['Cb','Cb Db Eb Fb Gb Ab Bb','Ebb Abb Bbb']
];

describe('independent scale spellings',()=>{
 it.each(keys)('spells %s major and its three parallel minors',(key,major,minor)=>{
  const [one,two,three,four,five,six,seven]=pitches(major);
  const [lowerThree,lowerSix,lowerSeven]=pitches(minor);
  expect(names(key,SCALES.major)).toEqual([one,two,three,four,five,six,seven]);
  expect(names(key,SCALES.naturalMinor)).toEqual([one,two,lowerThree,four,five,lowerSix,lowerSeven]);
  expect(names(key,SCALES.harmonicMinor)).toEqual([one,two,lowerThree,four,five,lowerSix,seven]);
  expect(names(key,SCALES.melodicMinor)).toEqual([one,two,lowerThree,four,five,six,seven]);
 });
 it.each([
  ['blues','C Eb F Gb G Bb','1 b3 4 b5 5 b7'],
  ['wholeTone','C D E F# G# A#','1 2 3 #4 #5 #6'],
  ['chromatic','C Db D Eb E F Gb G Ab A Bb B','1 b2 2 b3 3 4 b5 5 b6 6 b7 7']
 ])('spells and labels C %s independently',(kind,expected,degrees)=>{
  expect(names('C',SCALES[kind])).toEqual(pitches(expected));
  expect(notes('C',SCALES[kind]).map(note=>note.degreeLabel)).toEqual(pitches(degrees));
 });
});

const chords=[
 ['major','C E G','F# A# C#','Bb D F'],
 ['minor','C Eb G','F# A C#','Bb Db F'],
 ['diminished','C Eb Gb','F# A C','Bb Db Fb'],
 ['augmented','C E G#','F# A# C##','Bb D F#'],
 ['sus2','C D G','F# G# C#','Bb C F'],
 ['sus4','C F G','F# B C#','Bb Eb F'],
 ['dominant7','C E G Bb','F# A# C# E','Bb D F Ab'],
 ['major7','C E G B','F# A# C# E#','Bb D F A'],
 ['minor7','C Eb G Bb','F# A C# E','Bb Db F Ab'],
 ['halfDiminished','C Eb Gb Bb','F# A C E','Bb Db Fb Ab'],
 ['diminished7','C Eb Gb Bbb','F# A C Eb','Bb Db Fb Abb'],
 ['minorMajor7','C Eb G B','F# A C# E#','Bb Db F A'],
 ['add9','C E G D','F# A# C# G#','Bb D F C'],
 ['sixth','C E G A','F# A# C# D#','Bb D F G'],
 ['ninth','C E G Bb D','F# A# C# E G#','Bb D F Ab C'],
 ['major9','C E G B D','F# A# C# E# G#','Bb D F A C'],
 ['minor9','C Eb G Bb D','F# A C# E G#','Bb Db F Ab C'],
 ['eleventh','C E Bb D F','F# A# E G# B','Bb D Ab C Eb'],
 ['thirteenth','C E Bb D A','F# A# E G# D#','Bb D Ab C G']
];

describe('independent chord spellings',()=>{
 it('covers every exposed chord type',()=>{
  expect(chords.map(([quality])=>quality).sort()).toEqual(Object.keys(CHORDS).sort());
 });
 it.each(chords)('spells %s on C, F-sharp and B-flat',(quality,c,sharp,flat)=>{
  const formula=CHORDS[quality];
  expect(names('C',formula)).toEqual(pitches(c));
  expect(names('F#',formula)).toEqual(pitches(sharp));
  expect(names('Bb',formula)).toEqual(pitches(flat));
 });
});
