/**
 * Builds the notes file (format "fretsync-notes", version 1) for a tab lined up in the app,
 * and the plain-words summary and warnings that go with it.
 */
import {findTabCopy} from '../content/en';
import type {LineUpOutcome,TabNote} from './lineUpAdapter';

export const NOTES_SUFFIX='.fretsync-notes.json';
/** Some tabs hold frets above 24 or odd strings; the app refuses a whole file for one such note, so they are removed here. */
export function dropUnplayableNotes<T extends {string?:unknown;fret?:unknown}>(notes:readonly T[]):{notes:T[];dropped:number}{
 const good=notes.filter(n=>n&&Number.isInteger(n.string)&&(n.string as number)>=1&&(n.string as number)<=6&&Number.isInteger(n.fret)&&(n.fret as number)>=0&&(n.fret as number)<=24);
 return {notes:good,dropped:notes.length-good.length};
}
const round=(value:number,places:number)=>{const f=10**places;return Math.round(value*f)/f};

export interface NotesDocument {
 format:'fretsync-notes';version:1;title:string;source:string;audio:string;duration:number;
 covers?:{start:number;end:number};
 /** The tab's open strings (string 1 first, without the capo) and its capo; note frets are counted from the nut. */
 tuning?:number[];capo?:number;
 unconfirmed:[number,number][];
 alignment:Record<string,unknown>;
 notes:{start:number;duration:number;midi:number;string:number;fret:number;technique?:string[];bend?:number}[];
}
export interface BuiltNotes {doc:NotesDocument;notes:number;dropped:number;fileName:string}

/** "m:ss", as tab_to_notes.py prints stretches. */
export const clock=(seconds:number)=>Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0');

/** `title` is the finished song title; `duration` the recording's length in seconds. Notes outside the recording are left out; tie and dead are never kept in "technique". */
export function buildNotesDocument(input:{title:string;audioName:string;duration:number;outcome:LineUpOutcome;tuning?:number[];capo?:number}):BuiltNotes{
 const {title,audioName,outcome}=input,duration=input.duration;
 const placed:NotesDocument['notes']=[];
 for(const n of outcome.notes){
  const start=n.start;
  if(!Number.isFinite(start)||start<0||start>=duration)continue;
  const end=Math.min(n.start+n.duration,duration);
  const technique=(n.technique??[]).filter(t=>t!=='tie'&&t!=='dead');
  const note:NotesDocument['notes'][number]={start:round(start,3),duration:round(Math.max(0.03,end-start),3),midi:Math.trunc(n.midi),string:Math.trunc(n.string),fret:Math.trunc(n.fret)};
  if(technique.length)note.technique=technique;
  if(n.bend)note.bend=n.bend;
  placed.push(note);
 }
 placed.sort((a,b)=>a.start-b.start||b.string-a.string);
 const {notes,dropped}=dropUnplayableNotes(placed);
 const real=outcome.engine==='engine';
 const doc:NotesDocument={
  format:'fretsync-notes',version:1,title,
  source:real?'Tab file, lined up to the recording (rough notes read from the audio)':'Tab file, placed at its own times (not lined up with the recording)',
  audio:audioName,duration:round(duration,2),unconfirmed:outcome.unconfirmed.map(r=>[r[0],r[1]]),
  alignment:{method:real?'rough notes read from the audio':'none',confidence:outcome.confidence,fit:outcome.fit,ext_ratio:outcome.extRatio,knots:outcome.knots,sections:outcome.sections,unchecked:[],warnings:outcome.warnings},
  notes
 };
 if(input.tuning)doc.tuning=[...input.tuning];
 if(input.capo)doc.capo=input.capo;
 if(notes.length){
  const first=notes[0],last=notes[notes.length-1],cov0=first.start,cov1=last.start+last.duration;
  if(cov1-cov0<0.8*duration)doc.covers={start:round(Math.max(0,cov0),2),end:round(Math.min(duration,cov1),2)};
 }
 return {doc,notes:notes.length,dropped,fileName:title+NOTES_SUFFIX};
}

/** The sheet's one-line summary and its warnings. A fallback (nothing lined up) never reads like a real line-up. */
export function describeUse(built:Pick<BuiltNotes,'notes'|'dropped'>,outcome:LineUpOutcome):{summary:string;warnings:string[]}{
 const off=built.dropped?findTabCopy.offNeck(built.dropped):'';
 if(outcome.engine==='fallback')return {summary:findTabCopy.notLinedUpSummary(built.notes)+off,warnings:[...new Set([findTabCopy.notLinedUpWarning,...outcome.warnings])].slice(0,6)};
 const warnings:string[]=[];
 if(outcome.unconfirmed.length)warnings.push(findTabCopy.uncheckedStretches(outcome.unconfirmed.map(r=>clock(r[0])+'-'+clock(r[1])).join(', ')));
 for(const w of outcome.warnings)if(w.trim())warnings.push(w.trim().replace(/^WARNING:\s*/,'').replace(/^./,c=>c.toUpperCase()));
 if(outcome.confidence<0.3)warnings.push(findTabCopy.roughGuess);
 warnings.push(findTabCopy.nothingChecked); // every note the line-up compares with was read from this same recording
 return {summary:findTabCopy.linedUpSummary(built.notes)+findTabCopy.confidence(outcome.confidence.toFixed(2))+off,warnings:[...new Set(warnings)].slice(0,6)};
}

/** The notes the line-up takes: a tab part's notes as the reader gives them, without the reader's bookkeeping fields. */
export const toTabNotes=(notes:readonly {start:number;duration:number;midi:number;string:number;fret:number;technique:string[];bend?:number}[]):TabNote[]=>
 notes.map(n=>({start:n.start,duration:n.duration,midi:n.midi,string:n.string,fret:n.fret,technique:[...n.technique],...(n.bend?{bend:n.bend}:{})}));
