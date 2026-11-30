import {METERS, DEFAULT_METRONOME, MetronomeSchedule} from '../metronome/schedule';
import type {NeckNote} from './music';

export type Stroke = 'down' | 'up';
/** Picking-hand fingers in fingerstyle: p thumb, i index, m middle, a ring (the usual Spanish letters). */
export type Pluck = 'p' | 'i' | 'm' | 'a';
export type Articulation = 'bend' | 'release' | 'slide' | 'hammer' | 'pull' | 'vibrato' | 'palm' | 'dead';
export interface PracticeNote extends NeckNote {
 finger?: number;
 passing?: boolean;
 box?: number;
}
export interface Voice {
 note: PracticeNote;
 from?: PracticeNote;
 move?: Articulation;
 bend?: 1 | 2;
 targetPassing?: boolean;
 vibrato?: boolean;
 pluck?: Pluck;
}
export interface Step {
 voices: Voice[];
 beats: number;
 stroke?: Stroke;
 accent?: boolean;
 strum?: boolean;
 silentGuide?: boolean;
 /** Beats the notes keep sounding (fingerstyle lets notes ring past the next one). */
 ring?: number;
}
export interface Exercise {
 id: string;
 title: string;
 description: string;
 level?: 'Starter' | 'Getting there' | 'Stretch';
}
export interface Pattern extends Exercise {
 steps: Step[];
 notes: PracticeNote[];
 help?: string;
 move?: string;
 metronome?: 'all' | 'backbeat' | 'gap';
 silentBars?: number;
 bars?: number;
 slots?: boolean;
}

export const beatStep = (note: PracticeNote, beats = .5): Step => ({voices:[{note}], beats});
export const pointKey = (note: NeckNote) => note.string + ':' + note.fret;
export function patternNotes(steps: Step[]) {
 return [...new Map(steps.flatMap(step=>step.voices.flatMap(voice=>
  (voice.from?[voice.from,voice.note]:[voice.note]).map(note=>[pointKey(note),note] as const)))).values()];
}
export function ascendingAndDown<T>(items: T[]) {
 return [...items,...items.slice(0,-1).reverse()];
}
export function clampTempo(value: number, fallback = 70) {
 return Math.round(Math.max(40,Math.min(200,value || fallback)));
}
export function repeatTempo(start: number, top: number, repeats: number) {
 return Math.max(start,Math.min(top,start+5*Math.floor(repeats/2)));
}
export function patternBeats(steps: Step[]) {
 return steps.reduce((total,step)=>total+step.beats,0);
}
export function tickTimes(bpm: number, beats: number, mode: Pattern['metronome'] = 'all', silentBars = 2) {
 const clockTempo=Math.max(30,bpm);
 const schedule=new MetronomeSchedule({...DEFAULT_METRONOME,bpm:clockTempo},48000);
 return Array.from({length:Math.ceil(beats)},()=>schedule.next()).map(tick=>({...tick,time:tick.time*clockTempo/bpm})).filter(tick=>
  mode==='backbeat'?tick.beat%2===1:mode!=='gap'||tick.bar<2||tick.bar>=2+silentBars);
}
export const barBeats = METERS['4/4'];
