/**
 * Reads a Guitar Pro file inside the app. A TypeScript port of fretsync-ceiling/tabs/read_tab.mjs (same alphaTab 1.9.0, same maths), so the
 * parts list, the default guitar part and every note's time, string, fret and technique come out the same as on the laptop.
 * alphaTab is loaded on first use only (a separate chunk); its fonts and sound font are never loaded.
 */
export interface TabPart {index:number;name:string;strings:number;percussion:boolean;tuning:number[];capo:number;notes:number;single:number;beats:number}
export interface TabNoteRaw {start:number;midi:number;string:number;fret:number;technique:string[];bend?:number;pass:number;bar:number;duration:number}
export interface ReadTab {
 file:string;title:string;artist:string;
 track:{index:number;name:string;strings:number;tuning:number[];capo:number};
 tracks:TabPart[];
 tempo_changes:{seconds:number;bpm:number}[];
 total_seconds:number;bars_played:number;bars_in_score:number;
 notes:TabNoteRaw[];
}
/** One part as the sheet lists it (the same shape the laptop server sends). */
export interface TabTrackInfo {index:number;name:string;strings:number;notes:number;drums:boolean;usable:boolean;recommended:boolean}
export class ReadTabError extends Error{constructor(message:string,readonly code:3|4){super(message)}}

type AlphaTab=typeof import('@coderline/alphatab/core');
let loaded:Promise<AlphaTab>|undefined;
const alphaTab=()=>loaded??=import('@coderline/alphatab/core');

/** The part read_tab.mjs picks when none is asked for: a 4 to 7 string guitar-like part with the most single-note beats. */
export function defaultPart(tracks:readonly TabPart[]):TabPart|undefined{
 const guitarLike=tracks.filter(t=>t.strings>=4&&t.strings<=7&&!t.percussion&&!/bass/i.test(t.name)&&t.tuning[t.tuning.length-1]>=38);
 const pool=guitarLike.length?guitarLike:tracks.filter(t=>t.strings&&!t.percussion);
 return [...pool].sort((a,b)=>b.single-a.single)[0];
}

/** The parts list for the sheet, with the same "usable" and "recommended" rules the laptop uses. */
export function trackInfos(tracks:readonly TabPart[]):{tracks:TabTrackInfo[];recommended:number|null}{
 const chosen=defaultPart(tracks)?.index;
 const list=tracks.map(t=>{const usable=t.strings>0&&!t.percussion&&t.notes>0;return {index:t.index,name:t.name,strings:t.strings,notes:t.notes,drums:t.percussion,usable,recommended:t.index===chosen&&usable}});
 return {tracks:list,recommended:list.find(t=>t.recommended)?.index??null};
}

/** `track` is a part number or (part of) a name; left out, the default guitar part is read. */
export async function readTab(bytes:Uint8Array,options:{track?:number|string|null;fileName?:string}={}):Promise<ReadTab>{
 const at=await alphaTab();
 const settings=new at.Settings();
 let score;
 try{score=at.importer.ScoreLoader.loadScoreFromBytes(bytes,settings)}
 catch(error){throw new ReadTabError('Could not read the tab file: '+(error instanceof Error?error.message:String(error)),3)}

 // Tempo map and unrolled bar order via alphaTab's own MIDI generator (every callback but addTempo is ignored).
 const tempos:{tick:number;bpm:number}[]=[];
 const handler=new Proxy({addTempo(tick:number,bpm:number){tempos.push({tick,bpm})}} as Record<string|symbol,unknown>,{get:(target,key)=>key in target?target[key]:()=>{}});
 const generator=new at.midi.MidiFileGenerator(score,settings,handler as never);
 generator.generate();
 tempos.sort((a,b)=>a.tick-b.tick);
 const tmap:{tick:number;bpm:number}[]=[];
 for(const t of tempos){if(tmap.length&&tmap[tmap.length-1].tick===t.tick)tmap[tmap.length-1]=t;else tmap.push(t)}
 if(!tmap.length||tmap[0].tick>0)tmap.unshift({tick:0,bpm:score.tempo||120});
 const TPQ=(at.model.MasterBar as unknown as {QuarterTime?:number}).QuarterTime||960; // ticks per quarter note
 const cum=[0];
 for(let i=1;i<tmap.length;i++)cum[i]=cum[i-1]+(tmap[i].tick-tmap[i-1].tick)/TPQ*60/tmap[i-1].bpm;
 const sec=(tick:number)=>{
  let lo=0,hi=tmap.length-1;
  while(lo<hi){const m=(lo+hi+1)>>1;if(tmap[m].tick<=tick)lo=m;else hi=m-1}
  return cum[lo]+(tick-tmap[lo].tick)/TPQ*60/tmap[lo].bpm;
 };

 const tracks:TabPart[]=score.tracks.flatMap(tr=>{
  const st=tr.staves?.[0];
  if(!st||!st.bars)return []; // an empty or odd track is skipped, not fatal
  let n=0,single=0,beats=0;
  for(const bar of st.bars)for(const v of bar.voices)for(const b of v.beats){
   if(b.notes.length){beats++;n+=b.notes.length;if(b.notes.length===1)single++}
  }
  return [{index:tr.index,name:tr.name,strings:st.isStringed?st.tuning.length:0,percussion:tr.isPercussion,tuning:st.isStringed?st.tuning.slice():[],capo:st.capo,notes:n,single,beats}];
 });

 const wanted=options.track;
 let pick:TabPart|undefined;
 if(wanted!==undefined&&wanted!==null){
  if(typeof wanted==='number'||/^\d+$/.test(String(wanted)))pick=tracks.find(t=>t.index===Number(wanted));
  else{const q=String(wanted).toLowerCase();pick=tracks.find(t=>t.name.toLowerCase()===q)||tracks.find(t=>t.name.toLowerCase().includes(q))}
  if(!pick)throw new ReadTabError("No track matches '"+wanted+"'.",4);
 }else{
  pick=defaultPart(tracks);
  if(!pick)throw new ReadTabError('No guitar-like track found.',4);
 }

 // Walk the unrolled playback order.
 const track=score.tracks.find(t=>t.index===pick.index)!,staff=track.staves[0],nStr=staff.tuning.length;
 const raw:{start:number;end:number;midi:number;string:number;fret:number;technique:string[];bend:number;pass:number;bar:number}[]=[];
 let passes=0;
 const M=at.model;
 for(const mb of generator.tickLookup.masterBars){
  passes++;
  const bar=staff.bars[mb.masterBar.index];
  for(const voice of bar.voices)for(const beat of voice.beats){
   if(!beat.notes.length)continue;
   const startTick=mb.start+beat.playbackStart; // beat.playbackStart is relative to its bar
   const endTick=startTick+beat.playbackDuration;
   for(const n of beat.notes){
    if(!n.isStringed)continue;
    const tech:string[]=[];
    let bend=0;
    if(n.hasBend&&n.bendPoints&&n.bendPoints.length){
     const mx=Math.max(...n.bendPoints.map(p=>p.value)); // alphaTab bend value unit = quarter tone
     bend=Math.round(mx/2*100)/100;
     if(bend>0)tech.push('bend');
    }
    if(n.isHammerPullDestination)tech.push(n.hammerPullOrigin&&n.fret<n.hammerPullOrigin.fret?'pull':'hammer');
    if(n.slideOutType!==M.SlideOutType.None||n.slideInType!==M.SlideInType.None||n.slideOrigin)tech.push('slide');
    if(n.vibrato!==M.VibratoType.None||beat.vibrato!==M.VibratoType.None)tech.push('vibrato');
    if(n.isHarmonic)tech.push('harmonic');
    if(n.isPalmMute)tech.push('palm_mute');
    if(n.isDead)tech.push('dead');
    if(n.isGhost)tech.push('ghost');
    if(n.isTieDestination)tech.push('tie');
    // alphaTab counts note.string from the LOWEST string (1 = lowest pitch); the notes file wants 1 = highest string.
    raw.push({start:startTick,end:endTick,midi:n.realValue,string:nStr-n.string+1,fret:n.fret,technique:tech,bend,pass:passes-1,bar:mb.masterBar.index+1});
   }
  }
 }
 const notes:TabNoteRaw[]=raw.map(r=>{
  const s=sec(r.start),e=sec(r.end);
  const note:TabNoteRaw={start:Math.round(s*1000)/1000,midi:r.midi,string:r.string,fret:r.fret,technique:r.technique,pass:r.pass,bar:r.bar,duration:Math.round(Math.max(0.03,e-s)*1000)/1000};
  if(r.bend)note.bend=r.bend;
  return note;
 });
 notes.sort((a,b)=>a.start-b.start||a.string-b.string);
 const masterBars=generator.tickLookup.masterBars,lastMb=masterBars[masterBars.length-1];
 const total=lastMb?sec(lastMb.end):0;
 return {
  file:(options.fileName??'').replace(/^.*[\\/]/,''),title:score.title,artist:score.artist,
  track:{index:pick.index,name:pick.name,strings:nStr,tuning:staff.tuning.slice(),capo:staff.capo},
  tracks,tempo_changes:tmap.map(t=>({seconds:Math.round(sec(t.tick)*1000)/1000,bpm:t.bpm})),
  total_seconds:Math.round(total*1000)/1000,bars_played:passes,bars_in_score:score.masterBars.length,
  notes
 };
}
