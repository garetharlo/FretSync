import {DEFAULT_SETTINGS,validSettings,type AppSettings} from '../app/settings';
import type {Saved} from '../audio/cache';
export const DB_NAME='fretsync';export const DB_VERSION=3;
export type StoreName='tracks'|'songs'|'meta'|'kept';
export interface SongRecord {hash:string;name:string|null;type:string;size:number;duration:number;createdAt:number;lastOpened:number;tuningName:string;capo:number;customTuning?:number[];
 /** True once the owner picked this song's tuning or capo; a tab's own tuning never replaces it then. */
 tuningChosen?:boolean;speedReached?:number;notes:string;audio?:Blob}
export type SongSetup=Pick<SongRecord,'tuningName'|'capo'|'customTuning'>;
export type PracticePatch=Partial<Omit<Saved,'bars'>> & {bars?:Saved['bars']|null};
let connection:Promise<IDBDatabase>|undefined;
export function openDatabase():Promise<IDBDatabase>{
 if(connection)return connection;
 let request:IDBOpenDBRequest;
 try{request=indexedDB.open(DB_NAME,DB_VERSION)}catch(error){return Promise.reject(error)}
 connection=new Promise((resolve,reject)=>{
  request.onupgradeneeded=event=>{const db=request.result,tx=request.transaction!;
   if(!db.objectStoreNames.contains('tracks'))db.createObjectStore('tracks');
   if(!db.objectStoreNames.contains('songs'))db.createObjectStore('songs');
   if(!db.objectStoreNames.contains('meta'))db.createObjectStore('meta');
   // Songs kept whole on this device (version 3). A new store: nothing in the older stores changes.
   if(!db.objectStoreNames.contains('kept'))db.createObjectStore('kept');
   if(event.oldVersion<2){const songs=tx.objectStore('songs');const cursor=tx.objectStore('tracks').openCursor();cursor.onsuccess=()=>{const c=cursor.result;if(!c)return;const saved=c.value as Saved;const duration=(saved.notes||[]).reduce((max,n)=>Math.max(max,n.startTime+n.duration),saved.loop?.end||0);songs.put({hash:String(c.key),name:null,type:'',size:0,duration,createdAt:0,lastOpened:0,tuningName:'Standard',capo:0,notes:''} satisfies SongRecord,c.key);c.continue()};tx.objectStore('meta').put({from:event.oldVersion,to:2,at:Date.now()},'migration')}
  };
  request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>{db.close();connection=undefined};resolve(db)};
  request.onerror=()=>{connection=undefined;reject(request.error)};
  request.onblocked=()=>{connection=undefined;reject(new Error('Close other app tabs so the saved-data update can finish.'))};
 });return connection;
}
export async function closeDatabase(){const db=await connection;db?.close();connection=undefined}
export async function getRecord<T>(store:StoreName,key:IDBValidKey):Promise<T|undefined>{const db=await openDatabase();return new Promise((resolve,reject)=>{const r=db.transaction(store).objectStore(store).get(key);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
export async function putRecord(store:StoreName,key:IDBValidKey,value:unknown){const db=await openDatabase();await new Promise<void>((resolve,reject)=>{const tx=db.transaction(store,'readwrite');tx.objectStore(store).put(value,key);tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error)})}
export async function removeRecord(store:StoreName,key:IDBValidKey){const db=await openDatabase();await new Promise<void>((resolve,reject)=>{const tx=db.transaction(store,'readwrite');tx.objectStore(store).delete(key);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error)})}
export async function entries<T>(store:StoreName):Promise<[string,T][]> {const db=await openDatabase();return new Promise((resolve,reject)=>{const result:[string,T][]=[];const request=db.transaction(store).objectStore(store).openCursor();request.onsuccess=()=>{const c=request.result;if(c){result.push([String(c.key),c.value]);c.continue()}else resolve(result)};request.onerror=()=>reject(request.error)})}
export async function getSettings(){return validSettings(await getRecord<AppSettings>('meta','settings')||DEFAULT_SETTINGS)}
export async function saveSettings(settings:AppSettings){await putRecord('meta','settings',validSettings(settings))}
export async function claimAudioStorageNotice(){
 const db=await openDatabase();
 return new Promise<boolean>((resolve,reject)=>{
  const tx=db.transaction('meta','readwrite'),store=tx.objectStore('meta');
  const request=store.get('audio-storage-notice');
  let first=false;
  request.onsuccess=()=>{
   first=request.result!==true;
   if(first)store.put(true,'audio-storage-notice');
  };
  tx.oncomplete=()=>resolve(first);
  tx.onabort=()=>reject(tx.error);
 });
}
export async function rememberSong(song:SongRecord,saved:Saved|undefined,keepAudio:boolean){
 const db=await openDatabase();
 await new Promise<void>((resolve,reject)=>{
  const tx=db.transaction(['songs','tracks'],'readwrite');
  const songs=tx.objectStore('songs');
  const previous=songs.get(song.hash);
  previous.onsuccess=()=>{
   const existing=previous.result as SongRecord|undefined;
   const {audio,...metadata}=song;
   const record={...metadata,...existing,name:metadata.name??existing?.name,lastOpened:metadata.lastOpened,duration:metadata.duration};
   if(keepAudio&&audio)record.audio=audio;
   songs.put(record,song.hash);
   if(saved){
    const tracks=tx.objectStore('tracks'),current=tracks.get(song.hash);
    current.onsuccess=()=>{if(!current.result)tracks.add(saved,song.hash)};
   }
  };
  tx.oncomplete=()=>resolve();
  tx.onabort=()=>reject(tx.error);
 });
 window.dispatchEvent(new Event('fretsync:library'));
}
export async function updateSong(hash:string,patch:Partial<SongSetup & Pick<SongRecord,'speedReached'|'notes'|'tuningChosen'>>,practice?:PracticePatch){
 const db=await openDatabase();
 let saved:Saved|undefined;
 await new Promise<void>((resolve,reject)=>{
  const tx=db.transaction(practice?['songs','tracks']:['songs'],'readwrite');
  const songs=tx.objectStore('songs');
  const request=songs.get(hash);
  request.onsuccess=()=>{
   const song=request.result as SongRecord|undefined;
   if(!song)return;
   const {speedReached,...changes}=patch;
   const next={...song,...changes};
   if(speedReached!==undefined)next.speedReached=Math.max(song.speedReached??0,speedReached);
   if(Object.keys(patch).length)songs.put(next,hash);
   if(practice){
    const tracks=tx.objectStore('tracks'),current=tracks.get(hash);
    current.onsuccess=()=>{
     const old=current.result as Saved|undefined;
     const {bars,...fields}=practice;
     saved={notes:[],...old,...fields,fixes:{...old?.fixes,...fields.fixes}};
     if(bars===null)delete saved.bars;
     else if(bars!==undefined)saved.bars=bars;
     tracks.put(saved,hash);
    };
   }
  };
  tx.oncomplete=()=>resolve();
  tx.onabort=()=>reject(tx.error);
 });
 window.dispatchEvent(new Event('fretsync:library'));
 return saved;
}
