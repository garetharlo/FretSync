import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import {IDBFactory} from 'fake-indexeddb';
import {closeDatabase,getRecord,putRecord,rememberSong,updateSong,type SongRecord} from './database';
import {exportBackup,importBackup,readBackup,validateBackup} from './backup';
import {getCached,saveCached,noteKey,type Saved} from '../audio/cache';
import {parsePreparedNotes} from '../learn/preparedNotes';

const parsed=parsePreparedNotes({format:'fretsync-notes',version:1,title:'Vellum Otter Waltz',source:'Written by hand for this test',duration:12,notes:[
 {start:1,duration:.4,midi:66,string:2,fret:7},{start:2,duration:.4,midi:61,string:2,fret:2},{start:2,duration:.4,midi:56,string:3,fret:1}]});
const prepared:Saved={notes:parsed.notes,fixes:{},mix:false,prepared:parsed.meta,loop:{start:1,end:3},bars:{bpm:100,beats:4,anchor:.5}};
const song=(hash:string):SongRecord=>({hash,name:'otter.wav',type:'audio/wav',size:4,duration:12,createdAt:1,lastOpened:2,tuningName:'Standard',capo:0,speedReached:0,notes:''});
beforeEach(()=>{vi.stubGlobal('indexedDB',new IDBFactory());vi.stubGlobal('window',new EventTarget())});
afterEach(async()=>{await closeDatabase();vi.unstubAllGlobals()});

describe('prepared notes saved and reopened',()=>{
 it('saves with the song, marked as prepared, with title, source and file positions, and reads back without the file',async()=>{
  await rememberSong(song('h1'),prepared,false);
  await closeDatabase();
  const back=await getCached('h1');
  expect(back?.prepared).toEqual({title:'Vellum Otter Waltz',source:'Written by hand for this test',duration:12});
  expect(back?.notes).toHaveLength(3);
  expect(back?.notes[0].fixed).toEqual({string:4,fret:7});
  expect(back).toEqual(prepared);
 });
 it('replaces the notes of an already saved song and keeps its loop and bars',async()=>{
  const analysed:Saved={notes:[{startTime:5,duration:.3,midiPitch:64,velocity:.9,pitchBend:[]}],fixes:{},loop:{start:1,end:3},bars:{bpm:100,beats:4,anchor:.5}};
  await rememberSong(song('h2'),analysed,false);
  await saveCached('h2',prepared);
  expect(await getCached('h2')).toEqual(prepared);
  await saveCached('h2',{...analysed,notes:analysed.notes});
  expect((await getCached('h2'))?.prepared).toBeUndefined();
 });
 it('keeps corrections, loops and trainer progress on prepared notes',async()=>{
  await rememberSong(song('h3'),prepared,false);
  const key=noteKey(prepared.notes[0]);
  await updateSong('h3',{speedReached:85},{fixes:{[key]:{string:3,fret:11}},loop:{start:2,end:4}});
  const saved=await getCached('h3');
  expect(saved?.prepared?.title).toBe('Vellum Otter Waltz');
  expect(saved?.notes).toHaveLength(3);
  expect(saved?.fixes[key]).toEqual({string:3,fret:11});
  expect(saved?.loop).toEqual({start:2,end:4});
  expect((await getRecord<SongRecord>('songs','h3'))?.speedReached).toBe(85);
 });
});

describe('technique marks in storage',()=>{
 const marked=parsePreparedNotes({format:'fretsync-notes',version:1,title:'Marks',source:'made up',duration:12,notes:[
  {start:1,duration:.4,midi:66,string:2,fret:7,technique:['bend','vibrato'],bend:2},{start:2,duration:.4,midi:64,string:2,fret:5,technique:['hammer']},{start:3,duration:.4,midi:61,string:2,fret:2}]});
 const withMarks:Saved={notes:marked.notes,fixes:{},mix:false,prepared:marked.meta};
 it('keeps technique and bend through saving, reopening and a backup round-trip',async()=>{
  await rememberSong(song('m1'),withMarks,false);
  await closeDatabase();
  const back=await getCached('m1');
  expect(back?.notes.map(n=>[n.technique,n.bend])).toEqual([[['bend','vibrato'],2],[['hammer'],undefined],[undefined,undefined]]);
  const text=JSON.stringify(await exportBackup(false));
  await importBackup(JSON.parse(text),'replace',{current:1,incoming:1});
  await closeDatabase();
  expect(await getCached('m1')).toEqual(withMarks);
 });
 it('ignores damaged technique fields in a backup instead of refusing it',async()=>{
  await putRecord('songs','m2',song('m2'));
  await putRecord('tracks','m2',withMarks);
  const backup=JSON.parse(JSON.stringify(await exportBackup(false)));
  const notes=backup.tracks[0][1].notes;
  notes[0].technique='bend';notes[0].bend='wide';notes[1].technique=['hammer','wobble'];notes[2].bend=99;
  const checked=validateBackup(backup);
  const result=checked.tracks[0][1].notes;
  expect('technique' in result[0]).toBe(false);
  expect('bend' in result[0]).toBe(false);
  expect(result[1].technique).toEqual(['hammer']);
  expect('bend' in result[2]).toBe(false);
 });
});

describe('prepared notes in a backup',()=>{
 it('keeps the covers range through save, reopen and a backup round-trip, and rejects a bad one',async()=>{
  const partial:Saved={...prepared,prepared:{...parsed.meta,covers:{start:1,end:6}}};
  await rememberSong(song('h6'),partial,false);
  await closeDatabase();
  expect((await getCached('h6'))?.prepared?.covers).toEqual({start:1,end:6});
  const text=JSON.stringify(await exportBackup(false));
  await importBackup(JSON.parse(text),'replace',{current:1,incoming:1});
  expect((await getCached('h6'))?.prepared?.covers).toEqual({start:1,end:6});
  const bad=JSON.parse(text);bad.tracks[0][1].prepared.covers={start:5,end:2};
  expect(()=>validateBackup(bad)).toThrow();
 });
 it('round-trips a song with prepared notes through export, file text and import',async()=>{
  await putRecord('songs','h4',song('h4'));
  await putRecord('tracks','h4',prepared);
  const text=JSON.stringify(await exportBackup(false));
  const backup=await readBackup(new Blob([text]));
  await importBackup({...backup,tracks:[],songs:[]},'replace',{current:1,incoming:0});
  expect(await getCached('h4')).toBeUndefined();
  await importBackup(JSON.parse(text),'replace',{current:0,incoming:1});
  await closeDatabase();
  expect(await getCached('h4')).toEqual(prepared);
 });
 it('still imports an older backup that has none of the new fields',async()=>{
  const old:Saved={notes:[{startTime:0,duration:.5,midiPitch:60,velocity:.8,pitchBend:[]}],fixes:{},loop:{start:0,end:1}};
  const backup={format:'fretsync-backup',schemaVersion:2,createdAt:'2026-11-17T12:00:00.000Z',tracks:[['old',old]],songs:[['old',song('old')]],meta:[]};
  await importBackup(JSON.parse(JSON.stringify(backup)),'replace',{current:0,incoming:1});
  const restored=await getCached('old');
  expect(restored).toEqual(old);
  expect(restored?.prepared).toBeUndefined();
 });
 it('rejects damaged prepared fields without touching the library',async()=>{
  await putRecord('songs','h5',song('h5'));
  await putRecord('tracks','h5',prepared);
  const good=await exportBackup(false);
  const damage=(change:(saved:any)=>void)=>{const copy=structuredClone(good);change(copy.tracks[0][1]);return copy};
  expect(()=>validateBackup(damage(s=>{s.prepared={title:5,source:'',duration:1}}))).toThrow();
  expect(()=>validateBackup(damage(s=>{s.prepared={title:'',source:'',duration:-1}}))).toThrow();
  expect(()=>validateBackup(damage(s=>{s.notes[0].fixed={string:9,fret:1}}))).toThrow();
  expect(()=>validateBackup(damage(s=>{s.notes[0].fixed={string:1,fret:30}}))).toThrow();
  await expect(importBackup(damage(s=>{s.prepared=null}),'replace',{current:1,incoming:1})).rejects.toThrow();
  expect(await getCached('h5')).toEqual(prepared);
 });
});

describe('line-up with the recording in storage',()=>{
 const lined:Saved={...prepared,timing:{points:[[1,1.35],[2,2.5]]}};
 it('keeps the owner points through saving, a practice update and a backup round trip',async()=>{
  await rememberSong(song('t1'),lined,false);
  await updateSong('t1',{},{loop:{start:1,end:2}});
  expect((await getCached('t1'))?.timing).toEqual({points:[[1,1.35],[2,2.5]]});
  await updateSong('t1',{},{timing:{points:[[1,1.4]]}});
  expect((await getCached('t1'))?.timing).toEqual({points:[[1,1.4]]});
  const text=JSON.stringify(await exportBackup(false));
  await importBackup(JSON.parse(text),'replace',{current:1,incoming:1});
  await closeDatabase();
  expect((await getCached('t1'))?.timing).toEqual({points:[[1,1.4]]});
 });
 it('drops damaged points in a backup instead of refusing it',async()=>{
  await putRecord('songs','t2',song('t2'));
  await putRecord('tracks','t2',lined);
  const good=await exportBackup(false);
  const damaged=structuredClone(good);
  (damaged.tracks[0][1] as any).timing={points:[[5,6],[3,9],'x']};
  const clean=validateBackup(damaged);
  expect((clean.tracks[0][1] as Saved).timing).toEqual({points:[[3,9]]});
  const gone=structuredClone(good);(gone.tracks[0][1] as any).timing='nope';
  expect((validateBackup(gone).tracks[0][1] as Saved).timing).toBeUndefined();
 });
});
