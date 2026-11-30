export const meters=[2,3,4,6] as const;
export type Meter=typeof meters[number];
export interface BarGrid {bpm:number;beats:Meter;anchor:number}
export interface BarSelection {first:number;count:number}

// Every supported full bar is longer than the A/B engine's minimum.
export const minBarBpm=20,maxBarBpm=400;
// Existing grids store eighth-note pulses in 6/8. Only the displayed unit changes.
const pulsesPerBeat=(beats:Meter)=>beats===6?3:1;
export const barTempo=(grid:BarGrid)=>grid.bpm/pulsesPerBeat(grid.beats);
export const pulseTempo=(bpm:number,beats:Meter)=>bpm*pulsesPerBeat(beats);
export const barTempoText=(grid:BarGrid)=>grid.beats===6?'♩. = '+Number(barTempo(grid).toFixed(2)):barTempo(grid)+' BPM';
export const validBarBpm=(bpm:number,beats:Meter=4)=>Number.isFinite(bpm)&&bpm>=minBarBpm/pulsesPerBeat(beats)&&bpm<=maxBarBpm;
export function validBarGrid(value:unknown):value is BarGrid{
 if(!value||typeof value!=='object')return false;
 const {bpm,beats,anchor}=value as BarGrid;
 return meters.includes(beats)&&validBarBpm(bpm/pulsesPerBeat(beats),beats)&&Number.isFinite(anchor)&&anchor>=0;
}

const epsilon=1e-8;
const beatSeconds=(grid:BarGrid)=>60/grid.bpm;
const barSeconds=(grid:BarGrid)=>grid.beats*beatSeconds(grid);
export const barStart=(grid:BarGrid,bar:number)=>grid.anchor+(bar-1)*barSeconds(grid);
export function barAt(grid:BarGrid,time:number,duration=Infinity):number|null{
 if(time<grid.anchor)return null;
 const offset=(Math.min(time,duration)-grid.anchor)/barSeconds(grid);
 const completed=Math.floor(offset+epsilon);
 return time>=duration?(completed>0?completed:null):1+completed;
}
export function barRange(grid:BarGrid,{first,count}:BarSelection,duration:number):[number,number]|null{
 if(!Number.isSafeInteger(first)||!Number.isSafeInteger(count)||first<1||count<1)return null;
 const start=barStart(grid,first),end=barStart(grid,first+count);
 return end<=duration+epsilon?[start,Math.min(duration,end)]:null;
}

export function loopBars(grid:BarGrid,start:number,end:number):BarSelection|null{
 const first=1+Math.round((start-grid.anchor)/barSeconds(grid));
 const count=Math.round((end-start)/barSeconds(grid));
 if(first<1||count<1)return null;
 return Math.abs(barStart(grid,first)-start)<epsilon&&Math.abs(barStart(grid,first+count)-end)<epsilon?{first,count}:null;
}

export function barMarkers(grid:BarGrid,from:number,to:number,width:number){
 const markers:{time:number;bar:number;downbeat:boolean;label:boolean}[]=[];
 if(width<=0||to<=from)return markers;
 const beat=beatSeconds(grid),beatsPerBar=grid.beats;
 const pixelsPerBeat=width*beat/(to-from);
 const showBeats=pixelsPerBeat>=12;
 // Dense overviews label a subset of bars and avoid painting overlapping lines.
 const barStride=Math.max(1,Math.ceil(3/(pixelsPerBeat*beatsPerBar)));
 const stride=showBeats?1:barStride*beatsPerBar;
 const labelEvery=barStride*Math.max(1,Math.ceil(32/(barStride*pixelsPerBeat*beatsPerBar)));
 const first=Math.max(0,Math.ceil((from-grid.anchor)/(beat*stride)-epsilon))*stride;
 const last=Math.floor((to-grid.anchor)/beat+epsilon);
 for(let index=first;index<=last;index+=stride){
  const bar=Math.floor(index/beatsPerBar)+1,downbeat=index%beatsPerBar===0;
  markers.push({time:grid.anchor+index*beat,bar,downbeat,label:downbeat&&(bar-1)%labelEvery===0});
 }
 return markers;
}
