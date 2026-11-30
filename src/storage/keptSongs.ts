import {openDatabase} from './database';
import {entryKey,type KeptInfo} from '../learn/library';

/**
 * Songs kept whole on this device: the recording and the notes file.
 * One row per song (notes file name + audio name). The version and timingChanged fields stay so rows saved earlier still read the same.
 */
export interface KeptSong {
 key:string;title:string;duration:number;
 /** Notes file name, or null for a recording with no tab yet. */
 notes:string|null;
 /** The notes file's text (technique fields, unconfirmed stretches and timing all inside it). */
 notesText:string|null;
 audio:string;audioType:string;audioBlob:Blob;
 notesVersion:string|null;audioVersion:string|null;
 keptAt:number;lastOpened:number;
 timingChanged?:boolean;
}
export const KEPT_STORE='kept';

/** The browser ran out of room (or the owner's quota). */
export class NotEnoughSpace extends Error{constructor(){super('Not enough space on this tablet to keep this song.')}}
export const isQuotaError=(error:unknown)=>{
 const e=error as {name?:string;code?:number}|null;
 return e?.name==='QuotaExceededError'||e?.code===22||e?.name==='NS_ERROR_DOM_QUOTA_REACHED'||(typeof DOMException!=='undefined'&&error instanceof DOMException&&error.name==='QuotaExceededError');
};

const toInfo=(k:KeptSong):KeptInfo=>({key:k.key,title:k.title,duration:k.duration,notes:k.notes,audio:k.audio,keptAt:k.keptAt,lastOpened:k.lastOpened,timingChanged:!!k.timingChanged});

function run<T>(mode:IDBTransactionMode,work:(store:IDBObjectStore,done:(value:T)=>void)=>void):Promise<T>{
 return openDatabase().then(db=>new Promise<T>((resolve,reject)=>{
  const tx=db.transaction(KEPT_STORE,mode);
  let result:T;
  work(tx.objectStore(KEPT_STORE),value=>{result=value});
  tx.oncomplete=()=>resolve(result);
  tx.onabort=()=>reject(tx.error??new Error('aborted'));
  tx.onerror=()=>{};
 }));
}

/** Asks the browser not to clear the kept songs when space runs short. Fire and forget; some browsers say no. */
export async function askForPersistentStorage(){
 try{
  const storage=typeof navigator!=='undefined'?navigator.storage:undefined;
  if(storage?.persist&&!(await storage.persisted?.()))await storage.persist();
 }catch{}
}

/** Keeps (or replaces) a song. All or nothing. Throws NotEnoughSpace when the browser has no room. */
export async function keepSong(song:KeptSong):Promise<void>{
 const first=(await listKept()).length===0;
 if(first)void askForPersistentStorage();
 try{
  await run<void>('readwrite',store=>{store.put(song,song.key)});
 }catch(error){
  if(isQuotaError(error))throw new NotEnoughSpace();
  throw error;
 }
}

export const getKept=(key:string)=>run<KeptSong|undefined>('readonly',(store,done)=>{const r=store.get(key);r.onsuccess=()=>done(r.result)});

/** Everything kept, as small summaries (no audio). */
export async function listKept():Promise<KeptInfo[]>{
 return (await allKept()).map(toInfo);
}
const allKept=()=>run<KeptSong[]>('readonly',(store,done)=>{
 const out:KeptSong[]=[];
 const r=store.openCursor();
 r.onsuccess=()=>{const c=r.result;if(c){out.push(c.value as KeptSong);c.continue()}else done(out)};
});

/** How many songs are kept and how many bytes they use (recordings plus notes). */
export async function keptUsage():Promise<{count:number;bytes:number}>{
 const all=await allKept();
 return {count:all.length,bytes:all.reduce((sum,k)=>sum+k.audioBlob.size+(k.notesText?.length??0),0)};
}

export const removeKept=(key:string)=>run<void>('readwrite',store=>{store.delete(key)});

/** Marks one song's last-opened time. */
export async function touchKept(key:string,when=Date.now()){
 const kept=await getKept(key);
 if(kept)await run<void>('readwrite',store=>{store.put({...kept,lastOpened:when},key)});
}

/** The title of a song picked from this device: the notes file's own title, else the recording's file name without its extension. */
export const pickedTitle=(notesTitle:string|null|undefined,audioName:string)=>notesTitle?.trim()||audioName.replace(/\.[^./\\]+$/,'').trim()||audioName;

/** The song already kept for this recording (same file name and size, with or without a tab), if any. */
export async function findKeptByAudio(audio:string,size:number):Promise<KeptInfo|undefined>{
 const found=(await allKept()).find(k=>k.audio===audio&&k.audioBlob.size===size);
 return found&&toInfo(found);
}

/**
 * Keeps a recording picked from this device, with its notes file if one was picked too. One row per recording: picking
 * the same recording again replaces its row (a tab picked later replaces the "no tab yet" copy) instead of adding another.
 */
export async function keepPicked(pick:{audio:Blob;audioName:string;audioType:string;notesName:string|null;notesText:string|null;notesTitle?:string|null;duration:number;now?:number}):Promise<KeptSong>{
 const now=pick.now??Date.now(),key=entryKey(pick.notesName,pick.audioName);
 const same=(await allKept()).filter(k=>k.audio===pick.audioName&&k.audioBlob.size===pick.audio.size);
 const before=same.find(k=>k.key===key)??same[0];
 const song:KeptSong={key,title:pickedTitle(pick.notesTitle,pick.audioName),duration:pick.duration,notes:pick.notesName,notesText:pick.notesName===null?null:pick.notesText,audio:pick.audioName,audioType:pick.audioType,audioBlob:pick.audio,notesVersion:null,audioVersion:null,keptAt:before?.keptAt??now,lastOpened:now};
 await keepSong(song);
 for(const old of same)if(old.key!==key)await removeKept(old.key);
 return song;
}

/** Writes the timing line-up into the kept notes (the "timing" field of a notes file). False when the song has no notes file. */
export async function saveKeptTiming(key:string,points:readonly (readonly [number,number])[]):Promise<boolean>{
 const kept=await getKept(key);
 if(!kept||kept.notesText===null)return false;
 const file=JSON.parse(kept.notesText) as Record<string,unknown>;
 if(points.length)file.timing={points:points.map(p=>[p[0],p[1]])};else delete file.timing;
 try{
  await run<void>('readwrite',store=>{store.put({...kept,notesText:JSON.stringify(file)},key)});
 }catch(error){if(isQuotaError(error))throw new NotEnoughSpace();throw error}
 return true;
}

export const keptSizeText=(bytes:number)=>bytes<1024*1024?Math.max(1,Math.round(bytes/1024))+' KB':bytes<1024**3?(bytes/1024/1024).toFixed(bytes<10*1024*1024?1:0)+' MB':(bytes/1024**3).toFixed(1)+' GB';
