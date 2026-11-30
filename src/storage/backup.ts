import {entries,getRecord,openDatabase,type SongRecord,type StoreName} from './database';
import type {Saved} from '../audio/cache';
import {validBarGrid} from '../audio/barGrid';
import {MEMORY_PROGRESS_KEY, mergeMemoryProgress, normalizeMemoryProgress} from '../memory/progress';
import {validSettings} from '../app/settings';
import {mergePracticeProgress} from '../theory/practiceProgress';
import {cleanBend,cleanTechnique} from '../guitar/technique';
import {cleanPoints} from '../learn/timing';
export interface EncodedAudio {type:string;base64:string}
export type BackupSong=Omit<SongRecord,'audio'>&{audio?:EncodedAudio};
export interface Backup {format:'fretsync-backup';schemaVersion:2;createdAt:string;tracks:[string,Saved][];songs:[string,BackupSong][];meta:[string,unknown][]}
const recoveryKey='before-last-library-replace';
const stores=['tracks','songs','meta'] as const;
const fail=()=>{throw new Error('This backup is incomplete or has an unsupported format. Your saved data has not changed.')};
const finite=(v:unknown)=>typeof v==='number'&&Number.isFinite(v);
const pair=(v:unknown):v is [string,any]=>Array.isArray(v)&&v.length===2&&typeof v[0]==='string'&&v[0].length>0&&v[0].length<=256;
const base64Chunk=32768;
const invalidBase64=/[^A-Za-z0-9+/]/;
function validBase64(text:string){
 if(text.length%4||text.length>280000000)return false;
 const end=text.length-(text.endsWith('==')?2:text.endsWith('=')?1:0);
 for(let i=0;i<end;i+=base64Chunk){
  if(invalidBase64.test(text.slice(i,Math.min(end,i+base64Chunk))))return false;
 }
 return true;
}
export async function readBackup(file:Blob){return validateBackup(JSON.parse(await file.text()))}
export function validateBackup(input:unknown):Backup {
 const b=input as Backup;if(!b||b.format!=='fretsync-backup'||b.schemaVersion!==2||!Array.isArray(b.tracks)||!Array.isArray(b.songs)||!Array.isArray(b.meta)||b.tracks.length>10000||b.songs.length>10000)fail();
 for(const [name,list] of Object.entries({tracks:b.tracks,songs:b.songs,meta:b.meta})){const keys=new Set<string>();for(const row of list){if(!pair(row)||keys.has(row[0])||(name==='meta'&&row[0]===recoveryKey))fail();keys.add(row[0])}}
 for(const [,saved] of b.tracks){if(!saved||!Array.isArray(saved.notes)||saved.notes.length>1000000||!saved.fixes||typeof saved.fixes!=='object')fail();for(const n of saved.notes)if(!n||!finite(n.startTime)||!finite(n.duration)||n.duration<0||!Number.isInteger(n.midiPitch)||n.midiPitch<0||n.midiPitch>127||!finite(n.velocity)||!Array.isArray(n.pitchBend)||!n.pitchBend.every(finite))fail();for(const [key,p] of Object.entries(saved.fixes))if(!/^-?\d+\.\d{5}:\d+$/.test(key)||(p!=='deleted'&&(!Number.isInteger(p?.string)||p.string<0||p.string>5||!Number.isInteger(p.fret)||p.fret<0||p.fret>22)))fail();if(saved.loop&&(!finite(saved.loop.start)||!finite(saved.loop.end)||saved.loop.start<0||saved.loop.end<saved.loop.start))fail()}
 for(const [key,s] of b.songs){
  if(!s||s.hash!==key||(s.name!==null&&typeof s.name!=='string')||typeof s.type!=='string'||!finite(s.size)||s.size<0||
   !finite(s.duration)||s.duration<0||!finite(s.createdAt)||!finite(s.lastOpened)||typeof s.notes!=='string'||s.notes.length>100000||
   typeof s.tuningName!=='string'||!Number.isInteger(s.capo)||s.capo<0||s.capo>12||
   (s.speedReached!==undefined&&!finite(s.speedReached))||
   (s.customTuning!==undefined&&(!Array.isArray(s.customTuning)||s.customTuning.length!==6||!s.customTuning.every(n=>Number.isInteger(n)&&n>=28&&n<=88))))fail();
  if(s.audio&&(typeof s.audio.type!=='string'||typeof s.audio.base64!=='string'||!validBase64(s.audio.base64)))fail();
 }
 const songKeys=new Set(b.songs.map(([key])=>key));
 if(b.tracks.some(([key])=>!songKeys.has(key)))fail();
 const durations=new Map(b.songs.map(([key,song])=>[key,song.duration]));
 for(const [,saved] of b.tracks){
  if(saved.mix!==undefined&&typeof saved.mix!=='boolean')fail();
  const meta=saved.prepared;
  if(meta!==undefined&&(!meta||typeof meta.title!=='string'||typeof meta.source!=='string'||meta.title.length>1000||meta.source.length>2000||!finite(meta.duration)||meta.duration<0||(meta.covers!==undefined&&(!meta.covers||!finite(meta.covers.start)||!finite(meta.covers.end)||meta.covers.start<0||meta.covers.end<=meta.covers.start))))fail();
  // The owner's line-up and the notes file's own: damaged ones are dropped, never a reason to refuse the backup.
  if(saved.timing!==undefined){const list=(saved.timing as {points?:unknown}|null)?.points;if(Array.isArray(list))saved.timing={points:cleanPoints(list).points.map(p=>[p[0],p[1]] as [number,number])};else delete saved.timing}
  if(meta?.timing!==undefined){const clean=cleanPoints(meta.timing);if(clean.points.length)meta.timing=clean.points.map(p=>[p[0],p[1]] as [number,number]);else delete meta.timing}
  if(meta?.unconfirmed!==undefined){const ok=Array.isArray(meta.unconfirmed)&&meta.unconfirmed.length<=500&&meta.unconfirmed.every(r=>Array.isArray(r)&&r.length===2&&finite(r[0])&&finite(r[1])&&r[0]>=0&&r[1]>r[0]);if(!ok)delete meta.unconfirmed}
  if(meta?.tuning!==undefined){const t=meta.tuning;if(!Array.isArray(t)||t.length!==6||!t.every(n=>Number.isInteger(n)&&n>=28&&n<=88))delete meta.tuning}
  if(meta?.capo!==undefined&&!(Number.isInteger(meta.capo)&&meta.capo>0&&meta.capo<=12))delete meta.capo;
  for(const note of saved.notes){
   if(note.confirmed!==undefined&&typeof note.confirmed!=='boolean')fail();
   // Optional playing marks: damaged ones are dropped, never a reason to refuse the backup.
   if('technique' in note){const t=cleanTechnique(note.technique);if(t)note.technique=t;else delete note.technique}
   if('bend' in note){const b=cleanBend(note.bend);if(b!==undefined)note.bend=b;else delete note.bend}
   if(note.sourceStart!==undefined&&!finite(note.sourceStart))fail();
   if(note.fixed!==undefined&&(!note.fixed||!Number.isInteger(note.fixed.string)||note.fixed.string<0||note.fixed.string>5||!Number.isInteger(note.fixed.fret)||note.fixed.fret<0||note.fixed.fret>24))fail();
   if(note.attack!==undefined&&(!note.attack||!finite(note.attack.time)||note.attack.time<0||
    !finite(note.attack.score)||note.attack.score<0||note.attack.score>1))fail();
  }
 }
 for(const [key,{bars}] of b.tracks){
  if(bars!==undefined&&(!validBarGrid(bars)||bars.anchor>durations.get(key)!))fail();
 }
 return b;
}
export async function encodeAudio(blob:Blob):Promise<EncodedAudio>{
 const chunk=base64Chunk*3/4,parts:string[]=[];
 for(let start=0;start<blob.size;start+=chunk){
  const bytes=new Uint8Array(await blob.slice(start,start+chunk).arrayBuffer());
  parts.push(btoa(String.fromCharCode(...bytes)));
 }
 return {type:blob.type,base64:parts.join('')};
}
export function decodeAudio(audio:EncodedAudio){
 const chunks:Uint8Array<ArrayBuffer>[]=[];
 for(let start=0;start<audio.base64.length;start+=base64Chunk){
  const text=atob(audio.base64.slice(start,start+base64Chunk));
  const bytes=new Uint8Array(text.length);
  for(let i=0;i<text.length;i++)bytes[i]=text.charCodeAt(i);
  chunks.push(bytes);
 }
 return new Blob(chunks,{type:audio.type});
}
interface LibraryData {
 tracks:Backup['tracks'];
 songs:[string,SongRecord][];
 meta:Backup['meta'];
}

function readLibrary(tx:IDBTransaction,done:(data:LibraryData)=>void){
 const data:LibraryData={tracks:[],songs:[],meta:[]};
 let pending=stores.length;
 for(const name of stores){
  const cursor=tx.objectStore(name).openCursor();
  cursor.onsuccess=()=>{
   const row=cursor.result;
   if(row){
    if(name!=='meta'||row.key!==recoveryKey)data[name].push([String(row.key),row.value]);
    row.continue();
   }else if(--pending===0)done(data);
  };
 }
}

function writeLibrary(tx:IDBTransaction,data:LibraryData){
 for(const name of stores){
  const store=tx.objectStore(name);
  store.clear();
  for(const [key,value] of data[name])store.put(value,key);
 }
}

async function withLibraryTransaction<T>(mode:IDBTransactionMode,run:(tx:IDBTransaction,done:(value:T)=>void)=>void){
 const db=await openDatabase();
 return new Promise<T>((resolve,reject)=>{
  const tx=db.transaction([...stores],mode);
  let value:T;
  tx.oncomplete=()=>resolve(value);
  tx.onabort=()=>reject(tx.error||new Error('The restore could not finish. Your saved data is unchanged.'));
  run(tx,result=>{value=result});
 });
}

export async function exportBackup(withAudio:boolean):Promise<Backup>{
 const {tracks,songs,meta}=await withLibraryTransaction<LibraryData>('readonly',readLibrary);
 const result:Backup={format:'fretsync-backup',schemaVersion:2,createdAt:new Date().toISOString(),tracks,songs:[],meta};
 for(const [key,song] of songs){
  const {audio,...data}=song;
  result.songs.push([key,{...data,...(withAudio&&audio?{audio:await encodeAudio(audio)}:{})}]);
 }
 return result;
}

export async function previewBackup(backup:Backup,mode:'merge'|'replace'){
 const current=await entries<SongRecord>('songs');
 const songs=new Map<string,boolean>(mode==='merge'?current.map(([key,song])=>[key,!!song.audio]):[]);
 for(const [key,song] of backup.songs)songs.set(key,!!song.audio||!!songs.get(key));
 return {current:current.length,incoming:songs.size,audio:[...songs.values()].filter(Boolean).length};
}

export async function importBackup(input:unknown,mode:'merge'|'replace',confirmed?:{current:number;incoming:number}){
 const b=validateBackup(input);
 if(mode!=='merge'&&mode!=='replace')fail();
 if(mode==='replace'&&confirmed?.incoming!==b.songs.length)throw new Error('Confirm the replacement before restoring.');
 const incoming:LibraryData={
  tracks:b.tracks,
  songs:b.songs.map(([key,song])=>{
   const {audio,...metadata}=song;
   return [key,{...metadata,...(audio?{audio:decodeAudio(audio)}:{})}];
  }),
  meta:b.meta.map(([key,value])=>[key,key==='settings'?validSettings(value):key===MEMORY_PROGRESS_KEY?normalizeMemoryProgress(value):value])
 };
 const restored=await withLibraryTransaction<boolean>('readwrite',(tx,done)=>{
  if(mode==='replace'){
   readLibrary(tx,previous=>{
    if(confirmed?.current!==previous.songs.length){done(false);return}
    writeLibrary(tx,incoming);
    tx.objectStore('meta').put(previous,recoveryKey);
    done(true);
   });
   return;
  }
  for(const name of stores){
   const store=tx.objectStore(name);
   for(const [key,value] of incoming[name]){
    const request=store.get(key);
    request.onsuccess=()=>{
     if(request.result===undefined)store.put(value,key);
     else if(name==='meta'&&key===MEMORY_PROGRESS_KEY)store.put(mergeMemoryProgress(request.result,value),key);
     else if(name==='meta'&&key==='settings'){
      const local=validSettings(request.result),incoming=validSettings(value);
      store.put({...local,practiceProgress:mergePracticeProgress(local.practiceProgress,incoming.practiceProgress)},key);
     }
     else if(name==='songs'&&!request.result.audio&&(value as SongRecord).audio){
      store.put({...request.result,audio:(value as SongRecord).audio},key);
     }
    };
   }
  }
  done(true);
 });
 if(!restored)throw new Error('Your library changed since the preview. Review the updated song counts and confirm again.');
}

export async function canUndoReplace(){return !!(await getRecord<LibraryData>('meta',recoveryKey))}
export function undoReplace(){
 return withLibraryTransaction<boolean>('readwrite',(tx,done)=>{
  const request=tx.objectStore('meta').get(recoveryKey);
  request.onsuccess=()=>{
   const previous=request.result as LibraryData|undefined;
   if(previous)writeLibrary(tx,previous);
   done(!!previous);
  };
 });
}
export async function audioUsage(){const songs=await entries<SongRecord>('songs');return songs.reduce((sum,[,s])=>sum+(s.audio?.size||0),0)}
