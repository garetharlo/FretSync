import {describe,it,expect} from 'vitest';
import {DEFAULT_SETTINGS,validSettings,soundingTuning,midiFrequency,parseNote} from './settings';
import {mapFretboard} from '../guitar/fretboardMapper';
describe('shared guitar conventions',()=>{
 it('parses custom sharps/flats and validates six strings',()=>{expect(parseNote('Eb2')).toBe(39);expect(parseNote('F#3')).toBe(54);expect(parseNote('bad')).toBeNull();expect(validSettings({customTuning:[1]}).customTuning).toEqual(DEFAULT_SETTINGS.customTuning)});
 it('adds capo to sounding pitches without changing the tuning',()=>{const s=validSettings({...DEFAULT_SETTINGS,capo:3,tuningName:'DADGAD'});expect(soundingTuning(s)).toEqual([41,48,53,58,60,65]);expect(s.capo).toBe(3)});
 it('clamps settings and reference pitch',()=>{expect(validSettings({capo:100,referenceA:900}).capo).toBe(12);expect(validSettings({capo:100,referenceA:900}).referenceA).toBe(446);expect(midiFrequency(69,432)).toBe(432)});
 it('does not invent frets beyond physical fret 22 with a capo',()=>{const n={startTime:0,duration:1,midiPitch:90,velocity:1,pitchBend:[]};expect(mapFretboard([n],soundingTuning({...DEFAULT_SETTINGS,capo:12}),'Auto',{},10)).toHaveLength(0)});
});
