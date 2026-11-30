import {capNotes,cleanupNotes} from '../audio/noteCleanup';
import {noteKey,type Saved} from '../audio/cache';
import {mapFretboardWithReport,TUNINGS,type NoteEvent,type Position} from '../guitar/fretboardMapper';
export {looksBusy} from '../audio/noteCleanup';

export const modeLimits={lead:1,chords:3,everything:6} as const;
export type NoteMode=keyof typeof modeLimits;
export const defaultMode=(mix:boolean):NoteMode=>mix?'lead':'everything';
export function defaultFilters(mix:boolean){
 return mix?{threshold:.56,minLength:.10}:{threshold:.5,minLength:.06};
}
export function filtersForDetail(mix:boolean,detail:number){
 const defaults=defaultFilters(mix),left=detail<=50;
 const weight=Math.abs(detail-50)/50;
 const blend=(value:number,end:number,scale:number)=>Math.round((value+(end-value)*weight)*scale)/scale;
 const mode:NoteMode=detail>=80||(!mix&&detail>=50)?'everything':detail<=25||(mix&&detail<=50)?'lead':'chords';
 return {
  mode,threshold:blend(defaults.threshold,left ? .76 : .15,100),
  minLength:blend(defaults.minLength,left ? .18 : .02,1000)
 };
}
export function resultLine(mix:boolean,shown:number,_detected:number,expanded=false){
 const heading=shown===0?'No clear guitar found':
  !mix?'Found a clear lead line':expanded?'Busy recording: showing more notes':
   'Busy recording: showing the strongest notes only, use Detail to see more';
 return heading;
}
/**
 * Prepared notes are shown as the file gave them: no confidence or length filters and no busy-recording
 * rules. Everything shows every note. Lead and chords keeps the three highest sounding notes and Lead line
 * the single highest, so the three-way control still works. The file's own string and fret are used when
 * filePositions is a number (the app tuning is the file's tuning; the number is the capo, and each file fret
 * is counted from it); when it is false, or a file fret sits below the capo, the mapper places the pitch.
 */
function planPrepared(saved:Saved,mode:NoteMode,tuning:number[],zone:string,maxFret:number,filePositions:number|boolean){
 const capo=filePositions===true?0:filePositions===false?null:filePositions;
 const raw=saved.notes.filter(n=>saved.fixes[noteKey(n)]!=='deleted');
 const limit=mode==='everything'?Infinity:mode==='chords'?modeLimits.chords:modeLimits.lead;
 // capNotes keeps the leftover tail of a note that lost its place; drop slivers too short to see or play.
 const shown=Number.isFinite(limit)?capNotes(raw,limit).filter(n=>n.sourceStart===undefined||n.duration>=.08):raw;
 const locks:Record<string,Position>={};
 for(const n of shown){
  const key=noteKey(n),fix=saved.fixes[key];
  const fromFile=capo!==null&&n.fixed&&n.fixed.fret>=capo?{string:n.fixed.string,fret:n.fixed.fret-capo}:undefined;
  const lock=fix&&fix!=='deleted'?fix:fromFile;
  if(lock&&tuning[lock.string]+lock.fret===n.midiPitch&&lock.fret<=maxFret)locks[key]=lock;
 }
 return mapFretboardWithReport(shown,tuning,zone,locks,maxFret,false);
}
export function planNotes(saved:Saved,mix:boolean,mode:NoteMode,filters=defaultFilters(mix),tuning=TUNINGS.Standard,zone='Auto',maxFret=22,isolated=false,filePositions:number|boolean=false){
 if(saved.prepared)return planPrepared(saved,mode,tuning,zone,maxFret,filePositions);
 const focused=mix&&mode!=='everything';
 const useAttack=focused&&!isolated;
 const raw=saved.notes.filter(n=>saved.fixes[noteKey(n)]!=='deleted');
 const candidates=useAttack?raw.filter(n=>n.confirmed!==false||!!n.attack&&n.attack.score>=.6):raw;
 const cleaned=cleanupNotes(candidates,{...filters,tuning,maxFret,limit:modeLimits[mode],floor:focused?52:0,pluck:useAttack});
 const locks:Record<string,Position>={};
 for(const n of cleaned){
  const lock=saved.fixes[noteKey(n)];
  if(lock&&lock!=='deleted'&&tuning[lock.string]+lock.fret===n.midiPitch&&lock.fret<=maxFret)locks[noteKey(n)]=lock;
 }
 return mapFretboardWithReport(cleaned,tuning,zone,locks,maxFret,mix);
}

export function defaultNotePlan(saved:Saved){
 const mix=saved.mix??false;
 return planNotes(saved,mix,defaultMode(mix)).notes;
}

export function quietAt(notes:NoteEvent[],time:number){
 return !notes.some(note=>note.startTime<=time+.12&&note.startTime+note.duration>=time-.12);
}
