import type {MappedNote} from '../guitar/fretboardMapper';
import {cleanBend,cleanTechnique,type Technique} from '../guitar/technique';

/**
 * The scrolling tab lane: pure layout, no drawing. Notes sit at a horizontal position proportional to time,
 * a fixed "now" line sits a fraction of the way across, and everything flows right to left past it.
 * Rows are 0 (high e, top) to 5 (low E, bottom).
 */
export const NOW_FRACTION=.155;
/** Pixels per second at 100% zoom for the three zoom steps: Wider, Standard, Closer. */
export const ZOOM_STEPS=[100,140,190] as const;
/** The longest a note is treated as "sounding" at least, so very short notes still light up as they pass. */
export const MIN_SOUNDING=.1;
/** A note is never pushed further than this many pixels from its true time to avoid a collision. */
export const MAX_NUDGE=60;

export interface LaneNote{
 start:number;end:number;row:number;fret:number;
 /** The text drawn on the string: the fret, in brackets for a ghost note, in angle brackets for a harmonic. */
 label:string;
 technique:readonly Technique[];bend:number;
 /** The note's time in the notes file (before any line-up with the recording): what a sync point's tab time means. */
 tab:number;
}
export type LaneState='past'|'now'|'future';
export interface LaneItem{
 note:LaneNote;index:number;x:number;row:number;state:LaneState;
 /** Where the sustain line ends (equal to x when the note is too short to need one). */
 tailX:number;
 /** For hammer-ons and pull-offs: where the previous note on the same string is drawn. */
 slurFrom?:number;
}
export interface Lane{
 notes:LaneNote[];pps:number;
 /** Per note: pixels added to its true position so numbers on one string never overdraw. */
 nudge:Float64Array;widths:Float64Array;
 /** Per note: index of the previous note on the same string, or -1. */
 previous:Int32Array;maxLength:number;
}

/** Notes from the plan (with positions) in lane form. `shift` is the capo added when frets are shown as absolute. */
export function laneNotes(mapped:readonly MappedNote[],shift=0):LaneNote[]{
 const out:LaneNote[]=[];
 for(const n of mapped){
  const p=n.position;
  if(!p||!Number.isInteger(p.string)||p.string<0||p.string>5||!Number.isFinite(n.startTime)||!(n.duration>=0))continue;
  // The leftover tail of a note cut short by another note keeps no marks: they belong to its start.
  const tail=n.sourceStart!==undefined&&n.sourceStart!==n.startTime;
  const technique=tail?[]:cleanTechnique(n.technique)??[];
  const fret=p.fret===0?0:p.fret+shift,base=String(fret);
  const label=technique.includes('ghost')?'('+base+')':technique.includes('harmonic')?'<'+base+'>':base;
  out.push({start:n.startTime,end:n.startTime+n.duration,row:5-p.string,fret,label,technique,
   bend:technique.includes('bend')?cleanBend(n.bend)??2:0,tab:n.fileStart??n.sourceStart??n.startTime});
 }
 return out.sort((a,b)=>a.start-b.start||a.row-b.row);
}

/** Width of the number itself, in pixels. */
export const noteWidth=(n:LaneNote,digit:number)=>n.label.length*digit;
/** Room the marks that follow the number (a vibrato wave, a slide stroke) need to its right, in pixels. */
export function markExtent(n:LaneNote,digit:number){
 const vibrato=n.technique.includes('vibrato'),slide=n.technique.includes('slide');
 return vibrato||slide?6+(vibrato?digit*1.3:0)+(slide?digit*.6+4:0):0;
}

export function prepareLane(notes:LaneNote[],pps:number,digit:number,gap=4):Lane{
 const nudge=new Float64Array(notes.length),widths=new Float64Array(notes.length),previous=new Int32Array(notes.length).fill(-1);
 const last:number[]=Array(6).fill(-1);
 let maxLength=0;
 for(const [i,n] of notes.entries()){
  widths[i]=noteWidth(n,digit);
  maxLength=Math.max(maxLength,n.end-n.start);
  const before=last[n.row];
  if(before>=0){
   previous[i]=before;
   // Centre of the previous label (nudged), half of each width, the marks after the previous number and a small gap: the nearest this one may sit.
   const needed=notes[before].start*pps+nudge[before]+(widths[before]+widths[i])/2+markExtent(notes[before],digit)+gap;
   const natural=n.start*pps;
   if(needed>natural)nudge[i]=Math.min(MAX_NUDGE,needed-natural);
  }
  last[n.row]=i;
 }
 return {notes,pps,nudge,widths,previous,maxLength};
}

export const soundingEnd=(n:LaneNote)=>Math.max(n.end,n.start+MIN_SOUNDING);
export function stateAt(n:LaneNote,time:number):LaneState{
 return n.start>time?'future':time<soundingEnd(n)?'now':'past';
}

/** First index whose start is at or after `time`. */
export function firstStartingAt(notes:LaneNote[],time:number){
 let lo=0,hi=notes.length;
 while(lo<hi){const mid=(lo+hi)>>1;if(notes[mid].start<time)lo=mid+1;else hi=mid}
 return lo;
}

export interface LaneView{items:LaneItem[];nowX:number}
/** The items that are in view for this playhead time and lane width. Only the visible part is looked at. */
export function layoutLane(lane:Lane,time:number,width:number,margin=60):LaneView{
 const nowX=width*NOW_FRACTION,{notes,pps,nudge}=lane;
 const leftTime=time-(nowX+margin)/pps-lane.maxLength-MAX_NUDGE/pps;
 const rightTime=time+(width-nowX+margin)/pps;
 const items:LaneItem[]=[];
 const xOf=(i:number)=>nowX+(notes[i].start-time)*pps+nudge[i];
 for(let i=firstStartingAt(notes,leftTime);i<notes.length&&notes[i].start<=rightTime;i++){
  const n=notes[i],x=xOf(i);
  const tailX=Math.max(x,nowX+(n.end-time)*pps);
  if(tailX<-margin||x>width+margin)continue;
  const item:LaneItem={note:n,index:i,x,row:n.row,state:stateAt(n,time),tailX};
  const before=lane.previous[i];
  if(before>=0&&(n.technique.includes('hammer')||n.technique.includes('pull')))item.slurFrom=xOf(before);
  items.push(item);
 }
 return {items,nowX};
}

/** The first note after the playhead (the one a tap means when nothing was clicked). */
export function nextNote(notes:LaneNote[],time:number){
 const i=firstStartingAt(notes,time+.001);
 return i<notes.length?notes[i]:undefined;
}

export const timeAtX=(x:number,time:number,width:number,pps:number)=>time+(x-width*NOW_FRACTION)/pps;

export interface Tick{x:number;time:number;label?:string}
const clock=(t:number)=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
/** Light marks every second (every two when zoomed out), with m:ss every 5 seconds. */
export function laneTicks(time:number,width:number,pps:number,duration=Infinity):Tick[]{
 const nowX=width*NOW_FRACTION,step=pps<110?2:1;
 const from=Math.max(0,Math.ceil((time-nowX/pps)/step)*step),to=Math.min(duration,time+(width-nowX)/pps);
 const ticks:Tick[]=[];
 for(let t=from;t<=to;t+=step){
  const second=Math.round(t);
  ticks.push({x:nowX+(t-time)*pps,time:t,...(second%5===0?{label:clock(second)}:{})});
 }
 return ticks;
}

/** The loop's A and B edges as x positions (visible says whether each is inside the lane). Nothing when the loop is the whole track. */
export function loopEdges(loop:{start:number;end:number},duration:number,time:number,width:number,pps:number){
 if(!(loop.end>loop.start)||(loop.start<=.01&&loop.end>=duration-.01))return [];
 const nowX=width*NOW_FRACTION;
 return [{edge:'A' as const,x:nowX+(loop.start-time)*pps},{edge:'B' as const,x:nowX+(loop.end-time)*pps}]
  .map(e=>({...e,visible:e.x>=-2&&e.x<=width+2}));
}

/** The label a bend gets in tab: ½, full, 1½ or 2. */
export {bendWord} from '../guitar/technique';

/** The nearest drawn note to a pointer position, within `reach` pixels, for click-to-seek. */
export function noteNear(view:LaneView,x:number,reach=16){
 let best:LaneItem|undefined,distance=reach;
 for(const item of view.items){const d=Math.abs(item.x-x);if(d<=distance){best=item;distance=d}}
 return best;
}
