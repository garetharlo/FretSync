import type {NoteEvent} from '../guitar/fretboardMapper';
import {cleanBend,cleanTechnique} from '../guitar/technique';
import {cleanPoints} from './timing';

/** A notes file prepared offline (for example a guitar part taken from a full band recording). */
export const PREPARED_FORMAT='fretsync-notes';
export const PREPARED_VERSION=1;
export const PREPARED_MAX_BYTES=10*1024*1024;
export const PREPARED_MAX_NOTES=50000;
/** The notes may not line up when the file's length and the recording's differ by more than this many seconds. */
export const PREPARED_DURATION_TOLERANCE=2;

export interface PreparedMeta {title:string;source:string;duration:number;covers?:{start:number;end:number};
 /** Sync points saved into the notes file: [time in the notes file, time in the recording]. */
 timing?:[number,number][];
 /** Stretches of the recording (seconds) where the tab's timing could not be checked. */
 unconfirmed?:[number,number][];
 /** The tab's own tuning as six MIDI numbers, string 1 (high e) first, like "string" in the notes. */
 tuning?:number[];
 /** The tab's capo. Frets in "notes" are always counted from the nut. */
 capo?:number}
export interface PreparedFile {meta:PreparedMeta;notes:NoteEvent[]}
export class PreparedNotesError extends Error {}

export const isNotesFileName=(name:string)=>/\.json$/i.test(name);

const fail=(message:string):never=>{throw new PreparedNotesError(message)};
const plainNumber=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const whole=(v:unknown,low:number,high:number):v is number=>typeof v==='number'&&Number.isInteger(v)&&v>=low&&v<=high;
const text=(v:unknown,max:number)=>typeof v==='string'?v.slice(0,max):'';

/** Higher notes win when only one note may show at a time, so the lead line follows the top voice. */
export const preparedPriority=(midi:number)=>.5+Math.max(0,Math.min(72,midi-28))/144;

export function parsePreparedNotes(input:unknown):PreparedFile{
 const file=input as Record<string,unknown>|null;
 if(!file||typeof file!=='object'||Array.isArray(file))return fail('This is not a FretSync notes file. Choose a file that ends in .fretsync-notes.json.');
 if(file.format!==PREPARED_FORMAT)return fail('This is not a FretSync notes file, so nothing was changed. Choose a file that ends in .fretsync-notes.json.');
 if(file.version!==PREPARED_VERSION)return fail('This notes file is a version this copy of FretSync cannot read. Nothing was changed.');
 if(!Array.isArray(file.notes))return fail('This notes file has no list of notes in it, so nothing was changed.');
 if(file.notes.length>PREPARED_MAX_NOTES)return fail('This notes file has more than 50,000 notes, which is too many to use. Nothing was changed.');
 const notes:NoteEvent[]=[];
 for(const [index,raw] of file.notes.entries()){
  const n=raw as {start:unknown;duration:unknown;midi:unknown;string:unknown;fret:unknown;technique?:unknown;bend?:unknown}|null;
  const where='Note '+(index+1)+' in this notes file ';
  if(!n||typeof n!=='object')return fail(where+'is not a note. Nothing was changed.');
  if(!plainNumber(n.start)||n.start<0||!plainNumber(n.duration)||n.duration<0)return fail(where+'has a start or length that is not a time. Nothing was changed.');
  if(!whole(n.midi,28,100))return fail(where+'has a pitch outside the range of a guitar. Nothing was changed.');
  if(!whole(n.string,1,6))return fail(where+'has a string number outside 1 to 6. Nothing was changed.');
  if(!whole(n.fret,0,24))return fail(where+'has a fret number outside 0 to 24. Nothing was changed.');
  const technique=cleanTechnique(n.technique),bend=cleanBend(n.bend);
  notes.push({
   startTime:n.start,duration:n.duration,midiPitch:n.midi,velocity:preparedPriority(n.midi),pitchBend:[],
   fixed:{string:6-n.string,fret:n.fret},
   // Optional marks: unknown or malformed values are dropped, never an error.
   ...(technique?{technique}:{}),...(bend!==undefined?{bend}:{})
  });
 }
 let covers:PreparedMeta['covers'];
 if(file.covers!==undefined){
  const c=file.covers as {start:unknown;end:unknown}|null;
  const length=plainNumber(file.duration)&&file.duration>0?file.duration:Infinity;
  if(!c||typeof c!=='object'||!plainNumber(c.start)||!plainNumber(c.end)||c.start<0||c.end<=c.start||c.end>length+2)return fail('This notes file says which part of the song it covers, but the start and end are not usable. Nothing was changed.');
  covers={start:c.start,end:c.end};
 }
 // Optional line-up and unchecked stretches: damaged values are dropped, never an error. Other fields (such as "alignment") are left alone.
 const timing=file.timing&&typeof file.timing==='object'?cleanPoints((file.timing as {points?:unknown}).points).points.map(p=>[p[0],p[1]] as [number,number]):[];
 const unconfirmed=Array.isArray(file.unconfirmed)?file.unconfirmed.filter((r):r is [number,number]=>Array.isArray(r)&&r.length===2&&plainNumber(r[0])&&plainNumber(r[1])&&r[0]>=0&&r[1]>r[0]).slice(0,500).map(r=>[r[0],r[1]] as [number,number]):[];
 // Optional tuning: six whole MIDI numbers a guitar can be tuned to; anything else is dropped, never an error.
 const tuning=Array.isArray(file.tuning)&&file.tuning.length===6&&file.tuning.every(n=>whole(n,28,88))?(file.tuning as number[]).slice():undefined;
 const capo=whole(file.capo,1,12)?file.capo:undefined;
 notes.sort((a,b)=>a.startTime-b.startTime||b.midiPitch-a.midiPitch);
 const duration=plainNumber(file.duration)&&file.duration>0?file.duration:0;
 return {meta:{title:text(file.title,200),source:text(file.source,500),duration,...(covers?{covers}:{}),...(timing.length?{timing}:{}),...(unconfirmed.length?{unconfirmed}:{}),...(tuning?{tuning}:{}),...(capo?{capo}:{})},notes};
}

export async function readPreparedFile(file:Blob):Promise<PreparedFile>{
 if(file.size>PREPARED_MAX_BYTES)return fail('This notes file is larger than 10 MB, which is too big to use. Nothing was changed.');
 let parsed:unknown;
 try{parsed=JSON.parse(await file.text())}catch{return fail('This file could not be read as a FretSync notes file. Nothing was changed.')}
 return parsePreparedNotes(parsed);
}

export function preparedMismatch(meta:Pick<PreparedMeta,'duration'>|undefined,audioDuration:number){
 return !!meta&&meta.duration>0&&audioDuration>0&&Math.abs(meta.duration-audioDuration)>PREPARED_DURATION_TOLERANCE;
}
export function preparedWarning(meta:PreparedMeta,audioDuration:number){
 return 'This notes file is for a recording '+meta.duration.toFixed(1)+' seconds long, but this recording is '+audioDuration.toFixed(1)+' seconds long. The notes may not line up with this recording.';
}
const clock=(t:number)=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
/** Short and plain. Fewer notes than the file holds is only a warning when every note was asked for (the lead-line and chord views drop notes on purpose). */
export function preparedResultLine(shown:number,total:number,covers?:PreparedMeta['covers'],everything=true){
 const head=covers?'Notes from a tab for '+clock(covers.start)+' to '+clock(covers.end):'Notes from a tab';
 return shown<total&&everything?head+". Some notes can't be shown":head;
}
