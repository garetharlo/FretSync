import type {MappedNote} from '../guitar/fretboardMapper';

export const activityStep=.5;
const minVisible=.35;

export function recordingActivity(audio:AudioBuffer){
 const levels:number[]=[],block=Math.round(audio.sampleRate*activityStep);
 const channels=Array.from({length:audio.numberOfChannels},(_,index)=>audio.getChannelData(index));
 for(let start=0;start<audio.length;start+=block){
  const end=Math.min(audio.length,start+block);
  let power=0;
  for(const channel of channels)for(let i=start;i<end;i+=8)power+=channel[i]**2;
  levels.push(Math.sqrt(power/(channels.length*Math.ceil((end-start)/8))));
 }
 const sorted=[...levels].sort((a,b)=>a-b);
 const threshold=Math.max(.0005,(sorted[Math.floor(sorted.length*.9)]??0)*.09);
 return levels.map(level=>level>=threshold);
}

export function leadPlayback(notes:MappedNote[],duration:number,activity:boolean[],start=0,end=duration){
 const sparse=activity.map(()=>false);
 const first=notes[0]?.startTime,last=notes.at(-1);
 const lastEnd=last?last.startTime+last.duration:0;
 const analysed=activity.map((active,bin)=>active&&bin*activityStep<end&&(bin+1)*activityStep>start);
 for(let firstBin=0;firstBin<analysed.length;){
  if(!analysed[firstBin]){firstBin++;continue}
  let endBin=firstBin+1;
  while(analysed[endBin])endBin++;
  for(let bin=firstBin;bin<endBin;bin++){
   const time=(bin+.5)*activityStep;
   const left=Math.max(firstBin*activityStep,time-4,start);
   const right=Math.min(endBin*activityStep,time+4,end);
   const window=right-left;
   if(window<4)continue;
   let onsets=0,covered=0;
   for(const note of notes){
    if(note.startTime>=right)break;
    if(note.startTime>=left)onsets++;
    covered+=Math.max(0,Math.min(right,note.startTime+note.duration)-Math.max(left,note.startTime));
   }
   // A sustained phrase can cover the window with only a few onsets.
   // Pad-only intros and outros keep the regular guitar-free message.
   sparse[bin]=onsets<window*.5&&covered<window*.5&&
    (onsets>0||first===undefined||time>=first&&time<lastEnd);
  }
  firstBin=endBin;
 }
 const shown=notes.filter(note=>!sparse[Math.floor(note.startTime/activityStep)]);
 return {sparse,notes:shown.map((note,index)=>{
  const next=shown[index+1]?.startTime??end;
  const length=Math.min(Math.max(note.duration,minVisible),next-note.startTime,end-note.startTime);
  return {...note,duration:Math.max(0,length),bendDuration:note.duration};
 })};
}
