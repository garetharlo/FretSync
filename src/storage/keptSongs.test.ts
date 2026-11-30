import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {IDBFactory} from 'fake-indexeddb';
import {closeDatabase,DB_NAME,getRecord,openDatabase,putRecord,type SongRecord} from './database';
import {findKeptByAudio,getKept,isQuotaError,keepPicked,keepSong,pickedTitle,saveKeptTiming,keptSizeText,keptUsage,listKept,NotEnoughSpace,removeKept,touchKept,type KeptSong} from './keptSongs';
import {entryKey} from '../learn/library';

const NOTES='{"title":"A","notes":[]}';
const song=(over:Partial<KeptSong>={}):KeptSong=>({
 key:entryKey('A.fretsync-notes.json','a.wav'),title:'A',duration:61,notes:'A.fretsync-notes.json',notesText:NOTES,
 audio:'a.wav',audioType:'audio/wav',audioBlob:new Blob(['0123456789'],{type:'audio/wav'}),notesVersion:'10-1',audioVersion:'10-2',keptAt:1,lastOpened:1,...over
});
beforeEach(()=>{vi.stubGlobal('indexedDB',new IDBFactory());vi.stubGlobal('window',new EventTarget())});
afterEach(async()=>{await closeDatabase();vi.unstubAllGlobals()});

describe('songs kept on the device',()=>{
 it('keeps a song whole and lists it without the audio bytes',async()=>{
  await keepSong(song());
  const list=await listKept();
  expect(list).toEqual([{key:'A.fretsync-notes.json|a.wav',title:'A',duration:61,notes:'A.fretsync-notes.json',audio:'a.wav',keptAt:1,lastOpened:1,timingChanged:false}]);
  const kept=(await getKept(list[0].key))!;
  expect(kept.notesText).toBe(NOTES);
  expect(await kept.audioBlob.text()).toBe('0123456789');
  expect(kept.audioType).toBe('audio/wav');
  expect([kept.notesVersion,kept.audioVersion]).toEqual(['10-1','10-2']);
 });
 it('keeps a recording with no tab yet next to a song with one, and counts the space used',async()=>{
  await keepSong(song());
  await keepSong(song({key:entryKey(null,'b.wav'),title:'B',notes:null,notesText:null,notesVersion:null,audio:'b.wav',audioBlob:new Blob(['xx'])}));
  expect((await listKept()).map(k=>k.title).sort()).toEqual(['A','B']);
  expect(await keptUsage()).toEqual({count:2,bytes:10+NOTES.length+2});
 });
 it('keeping the same song again replaces it instead of duplicating it',async()=>{
  await keepSong(song());
  await keepSong(song({title:'A again'}));
  expect((await listKept()).map(k=>k.title)).toEqual(['A again']);
 });
 it('notes when a song was last opened',async()=>{
  await keepSong(song());
  await touchKept(song().key,99);
  expect((await listKept())[0].lastOpened).toBe(99);
 });
 it('removes one song and only that one, and never touches the saved songs or tracks',async()=>{
  await putRecord('songs','h',{hash:'h',name:'saved'} satisfies Partial<SongRecord>);
  await keepSong(song());await keepSong(song({key:'|y.wav',title:'Y',audio:'y.wav',notes:null,notesText:null}));
  await removeKept(song().key);
  expect((await listKept()).map(k=>k.title)).toEqual(['Y']);
  expect(await getRecord('songs','h')).toBeTruthy();
  await removeKept('|y.wav');
  expect(await listKept()).toEqual([]);
  await removeKept('missing');
 });
 it('says "not enough space" and keeps nothing when the browser has no room',async()=>{
  await keepSong(song({title:'Existing',key:'e|e.wav',audio:'e.wav'}));
  const db=await openDatabase();
  const original=db.transaction.bind(db);
  const full=new DOMException('full','QuotaExceededError');
  vi.spyOn(db,'transaction').mockImplementation(((names:string,mode?:IDBTransactionMode)=>{
   const tx=original(names,mode);
   if(mode==='readwrite'){
    const store=tx.objectStore.bind(tx);
    tx.objectStore=((n:string)=>{const s=store(n);s.put=(()=>{queueMicrotask(()=>tx.abort());throw full}) as never;return s}) as never;
   }
   return tx;
  }) as never);
  await expect(keepSong(song())).rejects.toBeInstanceOf(NotEnoughSpace);
  vi.restoreAllMocks();
  expect((await listKept()).map(k=>k.title)).toEqual(['Existing']);
  expect(isQuotaError(full)).toBe(true);expect(isQuotaError(new Error('x'))).toBe(false);
 });
 it('asks the browser for persistent storage the first time a song is kept, and only then',async()=>{
  const persist=vi.fn(async()=>true);
  vi.stubGlobal('navigator',{storage:{persist,persisted:async()=>false}});
  await keepSong(song());
  await keepSong(song({key:'b|b.wav',audio:'b.wav'}));
  await Promise.resolve();
  expect(persist).toHaveBeenCalledTimes(1);
 });
 it('shows sizes in plain units',()=>{
  expect([keptSizeText(500),keptSizeText(2048),keptSizeText(5.5*1024*1024),keptSizeText(250*1024*1024),keptSizeText(3*1024**3)]).toEqual(['1 KB','2 KB','5.5 MB','250 MB','3.0 GB']);
 });
});

describe('the version 3 upgrade',()=>{
 it('adds the kept-songs store to a version 2 database without changing anything already saved',async()=>{
  await new Promise<void>((resolve,reject)=>{
   const r=indexedDB.open(DB_NAME,2);
   r.onupgradeneeded=()=>{for(const n of ['tracks','songs','meta'])r.result.createObjectStore(n)};
   r.onsuccess=()=>{const db=r.result,tx=db.transaction(['songs','tracks'],'readwrite');tx.objectStore('songs').put({hash:'s',name:'Old song'},'s');tx.objectStore('tracks').put({notes:[],fixes:{}},'s');tx.oncomplete=()=>{db.close();resolve()};tx.onerror=()=>reject(tx.error)};
  });
  const db=await openDatabase();
  expect(Array.from(db.objectStoreNames).sort()).toEqual(['kept','meta','songs','tracks']);
  expect((await getRecord<SongRecord>('songs','s'))?.name).toBe('Old song');
  expect(await getRecord('tracks','s')).toEqual({notes:[],fixes:{}});
  expect(await listKept()).toEqual([]);
 });
});

describe('songs picked from this device (app mode)',()=>{
 const pick=(over:Partial<Parameters<typeof keepPicked>[0]>={})=>({audio:new Blob(['0123456789'],{type:'audio/wav'}),audioName:'My Song_1.wav',audioType:'audio/wav',notesName:null,notesText:null,duration:12,now:5,...over});
 it('chooses the notes file title, else the file name without its extension',()=>{
  expect(pickedTitle('  Quimble Reel ','x.wav')).toBe('Quimble Reel');
  expect(pickedTitle('','My Song.v2.mp3')).toBe('My Song.v2');
  expect(pickedTitle(undefined,'plain')).toBe('plain');
  expect(pickedTitle(null,'01 - Tovrik Lantern.WAV')).toBe('01 - Tovrik Lantern');
 });
 it('keeps a recording with its notes, and a bare recording on its own',async()=>{
  const withTab=await keepPicked(pick({notesName:'S.fretsync-notes.json',notesText:NOTES,notesTitle:'The song'}));
  expect(withTab.key).toBe('S.fretsync-notes.json|My Song_1.wav');
  const bare=await keepPicked(pick({audioName:'Other.mp3',audio:new Blob(['xx'])}));
  expect(bare).toMatchObject({title:'Other',notes:null,notesText:null});
  const rows=await listKept();
  expect(rows.map(r=>r.title).sort()).toEqual(['Other','The song']);
  expect(await (await getKept(withTab.key))!.audioBlob.text()).toBe('0123456789');
 });
 it('does not list the same recording twice, and a tab picked later replaces the "no tab yet" copy',async()=>{
  await keepPicked(pick({now:5}));
  await keepPicked(pick({now:9}));
  expect(await listKept()).toHaveLength(1);
  expect((await listKept())[0].keptAt).toBe(5);
  await keepPicked(pick({notesName:'S.fretsync-notes.json',notesText:NOTES,now:20}));
  const rows=await listKept();
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({key:'S.fretsync-notes.json|My Song_1.wav',keptAt:5,lastOpened:20});
  await keepPicked(pick({notesName:'S.fretsync-notes.json',notesText:NOTES,now:30}));
  expect(await listKept()).toHaveLength(1);
 });
 it('a song is its file names, so a different file under the same name replaces the old copy',async()=>{
  await keepPicked(pick());
  await keepPicked(pick({audio:new Blob(['different bytes'])}));
  const rows=await listKept();
  expect(rows).toHaveLength(1);
  expect(await (await getKept(rows[0].key))!.audioBlob.text()).toBe('different bytes');
 });
 it('finds a kept song by its recording',async()=>{
  await keepPicked(pick({notesName:'S.fretsync-notes.json',notesText:NOTES}));
  expect((await findKeptByAudio('My Song_1.wav',10))?.key).toBe('S.fretsync-notes.json|My Song_1.wav');
  expect(await findKeptByAudio('My Song_1.wav',11)).toBeUndefined();
  expect(await findKeptByAudio('nope.wav',10)).toBeUndefined();
 });
 it('saves the timing into the kept notes and keeps every other field',async()=>{
  const kept=await keepPicked(pick({notesName:'S.fretsync-notes.json',notesText:'{"title":"A","notes":[],"source":"x"}'}));
  expect(await saveKeptTiming(kept.key,[[0,.25]])).toBe(true);
  expect(JSON.parse((await getKept(kept.key))!.notesText!)).toEqual({title:'A',notes:[],source:'x',timing:{points:[[0,.25]]}});
  expect(await saveKeptTiming(kept.key,[])).toBe(true);
  expect(JSON.parse((await getKept(kept.key))!.notesText!)).toEqual({title:'A',notes:[],source:'x'});
 });
 it('has no timing to save into a song without notes, or one that is not kept',async()=>{
  const bare=await keepPicked(pick());
  expect(await saveKeptTiming(bare.key,[[0,1]])).toBe(false);
  expect(await saveKeptTiming('nothing|here',[[0,1]])).toBe(false);
 });
});
