/**
 * "Add a tab file": the owner picks a recording and a Guitar Pro file, chooses the part, and FretSync lines it up with the
 * recording on this device. Everything stays here; nothing is sent anywhere.
 */
import {findTabCopy,tabFileCopy} from '../content/en';
import {buildNotesDocument,describeUse,toTabNotes} from '../tabs/notesDocument';
import {LineUpCancelled,mergeTies,runLineUp,toMono} from '../tabs/lineUpAdapter';
import {renderPartList} from '../tabs/partChooser';
import {readTab,ReadTabError,trackInfos,type TabTrackInfo} from '../tabs/readTab';
import {notesFromNut,partTuning,savedCapo,sixStringParts,sortPicked,TAB_MAX_BYTES} from '../tabs/tabImport';
import {parsePreparedNotes,type PreparedFile} from './preparedNotes';
import {songDisplayName} from './library';

export interface AddTabEnv {
 /** A short message under the song screen's title. */
 say(message:string):void;
 /** The recording that is open now, if any. */
 openFile():File|undefined;
 /** Whether this recording already has a tab here. */
 hasTab(audio:File):Promise<boolean>;
 decode(bytes:ArrayBuffer):Promise<AudioBuffer>;
 pause():void;
 /** Opens the recording with its lined-up tab and keeps the song. */
 open(audio:File,notes:PreparedFile,notesName:string,notesText:string,summary:string):Promise<void>;
}
interface Chosen {audio:File;tab:File;bytes:Uint8Array;tracks:TabTrackInfo[]}

export class AddTab {
 private pendingAudio:File|undefined;
 private pendingTab:File|undefined;
 private chosen:Chosen|undefined;
 private abort:AbortController|undefined;
 private replaceOk=false;
 private revision=0;

 constructor(private root:HTMLElement,private env:AddTabEnv){
  this.el('find-tab-close').onclick=()=>this.close();
  this.el('find-tab-use').onclick=()=>void this.use();
  this.el('find-tab-cancel').onclick=()=>this.abort?.abort();
  root.addEventListener('keydown',event=>{
   event.stopPropagation();
   if(event.key==='Escape'){event.preventDefault();this.close()}
  });
 }
 private el(id:string){return this.root.querySelector<HTMLElement>('#'+id)!}

 /** Forget a half-made choice (another song was opened). */
 forget(){this.pendingAudio=this.pendingTab=undefined;this.revision++}

 /** The files from the picker: both at once, or one now and the other next time. */
 async pick(files:readonly File[]){
  if(!files.length||this.abort)return;
  const {audio,tab,other}=sortPicked(files);
  if(other){this.env.say(tabFileCopy.wrongFiles);return}
  const recording=audio??this.pendingAudio??(tab?this.env.openFile():undefined),tabFile=tab??this.pendingTab;
  if(!tabFile){this.pendingAudio=recording;this.env.say(tabFileCopy.nowTab);return}
  if(!recording){this.pendingTab=tabFile;this.env.say(tabFileCopy.nowRecording);return}
  this.forget();
  const revision=this.revision;
  if(tabFile.size>TAB_MAX_BYTES){this.env.say(tabFileCopy.tooBig);return}
  this.env.say(tabFileCopy.reading);
  let bytes:Uint8Array,tracks:TabTrackInfo[];
  try{
   bytes=new Uint8Array(await tabFile.arrayBuffer());
   tracks=sixStringParts(trackInfos((await readTab(bytes,{fileName:tabFile.name})).tracks).tracks);
  }catch(error){
   if(revision===this.revision)this.env.say(error instanceof ReadTabError&&error.code===4?tabFileCopy.noGuitar:tabFileCopy.unreadableTab);
   return;
  }
  if(revision!==this.revision)return;
  if(!tracks.some(t=>t.usable)){this.env.say(tabFileCopy.noGuitar);return}
  this.env.say('');
  this.env.pause();
  this.chosen={audio:recording,tab:tabFile,bytes,tracks};
  this.replaceOk=false;
  this.el('find-tab-parts-from').textContent=tabFileCopy.from(tabFile.name,recording.name);
  renderPartList(this.el('find-tab-part-list'),tracks);
  this.el('find-tab-use').textContent=tabFileCopy.use;
  this.problem('');
  this.step('parts');
  this.root.hidden=false;
  document.body.classList.add('find-tab-open');
  this.root.querySelector<HTMLInputElement>('input:checked')?.focus({preventScroll:true});
 }

 /** Closes the part list. Does nothing while a line-up is running: Cancel stops that. */
 close(){
  if(this.abort)return;
  this.chosen=undefined;
  this.root.hidden=true;
  document.body.classList.remove('find-tab-open');
 }
 /** The Song screen is being left: stop any work and close. */
 dismiss(){this.revision++;this.abort?.abort();this.abort=undefined;this.close()}

 private step(step:'parts'|'working'){
  this.el('find-tab-parts').hidden=step!=='parts';
  this.el('find-tab-working').hidden=step!=='working';
  (this.el('find-tab-close') as HTMLButtonElement).disabled=step==='working';
 }
 private problem(message:string){this.el('find-tab-status').textContent=message}
 private working(message:string){this.el('find-tab-working-label').textContent=message}

 private async use(){
  const chosen=this.chosen;
  if(!chosen||this.abort)return;
  const picked=this.root.querySelector<HTMLInputElement>('input[name=find-tab-part]:checked');
  if(!picked){this.problem(tabFileCopy.choosePart);return}
  const controller=this.abort=new AbortController(),track=Number(picked.value),{signal}=controller;
  const stopped=()=>{if(signal.aborted)throw new LineUpCancelled()};
  try{
   if(!this.replaceOk&&await this.env.hasTab(chosen.audio)){
    this.replaceOk=true;
    this.el('find-tab-use').textContent=tabFileCopy.replaceButton;
    this.problem(tabFileCopy.replaceWarning);
    return;
   }
   this.problem('');
   this.step('working');
   this.working(tabFileCopy.readingRecording);
   this.el('find-tab-cancel').focus({preventScroll:true});
   let sound:AudioBuffer;
   try{sound=await this.env.decode(await chosen.audio.arrayBuffer())}catch{throw new Error(tabFileCopy.unreadableRecording)}
   stopped();
   let tab;
   try{tab=await readTab(chosen.bytes,{fileName:chosen.tab.name,track})}catch{throw new Error(tabFileCopy.unreadableTab)}
   stopped();
   const samples=toMono(Array.from({length:sound.numberOfChannels},(_,i)=>sound.getChannelData(i)));
   this.working(tabFileCopy.lining);
   let outcome;
   try{
    outcome=await runLineUp({tabNotes:mergeTies(toTabNotes(tab.notes)),tabTotalSeconds:tab.total_seconds,audio:samples,sampleRate:sound.sampleRate},
     fraction=>this.working(tabFileCopy.liningPercent(Math.round(fraction*100))),undefined,{signal});
   }catch(error){
    if(error instanceof LineUpCancelled)throw error;
    console.warn(error);
    throw new Error(tabFileCopy.lineUpFailed);
   }
   stopped();
   const {tuning,capo}=partTuning(tab);
   const title=songDisplayName(chosen.audio.name,[])||tabFileCopy.untitled;
   const built=buildNotesDocument({title,audioName:chosen.audio.name,duration:sound.duration,tuning,capo:savedCapo(capo),
    outcome:{...outcome,notes:notesFromNut(outcome.notes,tuning,capo)}});
   if(!built.notes)throw new Error(tabFileCopy.noNotes);
   const text=JSON.stringify(built.doc),notes=parsePreparedNotes(built.doc);
   const summary=describeUse(built,outcome).summary+' '+(outcome.engine==='engine'?findTabCopy.nothingChecked:findTabCopy.notLinedUpWarning+'.');
   this.abort=undefined;
   this.close();
   await this.env.open(chosen.audio,notes,built.fileName,text,summary);
  }catch(error){
   if(this.abort!==controller)return;
   this.step('parts');
   this.el('find-tab-use').focus({preventScroll:true});
   this.problem(error instanceof LineUpCancelled?tabFileCopy.cancelled:error instanceof Error?error.message:tabFileCopy.lineUpFailed);
  }finally{
   if(this.abort===controller)this.abort=undefined;
  }
 }
}
