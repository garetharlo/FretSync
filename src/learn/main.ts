import {en,learnCopy,songCopy} from '../content/en';
import {settingsStore} from '../app/settingsStore';
import {openTuning,soundingTuning} from '../app/settings';
import {claimAudioStorageNotice,rememberSong,updateSong,getRecord,type SongRecord,type PracticePatch} from '../storage/database';
import {findKeptByAudio,getKept,keepPicked,keptSizeText,keptUsage,listKept,NotEnoughSpace,pickedTitle,removeKept,saveKeptTiming,touchKept,type KeptSong} from '../storage/keptSongs';
import {audioRuntime} from '../audio/runtime';
import {normalizeLoop} from '../ui/loopRegion';
import {Player} from '../audio/player';
import {Transcriber} from '../audio/transcriber';
import {pluckEvidence} from '../audio/pluckEvidence';
import {filtersForDetail,looksBusy,planNotes,quietAt,resultLine,type NoteMode} from './notePlan';
import type {TrainerState} from '../audio/trainer';
import {saveCompletedPass} from '../audio/practiceProgress';
import {getCached,noteKey,saveCached,type Saved} from '../audio/cache';
import {isNotesFileName,preparedMismatch,preparedResultLine,preparedWarning,readPreparedFile,type PreparedFile,type PreparedMeta} from './preparedNotes';
import {clusters,candidates,TUNINGS,MappedNote,NoteEvent,Position,noteName} from '../guitar/fretboardMapper';
import {FretboardCanvas,type NeckView} from '../ui/fretboardCanvas';
import {WaveformCanvas} from '../ui/waveformCanvas';
import {TabLaneCanvas} from '../ui/tabLaneCanvas';
import {laneNotes,nextNote,ZOOM_STEPS,type LaneNote} from './tabLane';
import {addPoint,cleanPoints,mapNotes,nudgePoints,NUDGE_BIG,NUDGE_STEP,removePoint,timingSummary,type SyncPoint} from './timing';
import {SongImport,SongImportError} from './songImport';
import {SongSelection} from './songSelection';
import {mayTakeTabTuning,setupForTab,tabPositionsFit} from './tabTuning';
import {SongBars} from './bars';
import {AddTab} from './addTab';
import {barTempoText} from '../audio/barGrid';
import {audioType,entryKey,keptRows,songLength,type KeptInfo} from './library';
import {activityStep,leadPlayback,recordingActivity} from './leadPlayback';
const $=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
// Songs are picked on this device and kept here.
const input=(id:string)=>$<HTMLInputElement>(id),value=(id:string)=>Number(input(id).value);
const player=new Player(),transcriber=new Transcriber(),fret=new FretboardCanvas($<HTMLCanvasElement>('fretboard'),$('fret-numbers')),wave=new WaveformCanvas($<HTMLCanvasElement>('wave')),lane=new TabLaneCanvas($<HTMLCanvasElement>('tab-canvas'));
const songImport=new SongImport(),selection=new SongSelection(settingsStore);
export const editSongSettings=selection.edit.bind(selection);
export function addOrChoose(){const target=document.querySelector<HTMLButtonElement>('[data-add-song]:not([hidden])')||document.querySelector<HTMLButtonElement>('#choose-recording:not([hidden])')||document.querySelector<HTMLButtonElement>('#choose-next-recording:not([hidden])');target?.click()}
export const hasLoadedSong=()=>!!selection.hash;
export const activeSong=()=>selection.identity;
let raw:NoteEvent[]=[],mapped:MappedNote[]=[],groups:MappedNote[][]=[],stepMode=false,stepIndex=0,fixes:Record<string,Position|'deleted'>={},selectedKey='',trainer:TrainerState|null=null,busy=false,hasResult=false;
let reconnectHash='';
let audioOffer:SongRecord|null=null,audioNoticeShown=false;
let mixed=false;
let prepared:PreparedMeta|undefined,currentFile:File|undefined;
// Lining the prepared tab up with the recording: the owner's own points win over a timing saved in the notes file.
let userTiming:{points:[number,number][]}|undefined,timingHistory:SyncPoint[][]=[];
let tabNotes:LaneNote[]=[];
// The notes file of the song that is kept on this device, so its timing can be written into it.
let libraryNotes='';
// A recording opened with no tab yet: no notes are found automatically.
let noTab=false;
const timingPoints=():SyncPoint[]=>cleanPoints(userTiming?.points??prepared?.timing).points;
let activity:boolean[]=[],sparse:boolean[]=[];
let hasTabNotes=false;
/** The lane shows when there are prepared notes and the recording is loaded; the song list then moves below the fretboard so lane and neck fit on a laptop screen. */
function paintLane(){
 const show=hasTabNotes&&!!player.buffer;
 if($('tab-lane').hidden===show)$('tab-lane').hidden=!show;
 $('song-ready').classList.toggle('has-lane',show);
}
const noteMode=()=>$<HTMLSelectElement>('note-mode');
const songTitle=(name:string)=>name.replace(/\.(mp3|wav|flac|ogg|m4a|aac|opus)$/i,'').replace(/[_]+/g,' ').trim()||name;
function syncNoteView(){paintMeta();
 const mode=noteMode().value;
 for(const button of Array.from(document.querySelectorAll<HTMLButtonElement>('#note-view [data-note-mode]')))button.setAttribute('aria-pressed',String(button.dataset.noteMode===mode));
}
for(const button of Array.from(document.querySelectorAll<HTMLButtonElement>('#note-view [data-note-mode]')))button.onclick=()=>{
 noteMode().value=button.dataset.noteMode!;
 noteMode().dispatchEvent(new Event('input'));
};
let reading='';
function showReading(view:NeckView,quiet:boolean){
 const first=view.now.find(n=>n.position);
 const placed=view.now.filter(n=>n.position);
 const describe=(n:MappedNote)=>n.position!.fret===0?'Open string '+(6-n.position!.string):'String '+(6-n.position!.string)+', fret '+(n.position!.fret+(settingsStore.value.absoluteFrets?settingsStore.value.capo:0));
 // Prepared notes can hold double-stops and chords: name every sounding note, highest first.
 const together=prepared&&!quiet&&placed.length>1?[...placed].sort((a,b)=>b.midiPitch-a.midiPitch):null;
 const where=!first||quiet?'':together?together.map(describe).join('; '):describe(first);
 const more=together?0:placed.length-1;
 const name=together?together.map(n=>noteName(n.midiPitch)).join(' + '):first&&!quiet?noteName(first.midiPitch):'';
 const next=view.next?.position&&!quiet?noteName(view.next.midiPitch):'';
 const label=stepMode?'Selected':view.held?'Last':'Now';
 const signature=[name,where,more,next,label,view.held,quiet].join('|');
 if(signature===reading)return;
 reading=signature;
 $('now-note').textContent=name||' ';
 $('now-note').classList.toggle('held',view.held);
 $('now-note').classList.toggle('multi',!!together);
 $('now-label').textContent=label;
 $('now-where').textContent=where?where+(more>0?', and '+more+' more '+(more===1?'note':'notes'):''):'';
 $('then-note').textContent=next;
 $('then-read').hidden=!next;
}
const studio=document.querySelector<HTMLElement>('.studio')!;
new MutationObserver(()=>{$('more-source-line').textContent=$('song-result').textContent})?.observe($('song-result'),{childList:true,characterData:true,subtree:true});
function setMore(open:boolean,restoreFocus=true){
 const sheet=$('more-sheet');
 if(sheet.hidden!==open)return;
 sheet.hidden=!open;$('more-scrim').hidden=!open;
 $('more-open').setAttribute('aria-expanded',String(open));
 document.body.classList.toggle('more-open',open);
 if(open){if(!$('songs-panel').hidden)setSongsPanel(false,false);closePracticeSheet(false);$('more-close').focus({preventScroll:true})}
 else if(restoreFocus)$('more-open').focus({preventScroll:true});
}
$('more-open').onclick=()=>setMore($('more-sheet').hidden);
$('more-close').onclick=()=>setMore(false);
$('more-scrim').onclick=()=>setMore(false);
$('more-sheet').addEventListener('keydown',event=>{if(event.key==='Escape'){event.stopPropagation();setMore(false)}});
$('more-sheet').addEventListener('click',event=>{if((event.target as HTMLElement).closest('#add-song-open,#timing-toggle,#practice-open,#choose-next-recording,#choose-another-song,#step'))setMore(false,false)});
$('timing-close').onclick=()=>$('timing-toggle').click();
function paintMeta(){const mode=noteMode().selectedOptions[0]?.textContent||'';$('header-meta').textContent=mode+(settingsStore.value.tuningName!=='Standard'?' · '+settingsStore.value.tuningName+' tuning':'')}
function openPracticeSheet(){
 if(!$('songs-panel').hidden)setSongsPanel(false,false);
 setMore(false,false);
 const sheet=$('practice-settings');
 sheet.hidden=false;
 $('practice-open').setAttribute('aria-expanded','true');
 document.body.classList.add('sheet-open');
 if(matchMedia('(max-width:760px) and (orientation:portrait)').matches)window.scrollTo(0,0);
 $('practice-close').focus({preventScroll:true});
}
function closePracticeSheet(restoreFocus=true){
 const sheet=$('practice-settings');
 if(sheet.hidden)return;
 sheet.hidden=true;
 $('practice-open').setAttribute('aria-expanded','false');
 document.body.classList.remove('sheet-open');
 if(restoreFocus)$('more-open').focus({preventScroll:true});
}
function setSongsPanel(open:boolean,restoreFocus=true){
 const panel=$('songs-panel');
 if(panel.hidden!==open)return;
 if(open)setMore(false,false);
 panel.hidden=!open;
 $('songs-open').setAttribute('aria-expanded',String(open));
 document.body.classList.toggle('songs-open',open);
 if(open){closePracticeSheet(false);$('songs-close').focus({preventScroll:true})}
 else if(restoreFocus)$('songs-open').focus({preventScroll:true});
}
$('songs-open').onclick=()=>setSongsPanel($('songs-panel').hidden);
$('songs-close').onclick=()=>setSongsPanel(false);
$('songs-choose').onclick=()=>{setSongsPanel(false,false);$('choose-next-recording').click()};
$('songs-panel').addEventListener('keydown',event=>{if(event.key==='Escape'){event.stopPropagation();setSongsPanel(false)}});
$('songs-panel').addEventListener('click',event=>{if((event.target as HTMLElement).closest('[data-library-song],a'))setSongsPanel(false,false)});
$('practice-open').onclick=()=>{if($('practice-settings').hidden)openPracticeSheet();else closePracticeSheet()};
$('practice-close').onclick=()=>closePracticeSheet();
$('practice-settings').addEventListener('keydown',event=>{if(event.key==='Escape'){event.stopPropagation();closePracticeSheet()}});
const nudgeSpeed=(delta:number)=>{
 const control=input('speed'),next=Math.max(Number(control.min),Math.min(Number(control.max),value('speed')+delta));
 if(next===value('speed'))return;
 control.value=String(next);
 control.dispatchEvent(new Event('input'));
};
if(typeof ResizeObserver!=='undefined')new ResizeObserver(()=>{const main=$('song-bar'),height=main.offsetHeight;if(height)$('song-ready').style.setProperty('--song-bar-h',height+'px')}).observe($('song-bar'));
$('slower').onclick=()=>nudgeSpeed(-5);
$('faster').onclick=()=>nudgeSpeed(5);
function status(message:string){
 const notice=$('song-notice');
 notice.textContent=message;
 notice.hidden=!message;
 $('song-recheck-error').hidden=!message.startsWith(songCopy.searchError);
}
const technicalStatus=(message:string)=>$('status').textContent=message;
function paintSongState(){
 const hasSong=!!selection.hash;
 const hasAudio=!!player.buffer;
 $('song-empty').hidden=busy||hasSong;
 $('song-ready').hidden=busy||!hasSong;
 $('analysis').hidden=!busy;
 $('song-audio').hidden=!hasAudio;
 $('song-trainer').hidden=!hasAudio;
 $('play').hidden=!hasAudio;
 $('song-bar').classList.toggle('no-audio',!hasAudio);
 $('song-ready').classList.toggle('no-audio',!hasAudio);
 $('choose-next-recording').textContent=hasSong&&!hasAudio?'Reconnect the original recording':'Choose a recording';
 $('choose-next-recording').classList.toggle('primary',!hasAudio);
 $('choose-another-song').hidden=!hasSong||hasAudio;
 if(!hasSong){closePracticeSheet(false);if($('filename').textContent!=='No song loaded')$('filename').textContent='No song loaded';$('filemeta').textContent='';$('header-meta').textContent=''}else paintMeta();
 studio.dataset.songState=busy?'busy':hasSong?(hasAudio?'ready':'silent'):'empty';
}

const tuning=()=>soundingTuning({...settingsStore.value,tuningName:$<HTMLSelectElement>('tuning').value});
const fmt=(t:number)=>`${Math.floor(t/60)}:${(t%60).toFixed(1).padStart(4,'0')}`;
const clockFmt=(t:number)=>`${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,'0')}`;
for(const id of ['recheck','song-recheck-error'])$(id).onclick=()=>{
 if(busy){status(learnCopy.m007);return}
 transcriber.recheck();
 status(learnCopy.m008);
 if(id==='song-recheck-error')$(selection.hash?'choose-next-recording':'choose-recording').focus();
};
$('testtrack').onclick=()=>void loadDemo();
let loopSaveTimer:ReturnType<typeof setTimeout>|undefined;
const pendingSongSaves=new Set<Promise<void>>();
let pendingPractice:PracticePatch|undefined,practiceRevision=0;
const currentLoop=()=>({start:player.loopStart,end:player.loopEnd});
// Plain read-out: nothing when the loop is the whole song, otherwise "Loop 1:12 to 1:40" (start rounded down, end rounded up).
function loopReadout(){
 if(!selection.hash)return;
 const length=player.buffer?.duration||wave.durationOverride||0;
 const whole=player.loopStart<=0.005&&(!length||player.loopEnd>=length-0.05);
 const at=(t:number)=>clockFmt(t);
 $('loopreadout').textContent=whole?'':'Loop '+at(Math.floor(player.loopStart))+' to '+at(Math.ceil(player.loopEnd));
}
function schedulePracticeSave(patch:PracticePatch){
 practiceRevision++;
 pendingPractice={...pendingPractice,...patch};
 clearTimeout(loopSaveTimer);
 loopSaveTimer=setTimeout(()=>void flushLoop(),200);
}
function setLoop(a:number,b:number,manual=true){
 if(!player.buffer)return;
 const [start,end]=normalizeLoop(a,b,player.buffer.duration);
 player.loopStart=wave.start=start;
 player.loopEnd=wave.end=end;
 player.settings();
 loopReadout();
 if(manual){bars.manualLoop();schedulePracticeSave({loop:currentLoop()})}
}
const bars=new SongBars({
 time:()=>player.time,
 duration:()=>player.buffer?.duration??wave.durationOverride,
 playing:()=>player.playing,
 rate:()=>player.rate,
 setGrid:grid=>{
  player.bars=wave.bars=grid;
  $('bars-count-tempo').hidden=!grid;
  $('bars-count-tempo').textContent=grid?barTempoText(grid)+', '+grid.beats+' clicks':'';
  $('song-count-tempo').hidden=$('tap').hidden=!!grid;
  player.settings();
 },
 applyLoop:([start,end],seek)=>{
  if(seek){player.loop=true;$('loop').setAttribute('aria-pressed','true')}
  setLoop(start,end,false);
  if(seek){player.seek(start);wave.followLoop()}
  schedulePracticeSave({loop:currentLoop()});
 },
 setMode:mode=>{
  wave.mode=mode;
  $('wave').setAttribute('aria-description',mode==='anchor'?'Tap to place bar 1. Arrow keys move the playhead.':
   mode==='select'?'Tap or drag to select bars. Arrow keys move the playhead.':'Arrow keys move the playhead.');
 },
 save:()=>schedulePracticeSave({bars:bars.value})
});
$('seta').onclick=()=>setLoop(player.time,player.loopEnd);
$('setb').onclick=()=>setLoop(player.loopStart,player.time);
$('zoomloop').onclick=()=>wave.zoomToLoop();$('wholetrack').onclick=()=>wave.showWholeTrack();
$('clearloop').onclick=()=>{setLoop(0,player.buffer?.duration||0);wave.showWholeTrack()};
for(const [id,point,delta] of [['aminus','a',-.05],['aplus','a',.05],['bminus','b',-.05],['bplus','b',.05]] as const)$(id).onclick=()=>{const min=Math.min(.25,player.buffer?.duration||.25);if(point==='a')setLoop(Math.max(0,Math.min(player.loopEnd-min,player.loopStart+delta)),player.loopEnd);else setLoop(player.loopStart,Math.min(player.buffer?.duration||0,Math.max(player.loopStart+min,player.loopEnd+delta)))};
$('trainstatus').textContent=learnCopy.m011;
function displaySpeed(speed:number){input('speed').value=String(Math.round(speed));$('speedvalue').textContent=learnCopy.m012(Math.round(speed));input('speed').setAttribute('aria-valuetext',learnCopy.m012(Math.round(speed)))}
function updateTrainer(){
 $('reject-pass').hidden=!trainer;
 if(!trainer){$('progress').style.width='0%';return}
 const next=Math.min(trainer.target,trainer.speed+trainer.increment);
 $('trainstatus').textContent=learnCopy.m013(trainer.speed,trainer.passes,trainer.loopsPerStep,trainer.rejected?'pass rejected':`next ${next}%`);
 $('progress').style.width=`${Math.min(100,(trainer.speed-value('start'))/Math.max(1,trainer.target-value('start'))*100)}%`;
}
function rejectPass(){
 if(!trainer||!player.playing||trainer.rejected)return;
 trainer.rejected=true;
 player.rejectPass();
 updateTrainer();
}
$('reject-pass').onclick=rejectPass;
player.onLoop=(event,current)=>{
 if(event.clean&&!settingsStore.sessionOnly)void saveCompletedPass(event).catch(()=>{
  if(selection.hash===event.hash)status(learnCopy.m016);
 });
 if(current&&trainer&&event.trainer){
  trainer=event.trainer;
  displaySpeed(trainer.speed);
  updateTrainer();
 }
};
player.onTrainer=state=>{
 if(!trainer||(trainer.passes===state.passes&&trainer.rejected===state.rejected&&trainer.speed===state.speed))return;
 trainer=state;
 displaySpeed(trainer.speed);
 updateTrainer();
};
function replan(){
 const mode=noteMode().value as NoteMode;
 const filters={threshold:value('confidence')/100,minLength:value('minlength')/1000};
 const filePositions=tabPositionsFit(prepared,openTuning({...settingsStore.value,tuningName:$<HTMLSelectElement>('tuning').value}),settingsStore.value.capo);
 const plan=planNotes({notes:raw,fixes,...(prepared?{prepared}:{})},
  mixed,mode,filters,tuning(),$<HTMLSelectElement>('zone').value,22-settingsStore.value.capo,false,filePositions);
 const duration=player.buffer?.duration??wave.durationOverride;
 const line=mode==='lead'&&!prepared?leadPlayback(plan.notes,duration,activity):null;
 mapped=line?.notes??plan.notes;
 // The tab is shown on the recording's clock; the notes file's own times stay underneath.
 if(prepared)mapped=mapNotes(mapped,timingPoints());
 sparse=line?.sparse??[];
 wave.notes=mapped;
 groups=clusters(mapped);
 stepIndex=Math.min(stepIndex,Math.max(0,groups.length-1));
 syncNoteView();
 $('notecount').textContent=learnCopy.m014(mapped.length);
 const detected=raw.length;
 $('song-result').textContent=prepared?preparedResultLine(mapped.length,raw.length,prepared.covers,mode==='everything'):
  resultLine(mixed,mapped.length,detected,mode==='everything');
 $('detail').textContent=learnCopy.m015(detected,mapped.length);
 $('confidencevalue').textContent=learnCopy.m029(value('confidence'));
 $('minvalue').textContent=learnCopy.m030(value('minlength'));
 input('confidence').disabled=input('minlength').disabled=!!prepared;
 // The scrolling tab lane is for prepared notes only; the app's own note finding keeps the old view.
 const laneOn=!!prepared;
 tabNotes=laneOn?laneNotes(mapped,settingsStore.value.absoluteFrets?settingsStore.value.capo:0):[];
 lane.set(tabNotes);
 const points=timingPoints();
 lane.markers=laneOn&&!nudgeOnly(points)?points.map(p=>({time:p[1],label:''})):[];
 lane.unconfirmed=laneOn?prepared?.unconfirmed??[]:[];
 paintTiming();
 fret.emphasiseNext=laneOn;
 hasTabNotes=tabNotes.length>0;
 paintLane();
 $('notes-left-out').hidden=!plan.dropped;
 $('notes-left-out').textContent=plan.dropped+' '+(plan.dropped===1?'note':'notes')+' left out: more than a hand can play';
}
function applyDetail(){
 const detail=value('song-detail'),settings=filtersForDetail(mixed,detail);
 input('confidence').value=String(settings.threshold*100);
 input('minlength').value=String(settings.minLength*1000);
 noteMode().value=settings.mode;
 input('song-detail').setAttribute('aria-valuetext',detail===0?'Fewer, surer notes':detail===100?'Everything':detail+'% detail');
}
let detailFrame=0;
input('song-detail').oninput=()=>{
 applyDetail();
 if(!detailFrame)detailFrame=requestAnimationFrame(()=>{detailFrame=0;replan()});
};
function reflectPractice(saved:Saved){
 if(JSON.stringify(userTiming??null)!==JSON.stringify(saved.timing??null)){userTiming=saved.timing;replan()}
 if(JSON.stringify(fixes)!==JSON.stringify(saved.fixes)){fixes=saved.fixes;replan()}
 const {start,end}=saved.loop??{start:0,end:player.buffer?.duration??wave.durationOverride};
 const loopChanged=start!==player.loopStart||end!==player.loopEnd;
 if(loopChanged){
  if(player.buffer)setLoop(start,end,false);
  else{player.loopStart=wave.start=start;player.loopEnd=wave.end=end;loopReadout()}
 }
 if(loopChanged||JSON.stringify(bars.value)!==JSON.stringify(saved.bars??null)){
  bars.restore(saved.bars,player.loopStart,player.loopEnd);
 }
}
function trackWrite(saving:Promise<void>){
 pendingSongSaves.add(saving);
 void saving.finally(()=>pendingSongSaves.delete(saving));
 return saving;
}
async function offerAudioStorage(song:SongRecord){
 if(audioNoticeShown||selection.hash!==song.hash)return;
 if(!await claimAudioStorageNotice().catch(()=>true))return;
 if(selection.hash!==song.hash)return;
 audioNoticeShown=true;
 audioOffer=song;
 input('keep-audio-now').checked=false;
 $('keep-audio-status').textContent='';
 $('keep-audio-offer').hidden=false;
}
input('keep-audio-now').onchange=()=>{
 const song=audioOffer,control=input('keep-audio-now');
 if(!song)return;
 const keep=control.checked;
 control.disabled=true;
 const saving=(async()=>{
  try{
   await settingsStore.set({keepAudio:keep});
   if(keep){
    await rememberSong(song,undefined,true);
    if(audioOffer===song)$('keep-audio-status').textContent='Audio saved for this song.';
   }else if(audioOffer===song)$('keep-audio-status').textContent='Future songs will ask for the original file.';
  }catch{
   if(audioOffer===song)$('keep-audio-status').textContent='Could not save this audio. Keep the original file.';
  }finally{control.disabled=false}
 })();
 trackWrite(saving);
};
function persist(patch:PracticePatch){
 const hash=selection.hash;
 if(!hash||!hasResult||settingsStore.sessionOnly)return;
 const revision=practiceRevision;
 return trackWrite(updateSong(hash,{},patch).then(saved=>{
  if(saved&&!busy&&selection.hash===hash&&revision===practiceRevision&&!pendingPractice)reflectPractice(saved);
 }).catch(()=>{if(selection.hash===hash)status(learnCopy.m016)}));
}
function saveFix(key:string,fix:Position|'deleted'){
 fixes={...fixes,[key]:fix};
 replan();
 practiceRevision++;
 void persist({fixes:{[key]:fix}});
}
function flushLoop(){
 if(loopSaveTimer===undefined)return;
 clearTimeout(loopSaveTimer);
 loopSaveTimer=undefined;
 const patch=pendingPractice;
 pendingPractice=undefined;
 if(patch)return persist(patch);
}
function step(delta:number){
 if(!groups.length)return;
 const entering=!stepMode;
 if(entering)setMode(true);
 const index=Math.max(0,Math.min(groups.length-1,stepIndex+delta));
 if(!entering&&delta&&index===stepIndex)return;
 stepIndex=index;
 const group=groups[index];
 selectedKey=noteKey(group[0]);
 player.seek(group[0].startTime);
 player.audition(group.map(n=>n.midiPitch));
 updateStepControls();
 if(document.activeElement===$('next')&&index===groups.length-1)$('prev').focus({preventScroll:true});
 if(document.activeElement===$('prev')&&index===0)$('next').focus({preventScroll:true});
}
function setMode(steps:boolean){
 const entering=steps&&!stepMode;
 if(!steps&&stepMode)player.audition([]);
 stepMode=steps;
 $('song-ready').classList.toggle('stepping',steps);
 if(entering){
  player.pause();
  const index=groups.findIndex(group=>group[0].startTime>=player.time-.05);
  stepIndex=index<0?Math.max(0,groups.length-1):index;
  $('song-fretboard').focus({preventScroll:true});
  window.scrollTo(0,0);
 }
 $('song-step-actions').hidden=!steps;
 $('step').setAttribute('aria-pressed',String(steps));
}
function finishImport(){
 const wasCancel=document.activeElement===$('cancel');
 busy=false;
 paintSongState();
 if(wasCancel&&!$('song').hidden)$(player.buffer?'play':selection.hash?'choose-next-recording':'choose-recording').focus({preventScroll:true});
}

function showAnalysis(label:string,value?:number){
 $('analysislabel').textContent=label;
 const bar=$<HTMLProgressElement>('analysisprogress');
 if(value===undefined)bar.removeAttribute('value');else bar.value=value;
}

async function readSaved<T>(get:()=>Promise<T>):Promise<T>{
 try{return await get()}catch{
  try{return await get()}catch{
   throw new SongImportError('Could not read your saved song. Try again. Your saved work is still in the library.');
  }
 }
}

function showAnalysisFile(name?:string|null){
 const file=$('analysis-file');
 file.textContent=name??'';
 file.hidden=!name;
}
/** Keep the recording (and its notes file, if any) on the device once it has opened. */
interface KeepPlan {notesName:string|null;notesText:string|null}
interface OpenOptions {prepared?:PreparedFile;fresh?:boolean;libraryNotes?:string;bare?:boolean;title?:string;keep?:KeepPlan;
 /** A tab file the owner just added: its tuning and capo always become the song's. */
 takeTabTuning?:boolean}
function openRecording(read:()=>Promise<{file?:File;song?:SongRecord}>,name?:string,options:OpenOptions={}){
 const loadStarted=performance.now();
 addTab.forget();
 void flushLoop();
 transcriber.cancel();
 player.pause();
 busy=true;
 paintSongState();
 status('');
 showAnalysisFile(name);
 showAnalysis('Reading the file…');
 if(!$('song').hidden)$('cancel').focus({preventScroll:true});
 technicalStatus(learnCopy.m020);
 return songImport.run(async isCurrent=>{
  await Promise.all(pendingSongSaves);
  if(!isCurrent())return;
  const {file,song}=await read();
  if(!isCurrent())return;
  showAnalysisFile(file?.name??song?.name??name);
  if(!file){
   if(!song)throw new SongImportError(songCopy.missingEntry);
   const kept=await readSaved(()=>getCached(song.hash));
   if(options.prepared){
    const tabSetup=tabSetupFor(options.prepared,song,options.takeTabTuning);
    return {song:{...song,...tabSetup,lastOpened:Date.now()},saved:preparedSaved(options.prepared,kept),cached:false,replace:true,firstSave:false,tabSetup};
   }
   return {song:{...song,lastOpened:Date.now()},saved:kept,cached:true,replace:false,firstSave:false};
  }
  const decoded=await songImport.readFile(isCurrent,async()=>{
   showAnalysis('Reading the file…');
   const bytes=await file.arrayBuffer();
   if(!isCurrent())return;
   const digest=await crypto.subtle.digest('SHA-256',bytes);
   if(!isCurrent())return;
   const hash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
   if(song&&song.hash!==hash)throw new SongImportError(songCopy.wrongRecording);
   try{return {hash,audio:await player.context.decodeAudioData(bytes)}}catch{
    throw new SongImportError(songCopy.unsupported(file.name.split('.').pop()||'unknown'));
   }
  },()=>showAnalysis('Finishing the previous file…'));
  if(!decoded||!isCurrent())return;
  const {hash,audio}=decoded;
  const [existing,cached]=settingsStore.sessionOnly?[song,undefined] as const:await Promise.all([
   song??readSaved(()=>getRecord<SongRecord>('songs',hash)),readSaved(()=>getCached(hash))
  ]);
  if(!isCurrent())return;
  const installAudio=await player.prepare(audio);
  if(!isCurrent())return;
  const analyse=!options.prepared&&!options.bare&&(options.fresh||!cached);
  if(analyse)showAnalysis('Loading the pitch model…');
  // A tab file just added was lined up afresh, so timing tapped on an earlier tab does not carry over.
  const saved:Saved=options.prepared?preparedSaved(options.prepared,cached&&options.takeTabTuning?{...cached,timing:undefined}:cached):!analyse&&cached?cached:options.bare?{notes:[],fixes:{},mix:false}:{...(cached?.loop?{loop:cached.loop}:{}),...(cached?.bars?{bars:cached.bars}:{}),notes:await transcriber.analyze(audio,p=>{
   if(!isCurrent())return;
   if(p>0){
    const percent=Math.round(p*100);
    showAnalysis('Finding the notes…'+(percent?' '+percent+'%':''),p);
   }
  },(backend,phase)=>{
   if(isCurrent()){
    showAnalysis(phase==='notes'?'Finding the notes…':'Loading the pitch model…');
    technicalStatus(learnCopy.m024(phase==='probe'?'Checking speed-up':phase==='run'?'Loading model':'Transcribing',backend.toUpperCase()));
   }
  }),fixes:{},mix:transcriber.mix};
  if(!isCurrent())return;
  const now=Date.now();
  const {tuningName,capo,customTuning}=settingsStore.value;
  const recording:SongRecord={
   hash,createdAt:now,tuningName,capo,customTuning,notes:'',...existing,
   name:file.name,type:file.type,size:file.size,duration:audio.duration,lastOpened:now,audio:file
  };
  if(!existing)recording.tuningChosen=false;
  // A tab that says its tuning sets the song's tuning, unless the owner already picked one for this song.
  const tabSetup=options.prepared?tabSetupFor(options.prepared,existing,options.takeTabTuning):undefined;
  if(tabSetup)Object.assign(recording,tabSetup);
  const replace=!!cached&&saved!==cached;
  return {song:recording,saved,cached:!!cached&&!replace,replace,audio,installAudio,firstSave:!existing,file,bare:!!options.bare&&!cached,tabSetup};
 },opened=>{
  if(!opened)return;
  const {song,saved,cached,replace,audio,installAudio,firstSave,file,bare,tabSetup}=opened;
  audioOffer=null;
  $('keep-audio-offer').hidden=true;
  practiceRevision++;
  if(installAudio)installAudio(song.hash);else player.clear(song.duration);
  player.loopStart=wave.start=0;
  player.loopEnd=wave.end=song.duration;
  wave.buffer=audio??null;
  activity=audio?recordingActivity(audio):[];
  wave.durationOverride=audio?0:song.duration;
  wave.showWholeTrack();
  raw=saved?.notes??[];
  prepared=saved?.prepared;
  userTiming=saved?.timing;timingHistory=[];
  libraryNotes=options.libraryNotes??'';
  noTab=!!bare&&!prepared&&!raw.length;
  paintNoTab();
  currentFile=audio?file:undefined;
  paintLibrary(); // the open song loses its Remove button
  mixed=!prepared&&(saved?.mix===true||looksBusy(raw,song.duration));
  paintPrepared(song.duration);
  if(audio&&mixed&&saved?.mix!==true){
   const samples=audio.getChannelData(0);
   raw=raw.map(note=>note.velocity>=.45&&note.midiPitch>=40?{...note,attack:pluckEvidence(samples,audio.sampleRate,note)}:note);
  }
  input('song-detail').value='50';
  applyDetail();
  fixes=saved?.fixes??{};
  hasResult=!!saved&&!noTab;
  setMode(false);
  stepIndex=0;
  selectedKey='';
  trainer=null;
  $('trainer').classList.remove('active');
  $('trainer').textContent=learnCopy.m017;
  $('trainstatus').textContent=learnCopy.m011;
  updateTrainer();
  $('filename').textContent=prepared?.title||options.title||(song.name?songTitle(song.name):en.home.unnamed);
  $('filemeta').textContent=audio?'':en.home.missing;
  $('duration').textContent=clockFmt(song.duration);
  selection.activate(song);
  if(saved?.loop&&audio)setLoop(saved.loop.start,saved.loop.end,false);
  else if(saved?.loop){
   player.loopStart=wave.start=saved.loop.start;
   player.loopEnd=wave.end=saved.loop.end;
  }
  $<HTMLDetailsElement>('song-bars').open=false;
  bars.restore(saved?.bars,player.loopStart,player.loopEnd);
  loopReadout();
  window.dispatchEvent(new Event('fretsync:active-song'));
  const elapsed=((performance.now()-loadStarted)/1000).toFixed(2);
  status(!audio?songCopy.missing:'');
  technicalStatus(!audio?songCopy.missing:prepared?'Prepared notes loaded from a notes file in '+elapsed+' s.':cached?learnCopy.m021(elapsed):
   learnCopy.m025(transcriber.backend.toUpperCase(),(transcriber.elapsedMs/1000).toFixed(2),elapsed));
  if(options.keep&&file){
   const plan=options.keep;
   trackWrite(keepPicked({audio:file,audioName:file.name,audioType:file.type||audioType(file.name),notesName:plan.notesName,notesText:plan.notesText,notesTitle:prepared?.title,duration:song.duration})
    .then(()=>refreshKept()).then(()=>paintLibrary())
    .catch(error=>{if(selection.hash===song.hash)status(error instanceof NotEnoughSpace?songCopy.appNoSpace:songCopy.appNotKept)}));
  }
  if(!settingsStore.sessionOnly){
   const keepAudio=settingsStore.value.keepAudio;
   const initial=cached||replace||noTab?undefined:saved;
   const saving=rememberSong(song,initial,keepAudio).catch(error=>{
    if(keepAudio){
     window.dispatchEvent(new CustomEvent('fretsync:notice',{detail:en.backup.quota}));
     return rememberSong(song,initial,false);
    }
    throw error;
   }).then(()=>{if(tabSetup)return updateSong(song.hash,tabSetup)}).then(()=>{if(replace&&saved)return saveCached(song.hash,saved)}).then(()=>{
    if(firstSave&&audio&&!keepAudio)return offerAudioStorage(song);
   }).catch(()=>{if(selection.hash===song.hash)status(learnCopy.m016)});
   trackWrite(saving);
  }
 },status,()=>!!selection.hash,finishImport);
}
const openWithoutTab=(file:File,title:string,keep?:KeepPlan)=>openRecording(async()=>({file}),file.name,{bare:true,title,...(keep?{keep}:{})});
export function loadFile(file:File,notes?:PreparedFile,libraryNotes?:string,keep?:KeepPlan){return openRecording(async()=>({file}),file.name,{prepared:notes,...(libraryNotes?{libraryNotes}:{}),...(keep?{keep}:{})})}
function tabSetupFor(notes:PreparedFile,song:SongRecord|undefined,take=false){
 const setup=take||mayTakeTabTuning(song)?setupForTab(notes.meta,song?.customTuning??settingsStore.value.customTuning):null;
 return setup?{...setup,tuningChosen:false}:undefined;
}
function preparedSaved(notes:PreparedFile,kept?:Saved):Saved{
 // The song keeps its loop and bars; corrections belonged to the old notes, so they start again.
 // The owner's own line-up is kept when these are the same notes again (opened from the library once more).
 const same=!!kept?.timing&&kept.prepared?.title===notes.meta.title&&kept.prepared?.source===notes.meta.source&&kept.notes.length===notes.notes.length;
 return {notes:notes.notes,fixes:{},mix:false,prepared:notes.meta,...(same&&kept?.timing?{timing:kept.timing}:{}),...(kept?.loop?{loop:kept.loop}:{}),...(kept?.bars?{bars:kept.bars}:{})};
}
const isAudio=(file:File)=>!isNotesFileName(file.name);
/** Audio, a notes file, or both together, picked on this device. A song opened from the kept list passes its notes name along. A bad notes file is refused before anything changes. */
export async function loadFiles(files:File[],keptNotes?:string){
 const notesFile=files.find(f=>!isAudio(f)),audio=files.find(isAudio);
 // Anything else picked is kept on the device.
 if(!keptNotes){await loadPicked(notesFile,audio);return}
 if(!notesFile){if(audio)void loadFile(audio);return}
 let notes:PreparedFile;
 try{notes=await readPreparedFile(notesFile)}catch(error){status(error instanceof Error?error.message:songCopy.preparedUnreadable);return}
 if(audio){void loadFile(audio,notes,keptNotes);return}
 if(!selection.hash){status(songCopy.preparedNeedsRecording);return}
 void usePrepared(notes);
}
/** A recording and/or a notes file picked on this device. The song opens as usual and is kept, so it is in Your songs next time. */
async function loadPicked(notesFile:File|undefined,audio:File|undefined){
 let notes:PreparedFile|undefined,notesText:string|null=null;
 if(notesFile){
  try{notes=await readPreparedFile(notesFile);notesText=await notesFile.text()}catch(error){status(error instanceof Error?error.message:songCopy.preparedUnreadable);return}
 }
 if(audio){
  if(notes&&notesFile){void loadFile(audio,notes,notesFile.name,{notesName:notesFile.name,notesText});return}
  // The same recording again opens the song already kept (with its tab, if it has one) instead of adding a second row.
  const same=await findKeptByAudio(audio.name,audio.size).catch(()=>undefined);
  if(same){
   await refreshKept();
   const row=keptRows(keptList).find(r=>r.key===same.key);
   if(row){await openRow(row);return}
  }
  void openWithoutTab(audio,pickedTitle(undefined,audio.name),{notesName:null,notesText:null});
  return;
 }
 if(!notes||!notesFile)return;
 if(!selection.hash){status(songCopy.preparedNeedsRecording);return}
 // A notes file picked for the open song that is kept on this device joins that kept song.
 const open=player.buffer&&currentFile?await findKeptByAudio(currentFile.name,currentFile.size).catch(()=>undefined):undefined;
 void usePrepared(notes,open?{notesName:notesFile.name,notesText}:undefined);
}
function usePrepared(notes:PreparedFile,keep?:KeepPlan){
 const hash=selection.hash;
  if(!hash)return;
 closePracticeSheet(false);
 return openRecording(async()=>{
  const song=settingsStore.sessionOnly?undefined:await readSaved(()=>getRecord<SongRecord>('songs',hash));
  return {file:player.buffer?currentFile:undefined,song};
 },undefined,{prepared:notes,...(keep?{libraryNotes:keep.notesName??'',keep}:{})});
}
function paintPrepared(duration:number){
 const warn=$('prepared-warning'),mismatch=!!prepared&&preparedMismatch(prepared,duration);
 warn.hidden=!mismatch;
 warn.textContent=mismatch?preparedWarning(prepared!,duration):'';
 $('prepared-back').hidden=!prepared;
 $('prepared-info').textContent=prepared?'Using prepared notes'+(prepared.title?' for '+prepared.title:'')+(prepared.source?'. '+prepared.source+'.':'.'):'FretSync is finding the notes itself.';
}
$('prepared-use').onclick=()=>input('prepared-file').click();
input('prepared-file').onchange=()=>{
 const file=input('prepared-file').files?.[0];
 input('prepared-file').value='';
 if(file)void loadFiles([file]);
};
$('prepared-back').onclick=()=>{
  if(!prepared)return;
  if(!player.buffer||!currentFile){status(songCopy.ownNotesNeedRecording);closePracticeSheet(false);return}
 const file=currentFile;
 closePracticeSheet(false);
 void openRecording(async()=>({file}),file.name,{fresh:true});
};
export function openSavedSong(hash:string){
 if(selection.hash===hash&&player.buffer){
  if(busy){songImport.cancel();transcriber.cancel();finishImport()}
  return Promise.resolve();
 }
 return openRecording(async()=>{
  const song=await readSaved(()=>getRecord<SongRecord>('songs',hash));
  const file=song?.audio?new File([song.audio],song.name||'audio.wav',{type:song.type}):undefined;
  return {file,song};
 });
}
/** Home screen: opens a song kept on this device, exactly like tapping it in Your songs. */
export async function openKeptSong(key:string){
 await refreshKept();
 const row=keptRows(keptList).find(r=>r.key===key);
 if(row)await openRow(row);
}
/** The built-in example: a made-up tune and its tab (scripts/generate-example.mjs). */
export function loadDemo(){
 const options:OpenOptions={};
 return openRecording(async()=>{
  try{
   const [tab,sound]=await Promise.all(['example-tune.fretsync-notes.json','example-tune.wav'].map(async name=>{
    const response=await fetch(import.meta.env.BASE_URL+name);
    if(!response.ok)throw new Error('Example song unavailable');
    return response.blob();
   }));
   options.prepared=await readPreparedFile(tab);
   return {file:new File([sound],'Example tune.wav',{type:'audio/wav'})};
  }catch{throw new SongImportError(songCopy.demoError)}
 },'Example tune.wav',options);
}
for(const id of ['choose-recording','choose-next-recording'])$(id).onclick=()=>{
 reconnectHash=id==='choose-next-recording'&&!player.buffer?selection.hash:'';
 input('file').click();
};
input('file').onchange=()=>{
 const files=Array.from(input('file').files??[]),hash=reconnectHash;
 const file=files.find(isAudio);
 input('file').value='';
 reconnectHash='';
 if(!hash||!file){void loadFiles(files);return}
 void openRecording(async()=>{
  const song=await readSaved(()=>getRecord<SongRecord>('songs',hash));
  if(!song)throw new SongImportError(songCopy.missingEntry);
  return {file,song};
 },file.name);
};
$('choose-another-song').onclick=()=>{reconnectHash='';input('file').click()};
// A dropped file must never navigate the browser away. On the Song screen, a drop anywhere loads it as a fresh song.
const hasFiles=(e:DragEvent)=>Array.from(e.dataTransfer?.types??[]).includes('Files');
const songScreen=$('song');
window.addEventListener('dragover',e=>{if(!hasFiles(e))return;e.preventDefault();songScreen.classList.toggle('dragover',!songScreen.hidden)});
window.addEventListener('dragleave',e=>{if(!e.relatedTarget)songScreen.classList.remove('dragover')});
window.addEventListener('drop',e=>{
 if(!hasFiles(e))return;
 e.preventDefault();
 songScreen.classList.remove('dragover');
 const files=Array.from(e.dataTransfer?.files??[]);
 if(!songScreen.hidden&&files.length)void loadFiles(files);
});
// ---- Your songs: the songs kept on this device ----
let keptList:KeptInfo[]=[],keptUsed={count:0,bytes:0};
let libraryBusy='',libraryError='',libraryNote='',confirmRemove='';
const keptKey=()=>libraryNotes&&currentFile?entryKey(libraryNotes,currentFile.name):'';
function paintLibrary(){
 const rows=keptRows(keptList);
 for(const box of Array.from(document.querySelectorAll<HTMLElement>('[data-library]'))){
  box.hidden=!rows.length;
  if(!rows.length){box.replaceChildren();continue}
  // Remove sits in both song lists (the empty song screen and the Your songs panel); the song that is open now cannot be removed.
  const manage=!!box.closest('#song-empty, #songs-panel'),openAudio=currentFile?.name??'';
  const heading=document.createElement('h2');heading.className='library-heading';heading.textContent=songCopy.libraryHeading;
  const list=document.createElement('ul');list.className='library-list';
  for(const row of rows){
   const item=document.createElement('li');item.className='library-row';
   if(manage&&confirmRemove===row.key){
    item.classList.add('confirming');
    const ask=document.createElement('p');ask.className='library-confirm-text';ask.textContent=songCopy.appRemoveAsk(row.title);
    const yes=document.createElement('button'),no=document.createElement('button');
    yes.type=no.type='button';yes.className='library-confirm-yes';no.className='library-confirm-no';
    yes.textContent=songCopy.libraryRemoveYes;no.textContent=songCopy.libraryRemoveNo;
    yes.dataset.libraryRemoveYes=row.key;no.dataset.libraryRemoveNo=row.key;
    yes.onclick=()=>void removeFromDevice(row);no.onclick=()=>{confirmRemove='';paintLibrary()};
    const buttons=document.createElement('span');buttons.className='library-confirm-buttons';buttons.append(yes,no);
    item.append(ask,buttons);list.append(item);continue;
   }
   const button=document.createElement('button');
   button.type='button';button.className='library-song';button.dataset.librarySong=row.notes??row.audio;
   button.dataset.onDevice='true';
   button.disabled=!!libraryBusy;
   const title=document.createElement('span');title.className='library-title';title.textContent=row.title;
   const note=document.createElement('span');note.className='library-length';note.textContent=songLength(row.duration);
   const tag=document.createElement('span');tag.className='library-tag'+(row.notes===null?' none':'');tag.textContent=row.notes===null?songCopy.libraryNoTab:songCopy.libraryTab;
   button.append(title,tag,note);
   button.onclick=()=>void openRow(row);
   item.append(button);
   if(manage&&row.audio!==openAudio){
    const remove=document.createElement('button');
    remove.type='button';remove.className='library-remove';remove.dataset.libraryRemove=row.key;remove.textContent=songCopy.appRemove;
    remove.setAttribute('aria-label',songCopy.appRemove+': '+row.title);remove.disabled=!!libraryBusy;
    remove.onclick=()=>{confirmRemove=row.key;paintLibrary()};
    item.append(remove);
   }
   list.append(item);
  }
  const state=document.createElement('p');state.className='small library-status';state.setAttribute('role','status');
  const busy=rows.find(r=>r.key===libraryBusy);
  const text=document.createElement('span');
  text.textContent=busy?songCopy.libraryOpening(busy.title):libraryError||libraryNote;
  state.append(text);
  state.hidden=!text.textContent;
  // On the song screen the list lives in a panel that closes when a song is chosen, so its status line sits under the title strip instead.
  if(box.closest('#songs-panel')){box.replaceChildren(heading,list);$('library-status-slot').replaceChildren(state)}
  else box.replaceChildren(heading,list,state);
  if(manage&&keptUsed.count){
   const usage=document.createElement('p');usage.className='small library-usage';usage.textContent=songCopy.appUsage(keptUsed.count,keptSizeText(keptUsed.bytes));
   box.append(usage);
  }
 }
}
async function refreshKept(){
 try{keptList=await listKept();keptUsed=await keptUsage()}catch{keptList=[];keptUsed={count:0,bytes:0}}
}
const keptFiles=(kept:KeptSong)=>({
 audio:new File([kept.audioBlob],kept.audio,{type:kept.audioType||audioType(kept.audio)}),
 notes:kept.notesText!==null&&kept.notes!==null?new File([kept.notesText],kept.notes,{type:'application/json'}):null
});
async function openFiles(audio:File,notes:File|null,title:string){
 if(notes===null)await openWithoutTab(audio,title);
 else await loadFiles([audio,notes],notes.name);
}
/** Opens one row of "Your songs" from this device. */
async function openRow(row:KeptInfo){
 if(libraryBusy)return;
 libraryBusy=row.key;libraryError='';libraryNote='';confirmRemove='';
 paintLibrary();
 try{
  const kept=await getKept(row.key);
  if(!kept)throw new Error('not on this device');
  void touchKept(kept.key);
  const files=keptFiles(kept);
  libraryBusy='';paintLibrary();
  await openFiles(files.audio,files.notes,kept.title);
  void refreshKept().then(paintLibrary);
 }catch{
  libraryBusy='';
  libraryError=songCopy.missingEntry;
  paintLibrary();
  void refreshLibrary();
 }
}
async function removeFromDevice(row:KeptInfo){
 confirmRemove='';
 let removed=true;
 try{await removeKept(row.key)}catch{removed=false}
 await refreshKept();
 libraryError=removed?'':songCopy.libraryRemoveFailed;libraryNote=removed?songCopy.appRemoved(row.title):'';
 paintLibrary();
}
async function refreshLibrary(){
 await refreshKept();
 if(!libraryBusy)paintLibrary();
 paintTiming();
}
void refreshLibrary();
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refreshLibrary()});
window.addEventListener('hashchange',()=>{if(location.hash==='#learn')void refreshLibrary()});
$('cancel').onclick=()=>{songImport.cancel();transcriber.cancel();finishImport();status(learnCopy.m027)};
$('play').onclick=()=>{if(stepMode)setMode(false);if(player.playing)player.pause();else void player.play(true).catch(e=>{console.warn(e);status(en.common.error)})};
$('restart').onclick=()=>player.seek(player.loopStart);
$('loop').onclick=()=>{player.loop=!player.loop;$('loop').setAttribute('aria-pressed',String(player.loop));if(!player.loop&&trainer){trainer=null;player.setTrainer(null);$('trainer').classList.remove('active');$('trainer').textContent=learnCopy.m028;updateTrainer()}player.settings()};
input('speed').oninput=()=>{const speed=value('speed');player.setRate(speed/100);displaySpeed(speed);if(trainer){trainer.speed=speed;updateTrainer()}};
for(const id of ['bpm','countin'])input(id).onchange=()=>{player.bpm=Math.max(30,Math.min(240,value('bpm')||100));input('bpm').value=String(player.bpm);player.countIn=input('countin').checked;player.settings()};
let taps:number[]=[];$('tap').onclick=()=>{const now=performance.now();if(now-(taps.at(-1)||0)>2000)taps=[];taps.push(now);taps=taps.slice(-5);if(taps.length>1){input('bpm').value=String(Math.round(60000/((now-taps[0])/(taps.length-1))));input('bpm').dispatchEvent(new Event('change'))}};
$('live').onclick=()=>{setMode(false);$(player.buffer?'play':'step').focus()};$('step').onclick=()=>{setMode(true);step(0)};$('prev').onclick=()=>step(-1);$('next').onclick=()=>step(1);
for(const id of ['confidence','minlength','note-mode','tuning','zone'])$(id).addEventListener('input',replan);
wave.onSeek=t=>{player.seek(t);if(stepMode){stepIndex=Math.max(0,groups.findIndex(g=>g[0].startTime>=t));}};
lane.onSeek=t=>wave.onSeek(t);
const setZoom=(step:number)=>void settingsStore.set({tabZoom:Math.max(0,Math.min(ZOOM_STEPS.length-1,step)) as 0|1|2}).catch(()=>{});
$('tab-wider').onclick=()=>setZoom(lane.zoom-1);
$('tab-closer').onclick=()=>setZoom(lane.zoom+1);
wave.onLoop=(a,b)=>{setLoop(a,b)};
wave.onBars=(first,count)=>bars.select(first,count);
wave.onAnchor=time=>bars.anchorAt(time);
$('trainer').onclick=()=>{if(trainer){trainer=null;player.setTrainer(null);$('trainer').classList.remove('active');$('trainer').textContent=learnCopy.m031;$('trainstatus').textContent=learnCopy.m032;updateTrainer();return}if(!player.buffer){status(learnCopy.m033);return}const start=Math.max(40,Math.min(120,value('start')||50));const target=Math.max(start,Math.min(120,value('target')||100));input('start').value=String(start);input('target').value=String(target);trainer={speed:start,target,increment:Math.max(1,Math.min(40,value('increment')||5)),loopsPerStep:Math.max(1,Math.min(20,Math.floor(value('passes')||2))),passes:0,rejected:false};player.loop=true;player.settings();$('loop').setAttribute('aria-pressed','true');player.setTrainer(trainer);displaySpeed(start);player.seek(player.loopStart);updateTrainer();$('trainer').classList.add('active');$('trainer').textContent=learnCopy.m034;};
function tryAnotherString(note:MappedNote){
 if(!note.position)return;
 const options=candidates(note.midiPitch,tuning(),22-settingsStore.value.capo);
 const current=options.findIndex(p=>p.string===note.position!.string&&p.fret===note.position!.fret);
 const optionsAfter=options.slice(current+1).concat(options.slice(0,current));
 const other=(groups[stepIndex]||[]).filter(n=>n!==note).flatMap(n=>n.position?[n.position]:[]);
 const next=optionsAfter.find(p=>{
  const frets=[p,...other].map(q=>q.fret).filter(Boolean);
  return !other.some(q=>q.string===p.string)&&(!frets.length||Math.max(...frets)-Math.min(...frets)<=4);
 });
 const name=noteName(note.midiPitch);
 if(!next){status('There is no other playable position for '+name+' in this step.');return}
 selectedKey=noteKey(note);
 saveFix(selectedKey,next);
 status(learnCopy.m035(name,6-next.string,next.fret));
}
$('fretboard').onclick=e=>{
 if(!stepMode)return;
 const rect=$('fretboard').getBoundingClientRect();
 const distance=(n:MappedNote)=>{const point=fret.point(n.position!);return Math.hypot(e.clientX-rect.left-point.x,e.clientY-rect.top-point.y)};
 const closest=(groups[stepIndex]||[]).filter(n=>n.position).sort((a,b)=>distance(a)-distance(b))[0];
 if(closest&&distance(closest)<=28)tryAnotherString(closest);
};

// ---- Songs that have no tab yet, and Add a song ----
function paintNoTab(){$('no-tab').hidden=!noTab}
$('no-tab-guess').onclick=()=>{
 if(!player.buffer||!currentFile)return;
 const file=currentFile,title=$('filename').textContent||undefined;
 void openRecording(async()=>({file}),file.name,{fresh:true,...(title?{title}:{})});
};
// Add a song opens this device's file picker.
for(const button of Array.from(document.querySelectorAll<HTMLButtonElement>('[data-add-song]')))button.onclick=()=>{reconnectHash='';input('file').click()};
// ---- Add a tab file: a recording plus a Guitar Pro file from this device ----
const addTab=new AddTab($('find-tab'),{
 say:status,
 openFile:()=>player.buffer?currentFile:undefined,
 hasTab:async audio=>{
  const kept=await findKeptByAudio(audio.name,audio.size).catch(()=>undefined);
  return !!kept&&kept.notes!==null;
 },
 decode:bytes=>player.context.decodeAudioData(bytes),
 pause:()=>player.pause(),
 async open(audio,notes,notesName,notesText,summary){
  await openRecording(async()=>({file:audio}),audio.name,{prepared:notes,libraryNotes:notesName,keep:{notesName,notesText},takeTabTuning:true});
  if(prepared===notes.meta)status(summary);
 }
});
for(const button of Array.from(document.querySelectorAll<HTMLButtonElement>('[data-add-tab]')))button.onclick=()=>{setSongsPanel(false,false);input('tab-file').click()};
input('tab-file').onchange=()=>{
 const files=Array.from(input('tab-file').files??[]);
 input('tab-file').value='';
 void addTab.pick(files);
};
// ---- Timing: nudge the whole tab, or tap along ----
const nudgeOnly=(points:readonly SyncPoint[])=>points.length===1&&points[0][0]===0;
const clockText=(t:number)=>Math.floor(Math.max(0,t)/60)+':'+(Math.max(0,t)%60).toFixed(1).padStart(4,'0');
function timingMessage(text:string){$('timing-message').textContent=text}
function setTiming(points:readonly SyncPoint[]){
 timingHistory=[...timingHistory.slice(-49),timingPoints()];
 userTiming={points:points.map(p=>[p[0],p[1]] as [number,number])};
 schedulePracticeSave({timing:userTiming});
 replan();
}
function nudgeTiming(delta:number){
 setTiming(nudgePoints(timingPoints(),delta));
 timingMessage('');
}
for(const [id,delta] of [['timing-much-earlier',-NUDGE_BIG],['timing-earlier',-NUDGE_STEP],['timing-later',NUDGE_STEP],['timing-much-later',NUDGE_BIG]] as const)
 $(id).onclick=(event:MouseEvent)=>nudgeTiming(event.shiftKey&&Math.abs(delta)<NUDGE_BIG?Math.sign(delta)*NUDGE_BIG:delta);
function pickedNote(){
 const chosen=lane.selected&&tabNotes.find(n=>n.tab===lane.selected!.tab&&n.row===lane.selected!.row);
 return chosen||nextNote(tabNotes,player.time);
}
function tapNow(){
 if(!player.buffer||!tabNotes.length)return;
 const heard=player.time,note=pickedNote();
 if(!note){timingMessage('There is no note after the red line to line up.');return}
 const result=addPoint(timingPoints(),note.tab,heard);
 if(!result.ok){timingMessage(result.message);return}
 setTiming(result.points);
 lane.selected=null;
 timingMessage(result.replaced?'Replaced the earlier tap for that note.':'Point '+(result.points.findIndex(p=>p[0]===note.tab)+1)+' added.');
}
$('timing-tap').onclick=tapNow;
$('timing-toggle').onclick=()=>{const open=$('timing-body').hidden;$('timing-body').hidden=!open;$('timing-toggle').setAttribute('aria-expanded',String(open))};
$('timing-undo').onclick=()=>{
 const back=timingHistory.at(-1);
 if(!back)return;
 timingHistory=timingHistory.slice(0,-1);
 userTiming={points:back.map(p=>[p[0],p[1]] as [number,number])};
 schedulePracticeSave({timing:userTiming});
 replan();
 timingMessage('Undone.');
};
$('timing-reset').onclick=()=>{lane.selected=null;setTiming([]);timingMessage('Timing reset. The tab is back where the notes file puts it.')};
$('timing-save').onclick=async()=>{
 const button=$<HTMLButtonElement>('timing-save');
 if(!libraryNotes)return;
 button.disabled=true;
 // The line-up is already kept with the song's own work; this also writes it into the kept notes.
 try{
  await flushLoop();
  await Promise.all(pendingSongSaves);
  const key=keptKey();
  timingMessage(key&&await saveKeptTiming(key,timingPoints())?songCopy.appTimingSaved:songCopy.appTimingNotSaved);
 }catch{timingMessage(songCopy.appTimingNotSaved)}
 finally{button.disabled=false}
};
let timingSignature='';
function paintTiming(){
 const points=timingPoints(),show=!!prepared;
 const taps=nudgeOnly(points)?[]:points;
 const signature=[show,JSON.stringify(points),timingHistory.length,libraryNotes].join('|');
 if(signature===timingSignature)return;
 timingSignature=signature;
 $('timing-state').textContent=timingSummary(points);
 const list=$('timing-points');
 list.replaceChildren();
 for(const [index,point] of taps.entries()){
  const item=document.createElement('li'),number=document.createElement('span'),text=document.createElement('span'),remove=document.createElement('button');
  number.className='timing-point-no';number.textContent=String(index+1);
  text.textContent='Tab '+clockText(point[0])+' is heard at '+clockText(point[1]);
  remove.type='button';remove.textContent='Remove';remove.setAttribute('aria-label','Remove point '+(index+1));
  remove.onclick=()=>{setTiming(removePoint(points,points.indexOf(point)));timingMessage('Point removed.')};
  item.append(number,text,remove);list.append(item);
 }
 $<HTMLButtonElement>('timing-undo').disabled=!timingHistory.length;
 $<HTMLButtonElement>('timing-reset').disabled=!points.length;
 $('timing-save').hidden=!(libraryNotes&&show);
}
let targetText='';
function paintTimingTarget(){
 if($('timing-body').hidden)return;
 const note=pickedNote();
 const names=['high e','B','G','D','A','low E'];
 const text=note?'Next tap is for the note on the '+names[note.row]+' string, fret '+note.fret+', at '+clockText(note.start)+(lane.selected?' (clicked)':''):'No note after the red line.';
 if(text!==targetText){targetText=text;$('timing-target').textContent=text}
}
window.addEventListener('keydown',e=>{
 if($('song').hidden||$('song-ready').hidden)return;
 const target=e.target as HTMLElement;
 if(target.matches('input,select,textarea,[contenteditable=true]'))return;
 if(e.key.toLowerCase()==='t'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.repeat&&!$('tab-lane').hidden){e.preventDefault();tapNow();return}
 if(e.key.toLowerCase()==='r'&&trainer){rejectPass();return}
 if(target.matches('button,summary,a'))return;
 if(e.code==='Space'){e.preventDefault();if(stepMode)step(1);else $('play').click()}
 if(e.code==='ArrowRight'){e.preventDefault();step(1)}
 if(e.code==='ArrowLeft'){e.preventDefault();step(-1)}
 if(e.key.toLowerCase()==='a')$('seta').click();
 if(e.key.toLowerCase()==='b')$('setb').click();
 if(e.key==='Delete'&&stepMode){
  const group=groups[stepIndex]||[];
  const note=group.find(n=>noteKey(n)===selectedKey)||group[0];
  if(note)saveFix(noteKey(note),'deleted');
 }
});
const waveform=$<HTMLCanvasElement>('wave');
waveform.onkeydown=event=>{
 if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight')return;
 event.preventDefault();
 event.stopPropagation();
 wave.onSeek(player.time+(event.key==='ArrowRight'?.25:-.25));
};
let waveOpen=false;
$('wave-toggle').onclick=()=>{waveOpen=wave.band};
let renderRaf=0;
function scheduleRender(){
 cancelAnimationFrame(renderRaf);
 renderRaf=requestAnimationFrame(render);
}
function render(){
 renderRaf=0;
 if(!document.hidden)renderRaf=requestAnimationFrame(render);
 if($('song').hidden||$('song-ready').hidden)return;
 const playhead=player.time;
 const quiet=!stepMode&&quietAt(mapped,playhead);
 const unfollowed=!stepMode&&sparse[Math.floor(playhead/activityStep)]&&
  !mapped.some(note=>note.startTime<=playhead&&note.startTime+note.duration>playhead);
 const message=unfollowed?'Could not follow the guitar here':'No clear guitar here';
 const quietLabel=$('song-quiet');
 if(quietLabel.textContent!==message)quietLabel.textContent=message;
 // Prepared notes: a gap is an ordinary rest, so the board stays empty and no failure label is shown.
 quietLabel.hidden=!!prepared||(!quiet&&!unfollowed);
 showReading(fret.draw(mapped,playhead,stepMode?(groups[stepIndex]||[]):null,quiet||unfollowed),quiet||unfollowed);
 paintLane();
 if(!$('tab-lane').hidden){
  paintTimingTarget();
  const length=player.buffer?.duration??wave.durationOverride;
  lane.loopOn=player.loop;lane.wave=wave.band?player.buffer:null;
  lane.draw(playhead,currentLoop(),length);
  const tab=$('tab-canvas'),max=String(length),now=playhead.toFixed(2);
  if(tab.getAttribute('aria-valuemax')!==max)tab.setAttribute('aria-valuemax',max);
  if(tab.getAttribute('aria-valuenow')!==now){tab.setAttribute('aria-valuenow',now);tab.setAttribute('aria-valuetext',fmt(playhead))}
 }
 if(player.buffer&&!stepMode){
  const open=waveOpen||!!wave.bars;
  if(wave.band===open){wave.band=!open;$('song-ready').classList.toggle('wave-open',open);$('wave-toggle').setAttribute('aria-pressed',String(open))}
  wave.loopOn=player.loop;wave.draw(playhead);
  const time=fmt(playhead),clock=clockFmt(playhead);
  if($('time').textContent!==clock)$('time').textContent=clock;
  if(waveform.getAttribute('aria-valuetext')!==time){
   waveform.setAttribute('aria-valuenow',playhead.toFixed(2));
   waveform.setAttribute('aria-valuetext',time);
  }
  waveform.setAttribute('aria-valuemax',String(player.buffer.duration));
 }
 const playButton=$('play'),label=player.playing?'Pause':'Play';
 const playText=$('play-text');if(playText.textContent!==label)playText.textContent=label;
 if(playButton.dataset.state!==label.toLowerCase())playButton.dataset.state=label.toLowerCase();
 $('step').toggleAttribute('disabled',!groups.length);
 $('reject-pass').toggleAttribute('disabled',!player.playing||!trainer||trainer.rejected);
 updateStepControls();
}
scheduleRender();
document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelAnimationFrame(renderRaf);renderRaf=0}else scheduleRender()});

// Local developer checks touch only the generated test recording on this origin.
if(new URLSearchParams(location.search).has('diagnostics')){
 window.addEventListener('fretsync:seek',event=>{const t=(event as CustomEvent).detail;if(typeof t==='number')wave.onSeek(t)});
 window.addEventListener('fretsync:inspect-note-plan',event=>{
  const receive=(event as CustomEvent).detail;
  if(typeof receive==='function')receive({notes:mapped,detected:raw.length});
 });
 $('song-diagnostics').innerHTML=learnCopy.m037;
 $('clear-methods').onclick=()=>{transcriber.recheck();$('diagnostic-status').textContent=learnCopy.m038};
 $('clear-test-cache').onclick=async()=>{try{const bytes=await(await fetch(`${import.meta.env.BASE_URL}test-plucks.wav`)).arrayBuffer();const digest=await crypto.subtle.digest('SHA-256',bytes);const key=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');await(await import('../audio/cache')).deleteCached(key);$('diagnostic-status').textContent=learnCopy.m039}catch(error){$('diagnostic-status').textContent=String(error)}};
}

function applySharedSettings(){const s=settingsStore.value;const current=$<HTMLSelectElement>('tuning');current.innerHTML=[...Object.keys(TUNINGS),songCopy.custom].map(name=>`<option>${name}</option>`).join('');current.value=s.tuningName;fret.options={leftHanded:s.leftHanded,capo:s.capo,absoluteFrets:s.absoluteFrets};lane.zoom=s.tabZoom;$('tab-wider').toggleAttribute('disabled',s.tabZoom<=0);$('tab-closer').toggleAttribute('disabled',s.tabZoom>=ZOOM_STEPS.length-1);replan()}
applySharedSettings();window.addEventListener('fretsync:settings',applySharedSettings);
$<HTMLSelectElement>('tuning').addEventListener('change',()=>{
 const hash=selection.hash;
 void editSongSettings({tuningName:$<HTMLSelectElement>('tuning').value},hash).catch(()=>{
  if(selection.hash===hash){applySharedSettings();status('Could not save the tuning for this song. Try again.')}
 });
});
window.addEventListener('fretsync:leave-song',()=>{addTab.dismiss();player.pause();closePracticeSheet(false);setSongsPanel(false,false)});
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){void flushLoop();return}
 const hash=selection.hash,revision=practiceRevision;
 if(!hash||busy||settingsStore.sessionOnly)return;
 void Promise.all(pendingSongSaves).then(()=>getCached(hash)).then(saved=>{
  if(saved&&!busy&&selection.hash===hash&&revision===practiceRevision&&!pendingPractice)reflectPractice(saved);
 }).catch(()=>{});
});
window.addEventListener('fretsync:load-demo',()=>void loadDemo());
$('fretboard-wrap').insertAdjacentHTML('afterend','<div id="step-accessible" class="step-accessible" hidden></div>');
let stepSignature='';
function updateStepControls(){
 const element=$('step-accessible'),counter=$('step-counter');
 element.hidden=counter.hidden=!stepMode;
 $('notecount').hidden=stepMode;
 if(!stepMode)return;
 const label=groups.length?'Note '+(stepIndex+1)+' of '+groups.length:'No notes to step through';
 if(counter.textContent!==label)counter.textContent=label;
 $('prev').toggleAttribute('disabled',stepIndex===0);
 $('next').toggleAttribute('disabled',stepIndex>=groups.length-1);
 const selected=groups[stepIndex]||[];
 const signature=selected.map(n=>noteKey(n)+':'+n.position?.string+':'+n.position?.fret).join('|');
 if(signature===stepSignature)return;
 stepSignature=signature;
 element.replaceChildren();
 for(const note of selected){
  if(!note.position)continue;
  const name=noteName(note.midiPitch),text=document.createElement('span');
  text.dataset.stepNote='';
  text.textContent=songCopy.note(name,6-note.position.string,note.position.fret+(settingsStore.value.absoluteFrets?settingsStore.value.capo:0));
  const move=document.createElement('button');
  move.textContent=songCopy.move;
  move.setAttribute('aria-label','Try another string for '+name);
  move.onclick=()=>tryAnotherString(note);
  const remove=document.createElement('button');
  remove.textContent=songCopy.remove;
  remove.setAttribute('aria-label','Remove this note: '+name);
  remove.onclick=()=>saveFix(noteKey(note),'deleted');
  element.append(text,move,remove);
 }
}

export async function prepareForImport(){
 songImport.cancel();
 transcriber.cancel();
 player.pause();
 finishImport();
 await flushLoop();
 await Promise.all(pendingSongSaves);
}

export function clearLoadedSong(){
 selection.clear();
 audioOffer=null;
 $('keep-audio-offer').hidden=true;
 practiceRevision++;
 player.clear();
 prepared=undefined;currentFile=undefined;mixed=false;
 paintLibrary();
 paintPrepared(0);
 raw=[];
 activity=[];
 fixes={};
 selectedKey='';
 hasResult=false;
 noTab=false;paintNoTab();
 stepIndex=0;
 trainer=null;
 wave.buffer=null;
 wave.durationOverride=0;
 wave.start=wave.end=0;
 wave.showWholeTrack();
 $<HTMLDetailsElement>('song-bars').open=false;
 bars.restore();
 $('filename').textContent=en.home.empty;
 $('filemeta').textContent=songCopy.idle;
 $('duration').textContent=clockFmt(0);
 $('loopreadout').textContent=songCopy.noLoop;
 $('trainer').classList.remove('active');
 $('trainer').textContent=learnCopy.m017;
 $('trainstatus').textContent=learnCopy.m011;
 updateTrainer();
 status('');
 technicalStatus(songCopy.idle);
 setMode(false);
 paintSongState();
 replan();
 window.dispatchEvent(new Event('fretsync:active-song'));
}
