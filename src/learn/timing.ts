/**
 * Lining a tab up with a recording. A sync point is [tab time, recording time]: "the note the tab puts at
 * this time is heard at that time in the recording". The notes file is never changed; this map is applied on top.
 *  - no points: no change
 *  - one point: the whole tab moves by a constant
 *  - two or more: straight lines between neighbouring points, and the first and last slopes carry on outwards
 */
export type SyncPoint=readonly [tab:number,audio:number];
export const NUDGE_STEP=.05;
export const NUDGE_BIG=.5;
export const MAX_POINTS=200;
/** Two points closer than this in tab time are the same point. */
export const SAME_TAB=.001;
/** Recording time must grow by at least this between neighbouring points. */
export const MIN_GAP=.01;

const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
export const isPoint=(v:unknown):v is SyncPoint=>Array.isArray(v)&&v.length===2&&finite(v[0])&&finite(v[1])&&v[0]>=0&&v[0]<=1e5&&v[1]>=-1e4&&v[1]<=1e5;

/** Points from storage or a notes file: junk is dropped, the rest sorted, and any point that would send time backwards is dropped. */
export function cleanPoints(input:unknown):{points:SyncPoint[];dropped:number}{
 const list=Array.isArray(input)?input.filter(isPoint).slice(0,MAX_POINTS):[];
 const sorted=list.map(p=>[p[0],p[1]] as SyncPoint).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
 const points:SyncPoint[]=[];
 for(const p of sorted){
  const last=points.at(-1);
  if(last&&(p[0]-last[0]<SAME_TAB||p[1]-last[1]<MIN_GAP))continue;
  points.push(p);
 }
 return {points,dropped:(Array.isArray(input)?input.length:0)-points.length};
}

/** The recording time for a tab time. */
export function mapTime(points:readonly SyncPoint[],t:number):number{
 const n=points.length;
 if(n===0)return t;
 if(n===1)return t+(points[0][1]-points[0][0]);
 let i=0;
 if(t>=points[n-1][0])i=n-2;
 else if(t>points[0][0]){
  let lo=0,hi=n-1;
  while(hi-lo>1){const mid=(lo+hi)>>1;if(points[mid][0]<=t)lo=mid;else hi=mid}
  i=lo;
 }
 const [t0,a0]=points[i],[t1,a1]=points[i+1];
 return a0+(t-t0)*(a1-a0)/(t1-t0);
}

export type AddResult={points:SyncPoint[];ok:true;replaced:boolean}|{points:SyncPoint[];ok:false;message:string};

/** Add the point "tab time is heard at recording time". A point that would make time run backwards is refused. */
export function addPoint(points:readonly SyncPoint[],tab:number,audio:number):AddResult{
 if(!isPoint([tab,audio]))return {points:[...points],ok:false,message:'That time could not be used, so nothing was added.'};
 if(points.length>=MAX_POINTS&&!points.some(p=>Math.abs(p[0]-tab)<SAME_TAB))return {points:[...points],ok:false,message:'There are already '+MAX_POINTS+' points. Remove some first.'};
 // A lone point at the very start is just the whole-tab nudge: a real tap replaces it.
 const base=points.length===1&&points[0][0]===0&&tab>=SAME_TAB?[]:points.filter(p=>Math.abs(p[0]-tab)>=SAME_TAB);
 const replaced=points.some(p=>Math.abs(p[0]-tab)<SAME_TAB);
 let at=base.findIndex(p=>p[0]>tab);
 if(at<0)at=base.length;
 const before=base[at-1],after=base[at];
 if((before&&audio-before[1]<MIN_GAP)||(after&&after[1]-audio<MIN_GAP))
  return {points:[...points],ok:false,message:'That tap would make the tab run backwards between two of your points, so it was not added. Pick the note you hear and try again, or remove a point.'};
 const next=[...base.slice(0,at),[tab,audio] as SyncPoint,...base.slice(at)];
 return {points:next,ok:true,replaced};
}

export function removePoint(points:readonly SyncPoint[],index:number):SyncPoint[]{
 return points.filter((_,i)=>i!==index);
}

/** Move the whole tab by `delta` seconds (negative is earlier). With no points this starts a plain shift. */
export function nudgePoints(points:readonly SyncPoint[],delta:number):SyncPoint[]{
 if(!points.length)return Math.abs(delta)<1e-9?[]:[[0,round(delta)]];
 const moved=points.map(p=>[p[0],round(p[1]+delta)] as SyncPoint);
 // A plain shift that comes back to zero is no shift at all.
 return moved.length===1&&moved[0][0]===0&&Math.abs(moved[0][1])<1e-9?[]:moved;
}
const round=(v:number)=>Math.round(v*1000)/1000;

/** What the Timing row says. */
export function timingSummary(points:readonly SyncPoint[]):string{
 if(!points.length)return 'on time';
 if(points.length===1){
  const shift=Math.round((points[0][1]-points[0][0])*100)/100;
  if(Math.abs(shift)<.005)return 'on time';
  return 'Tab moved '+Math.abs(shift).toFixed(2).replace(/0$/,'')+' s '+(shift>0?'later':'earlier');
 }
 return 'Tab lined up at '+points.length+' points';
}

type Timed={startTime:number;duration:number;sourceStart?:number;fileStart?:number};
/**
 * Notes moved onto the recording's clock. Each copy keeps its file time in `fileStart` so corrections stay tied
 * to the file, and the stretch between a note's start and end is mapped too, so lengths follow the line-up.
 */
export function mapNotes<T extends Timed>(notes:readonly T[],points:readonly SyncPoint[]):T[]{
 if(!points.length)return notes as T[];
 return notes.map(n=>{
  const start=mapTime(points,n.startTime),end=mapTime(points,n.startTime+n.duration);
  const copy:T={...n,fileStart:n.fileStart??n.sourceStart??n.startTime,startTime:start,duration:Math.max(0,end-start)};
  if(n.sourceStart!==undefined)copy.sourceStart=mapTime(points,n.sourceStart);
  return copy;
 });
}
