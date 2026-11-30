import type {NoteEvent} from '../guitar/fretboardMapper';

export function looksBusy(notes:NoteEvent[],duration:number){
 const plausible=notes.filter(note=>note.duration>0&&note.midiPitch>=28).length;
 return plausible>=Math.max(24,duration*12);
}

interface FilterOptions {
 threshold?:number;
 minLength?:number;
 lead?:boolean;
 tuning?:number[];
 limit?:number;
 maxFret?:number;
 floor?:number;
 pluck?:boolean;
}
const strongest=(a:NoteEvent,b:NoteEvent)=>b.velocity-a.velocity||a.startTime-b.startTime||a.midiPitch-b.midiPitch;

export function capNotes(notes:NoteEvent[],limit:number):NoteEvent[]{
 const edges=notes.flatMap(note=>[{time:note.startTime,note,start:true},{time:note.startTime+note.duration,note,start:false}]);
 edges.sort((a,b)=>a.time-b.time||Number(a.start)-Number(b.start));
 const active=new Set<NoteEvent>(),selected=new Map<NoteEvent,number>(),output:NoteEvent[]=[];
 const finish=(note:NoteEvent,first:number,end:number)=>{
  if(end<=first)return;
  if(first===note.startTime&&end===note.startTime+note.duration){output.push(note);return}
  const bends=note.pitchBend;
  const offset=(time:number)=>(time-note.startTime)/note.duration*bends.length;
  output.push({...note,sourceStart:note.sourceStart??note.startTime,startTime:first,duration:end-first,
   pitchBend:bends.slice(Math.floor(offset(first)),Math.ceil(offset(end)))});
 };
 for(let i=0;i<edges.length;){
  const time=edges[i].time;
  do{
   const {note,start}=edges[i++];
   if(start)active.add(note);else active.delete(note);
  }while(edges[i]?.time===time);
  const keep=new Set([...active].sort(strongest).slice(0,limit));
  for(const [note,first] of selected){
   if(!keep.has(note)){finish(note,first,time);selected.delete(note)}
  }
  for(const note of keep)if(!selected.has(note))selected.set(note,time);
 }
 return output.sort((a,b)=>a.startTime-b.startTime||strongest(a,b));
}

export function cleanupNotes(raw:NoteEvent[],options:FilterOptions={}):NoteEvent[]{
 const {threshold=.5,minLength=.06,lead=false,tuning=[40,45,50,55,59,64],limit=lead?1:Infinity,maxFret=22,floor=0,pluck=false}=options;
 const low=Math.max(floor,Math.min(...tuning)),high=Math.max(...tuning)+maxFret;
 const sorted=raw.filter(n=>n.midiPitch>=low&&n.midiPitch<=high&&n.velocity>=threshold&&n.duration>0&&
  (!pluck||!n.attack||n.attack.score>=.26))
  .map(n=>{
   const attack=pluck?n.attack:undefined;
   if(!attack)return {...n,pitchBend:[...n.pitchBend]};
   const time=Math.max(0,Math.min(n.startTime+.10,attack.time));
   return {...n,sourceStart:n.sourceStart??n.startTime,startTime:time,
    duration:Math.max(0,n.duration+n.startTime-time),pitchBend:[...n.pitchBend]};
  }).sort((a,b)=>a.startTime-b.startTime);
 const merged:NoteEvent[]=[],lastByPitch=new Map<number,NoteEvent>();
 for(const n of sorted){
  const prev=lastByPitch.get(n.midiPitch);
  if(prev&&n.startTime-(prev.startTime+prev.duration)<.03){
   prev.duration=Math.max(prev.duration,n.startTime+n.duration-prev.startTime);
   prev.velocity=Math.max(prev.velocity,n.velocity);
   prev.pitchBend.push(...n.pitchBend);
  }else{merged.push(n);lastByPitch.set(n.midiPitch,n)}
 }
 const notes=merged.filter(n=>n.duration>=minLength);
 return Number.isFinite(limit)?capNotes(notes,limit):notes;
}
