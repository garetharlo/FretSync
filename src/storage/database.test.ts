import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import {IDBFactory} from 'fake-indexeddb';
import {openDatabase,closeDatabase,getRecord,putRecord,entries,DB_NAME,getSettings,saveSettings,rememberSong,updateSong,type SongRecord} from './database';
import {canUndoReplace,exportBackup,importBackup,previewBackup,readBackup,undoReplace,validateBackup} from './backup';
import type {Saved} from '../audio/cache';
import {DEFAULT_SETTINGS} from '../app/settings';
const saved:Saved={notes:[{startTime:0,duration:.5,midiPitch:60,velocity:.8,pitchBend:[]}],fixes:{'0.00000:60':{string:3,fret:5}},loop:{start:0,end:1}};
const song=(hash:string,name='My song'):SongRecord=>({hash,name,type:'audio/wav',size:4,duration:1,createdAt:1,lastOpened:2,tuningName:'Standard',capo:0,speedReached:85,notes:'Keep the first phrase slow.'});
beforeEach(()=>{vi.stubGlobal('indexedDB',new IDBFactory());vi.stubGlobal('window',new EventTarget())});afterEach(async()=>{await closeDatabase();vi.unstubAllGlobals()});
describe('saved-data migrations and backups',()=>{
 it('upgrades the original database without changing notes, fixes or loops',async()=>{await new Promise<void>((resolve,reject)=>{const r=indexedDB.open(DB_NAME,1);r.onupgradeneeded=()=>r.result.createObjectStore('tracks');r.onsuccess=()=>{const db=r.result,tx=db.transaction('tracks','readwrite');tx.objectStore('tracks').put(saved,'legacy');tx.oncomplete=()=>{db.close();resolve()};tx.onerror=()=>reject(tx.error)}});await openDatabase();expect(await getRecord('tracks','legacy')).toEqual(saved);expect((await getRecord<SongRecord>('songs','legacy'))?.name).toBeNull();expect((await getRecord<SongRecord>('songs','legacy'))?.duration).toBe(1);expect((await getRecord<any>('meta','migration')).to).toBe(2)});
 it('exports and restores all saved metadata without audio',async()=>{await putRecord('tracks','one',saved);await putRecord('songs','one',{...song('one'),audio:new Blob(['abcd'],{type:'audio/wav'})});await saveSettings({...DEFAULT_SETTINGS,leftHanded:true,capo:3});const backup=await exportBackup(false);expect(backup.songs[0][1].audio).toBeUndefined();await putRecord('tracks','extra',saved);await importBackup(backup,'replace',{current:1,incoming:1});expect((await entries('tracks')).map(([key])=>key)).toEqual(['one']);expect(await getRecord('tracks','one')).toEqual(saved);expect((await getRecord<SongRecord>('songs','one'))?.audio).toBeUndefined();expect((await getSettings()).leftHanded).toBe(true);expect((await getSettings()).capo).toBe(3)});
 it('round-trips original audio as part of a single backup',async()=>{await putRecord('songs','one',{...song('one'),audio:new Blob(['abcd'],{type:'audio/wav'})});const backup=await exportBackup(true);expect(backup.songs[0][1].audio?.base64).toBe('YWJjZA==');await importBackup(backup,'replace',{current:1,incoming:1});const restored=await getRecord<SongRecord>('songs','one');expect(await restored?.audio?.text()).toBe('abcd');expect(restored?.audio?.type).toBe('audio/wav')});
 it.each([8,40])('exports, reads and byte-compares %i MiB of backup audio',async mib=>{
  const bytes=Buffer.allocUnsafe(mib*1024*1024);
  for(let i=0;i<bytes.length;i++)bytes[i]=(i^(i>>>9)^(i>>>21))&255;
  await putRecord('songs','large',{...song('large'),size:bytes.length,audio:new Blob([bytes],{type:'audio/wav'})});
  const file=new Blob([JSON.stringify(await exportBackup(true))]);
  const backup=await readBackup(file);
  await importBackup(backup,'replace',{current:1,incoming:1});
  const restored=await getRecord<SongRecord>('songs','large');
  expect(restored?.audio?.type).toBe('audio/wav');
  expect(Buffer.from(await restored!.audio!.arrayBuffer()).compare(bytes)).toBe(0);
 },25000);
 it('keeps corrections, A/B and bars if another import initialized that track first',async()=>{
  const original:Saved={...saved,bars:{bpm:100,beats:4,anchor:.2}};
  await rememberSong(song('once'),original,false);
  await rememberSong(song('once'),{notes:[],fixes:{}},false);
  expect(await getRecord('tracks','once')).toEqual(original);
 });
 it('merges edits from two tabs holding the same starting copy',async()=>{
  await rememberSong(song('shared'),saved,false);
  const a=(await getRecord<Saved>('tracks','shared'))!,b=(await getRecord<Saved>('tracks','shared'))!;
  expect(a).toEqual(b);
  await Promise.all([
   updateSong('shared',{}, {fixes:{...a.fixes,'0.00000:60':'deleted'}}),
   updateSong('shared',{}, {bars:{bpm:120,beats:4,anchor:b.loop!.start}}),
  ]);
  expect(await getRecord('tracks','shared')).toEqual({...saved,fixes:{'0.00000:60':'deleted'},bars:{bpm:120,beats:4,anchor:0}});
 });
 it('restores a pre-grid version 2 backup and preserves its manual A/B loop',async()=>{
  const old={format:'fretsync-backup',schemaVersion:2,createdAt:'2026-11-17T12:00:00.000Z',tracks:[['old',saved]],songs:[['old',song('old')]],meta:[]};
  await importBackup(JSON.parse(JSON.stringify(old)),'replace',{current:0,incoming:1});
  const restored=await getRecord<Saved>('tracks','old');
  expect(restored?.bars).toBeUndefined();
  expect(restored?.loop).toEqual({start:0,end:1});
 });
 it('round-trips song tempo, meter, anchor and a manually nudged loop through backup',async()=>{
  const practiced:Saved={...saved,bars:{bpm:112.5,beats:6,anchor:.5},loop:{start:.55,end:3.7}};
  await putRecord('songs','one',{...song('one'),duration:12});
  await putRecord('tracks','one',practiced);
  const exported=await exportBackup(false);
  expect(exported.tracks).toEqual([['one',practiced]]);
  await importBackup({...exported,tracks:[],songs:[]},'replace',{current:1,incoming:0});
  expect(await getRecord('tracks','one')).toBeUndefined();
  await importBackup(JSON.parse(JSON.stringify(exported)),'replace',{current:0,incoming:1});
  await closeDatabase();
  expect(await getRecord('tracks','one')).toEqual(practiced);
 });
 it('rejects invalid bar grids without touching a saved song',async()=>{
  await putRecord('songs','one',song('one'));
  await putRecord('tracks','one',saved);
  const exported=await exportBackup(false);
  for(const bars of [null,{bpm:0,beats:4,anchor:0},{bpm:120,beats:5,anchor:0},{bpm:120,beats:4,anchor:2}]){
   const invalid={...exported,tracks:[['one',{...saved,bars}]]};
   await expect(importBackup(invalid,'replace',{current:1,incoming:1})).rejects.toThrow('incomplete');
  }
  expect(await getRecord('tracks','one')).toEqual(saved);
 });
 it('merge keeps local fixes/settings but can fill missing audio',async()=>{await putRecord('tracks','one',saved);await putRecord('songs','one',{...song('one'),audio:new Blob(['abcd'])});const backup=await exportBackup(true);await putRecord('tracks','one',{...saved,fixes:{'0.00000:60':'deleted'}});await putRecord('songs','one',song('one','Local title'));await saveSettings({...DEFAULT_SETTINGS,capo:4});await importBackup(backup,'merge');expect((await getRecord<Saved>('tracks','one'))?.fixes['0.00000:60']).toBe('deleted');expect((await getSettings()).capo).toBe(4);expect((await getRecord<SongRecord>('songs','one'))?.name).toBe('Local title');expect(await(await getRecord<SongRecord>('songs','one'))?.audio?.text()).toBe('abcd')});
 it('rejects malformed backups before any changes',async()=>{await putRecord('tracks','one',saved);const before=await exportBackup(false);const invalid=structuredClone(before);invalid.tracks[0][1].notes[0].midiPitch=999;await expect(importBackup(invalid,'replace')).rejects.toThrow();expect(await getRecord('tracks','one')).toEqual(saved);expect(()=>validateBackup({...before,schemaVersion:999})).toThrow()});
 it('rejects duplicate keys and unsafe saved-fix keys',async()=>{await putRecord('tracks','one',saved);const b=await exportBackup(false);expect(()=>validateBackup({...b,tracks:[b.tracks[0],b.tracks[0]]})).toThrow();const invalid=structuredClone(b);invalid.tracks[0][1].fixes=JSON.parse('{"__proto__":{"fret":1,"string":0}}');expect(()=>validateBackup(invalid)).toThrow()});
 it('rejects orphaned and truncated backups without changing the library',async()=>{
  await putRecord('songs','one',song('one'));
  await putRecord('tracks','one',saved);
  const backup=await exportBackup(false);
  const confirmation={current:1,incoming:0};
  await expect(importBackup({...backup,songs:[]},'replace',confirmation)).rejects.toThrow('incomplete');
  await expect(readBackup(new Blob([JSON.stringify(backup).slice(0,-1)]))).rejects.toThrow();
  expect(await getRecord('tracks','one')).toEqual(saved);
  expect(await getRecord('songs','one')).toEqual(song('one'));
  expect(await canUndoReplace()).toBe(false);
 });

 it.each(['trackless song','empty library'])('requires confirmed counts to replace with a %s',async variant=>{
  await putRecord('songs','one',song('one'));
  await putRecord('tracks','one',saved);
  const backup=await exportBackup(false);
  backup.tracks=[];
  backup.songs=variant==='empty library'?[]:[['two',{...song('two'),audio:undefined}]];
  const incoming=backup.songs.length;
  expect(await previewBackup(backup,'replace')).toEqual({current:1,incoming,audio:0});
  await expect(importBackup(backup,'replace')).rejects.toThrow('Confirm');
  await expect(importBackup(backup,'replace',{current:0,incoming})).rejects.toThrow('changed');
  expect(await getRecord('tracks','one')).toEqual(saved);
  expect(await canUndoReplace()).toBe(false);
  await importBackup(backup,'replace',{current:1,incoming});
  expect((await entries('songs')).map(([key])=>key)).toEqual(backup.songs.map(([key])=>key));
  expect(await entries('tracks')).toEqual([]);
 });

 it('persists an exact undo of Replace across a database reopen and excludes recovery from exports',async()=>{
  const original={...song('one'),audio:new Blob(['original samples'],{type:'audio/wav'})};
  await putRecord('songs','one',original);
  await putRecord('tracks','one',saved);
  await saveSettings({...DEFAULT_SETTINGS,onboarded:true,capo:4});
  await putRecord('meta','metronome',{bpm:92});
  const before=await exportBackup(true);
  const empty={...before,tracks:[],songs:[],meta:[]};
  await importBackup(empty,'replace',{current:1,incoming:0});
  expect((await exportBackup(true)).meta).toEqual([]);
  await closeDatabase();
  expect(await canUndoReplace()).toBe(true);
  expect(await undoReplace()).toBe(true);
  const after=await exportBackup(true);
  expect({...after,createdAt:before.createdAt}).toEqual(before);
  expect(await canUndoReplace()).toBe(false);
 });

});
