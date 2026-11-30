import {describe,it,expect} from 'vitest';
import {keyChords,neckNotes,notes,SCALES,selectableRoots} from './music';

describe('explorer roots and degree labels',()=>{
 it('keeps the actual G-sharp root when opening the ii chord from F-sharp major',()=>{
  const chord=keyChords('F♯')[1];
  expect(chord).toEqual({root:'G♯',quality:'minor',roman:'ii'});
  expect(selectableRoots(chord.root)).toContain('G♯');
 });
 it('distinguishes flat-five and five in C minor blues',()=>{
  expect(notes('C',SCALES.blues).map(n=>[n.name,n.degreeLabel])).toEqual([
   ['C','1'],['E♭','♭3'],['F','4'],['G♭','♭5'],['G','5'],['B♭','♭7']
  ]);
 });
 it('labels each chromatic pitch uniquely and draws root status only on C',()=>{
  expect(notes('C',SCALES.chromatic).map(n=>n.degreeLabel)).toEqual([
   '1','♭2','2','♭3','3','4','♭5','5','♭6','6','♭7','7'
  ]);
  const neck=neckNotes([40,45,50,55,59,64],0,'C',SCALES.chromatic);
  expect(neck.filter(n=>n.root).map(n=>n.name)).toEqual(Array(neck.filter(n=>n.midi%12===0).length).fill('C'));
  expect(neck.some(n=>n.name==='D♭'&&n.root)).toBe(false);
 });
});
