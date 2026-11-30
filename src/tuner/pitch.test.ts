import {describe,it,expect} from 'vitest';
import {detectPitch,centsBetween,PitchSmoother} from './pitch';
import {midiFrequency} from '../app/settings';
import {guitarTestSignal as signal} from './testSignal';
describe('guitar pitch detection with decaying overtones and noise',()=>{
 for(const midi of [40,45,50,55,59,64,43,52,61,69,76])for(const snr of [30,15])it(`detects MIDI ${midi} at ${snr} dB SNR`,()=>{const f=midiFrequency(midi),p=detectPitch(signal(f,snr),44100);expect(p.frequency).not.toBeNull();expect(Math.abs(centsBetween(p.frequency!,f))).toBeLessThan(snr===30?3:50)});
 it.each([432,446])('respects A=%i reference pitches',a=>{const f=midiFrequency(40,a);expect(Math.abs(centsBetween(detectPitch(signal(f,30),44100).frequency!,f))).toBeLessThan(3)});
 it('handles 48 kHz input',()=>{const f=midiFrequency(40);expect(Math.abs(centsBetween(detectPitch(signal(f,30,48000),48000).frequency!,f))).toBeLessThan(3)});
 it('rejects silence and unpitched noise',()=>{expect(detectPitch(new Float32Array(4096),44100).frequency).toBeNull();let seed=3;const noise=Float32Array.from({length:4096},()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed/4294967296-.5)*.3});expect(detectPitch(noise,44100).frequency).toBeNull()});
 it('waits for agreement before an octave jump',()=>{const smoother=new PitchSmoother();expect(smoother.push(110)).toBe(110);expect(smoother.push(220)).toBeNull();expect(smoother.push(220)).toBeNull();expect(smoother.push(220)).toBe(220);expect(smoother.push(null)).toBeNull()});
});

describe('streamed tuner settling',()=>{for(const midi of [40,45,50,55,59,64])it(`settles MIDI ${midi} in under half a second`,()=>{const sr=44100,f=midiFrequency(midi),full=signal(f,30,sr,Math.ceil(sr*.6),0),smoother=new PitchSmoother();let stable=0,settled=Infinity;for(let end=2048;end<=sr*.5;end+=2048){const window=new Float32Array(4096),from=Math.max(0,end-4096);window.set(full.subarray(from,end),4096-(end-from));const hz=smoother.push(detectPitch(window,sr).frequency);stable=hz&&Math.abs(centsBetween(hz,f))<3?stable+1:0;if(stable>=3){settled=end/sr;break}}expect(settled).toBeLessThan(.5)})});
