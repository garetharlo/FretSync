import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {IDBFactory} from 'fake-indexeddb';
import {SettingsStore} from '../app/settingsStore';
import {songCopy} from '../content/en';
import {closeDatabase,entries,getRecord,openDatabase,rememberSong,updateSong,type SongRecord} from '../storage/database';
import {SongImport,SongImportError} from './songImport';
import {SongSelection} from './songSelection';

const song=(hash:string,tuningName='Standard',capo=0):SongRecord=>({
 hash,name:hash+'.wav',type:'audio/wav',size:4,duration:1,lastOpened:1,createdAt:1,tuningName,capo,speedReached:75,
 notes:''
});

beforeEach(()=>{
 vi.stubGlobal('indexedDB',new IDBFactory());
 vi.stubGlobal('window',new EventTarget());
 vi.spyOn(console,'warn').mockImplementation(()=>{});
});
afterEach(async()=>{await closeDatabase();vi.restoreAllMocks();vi.unstubAllGlobals()});

describe('song transitions and explicit guitar edits',()=>{
 it('opens Standard A, Drop D B, then A again without writing to either song',async()=>{
  const settings=new SettingsStore();
  const selection=new SongSelection(settings);
  const a=song('a'),b=song('b','Drop D',2);
  await rememberSong(a,undefined,false);
  await rememberSong(b,undefined,false);
  const settingsAtPublish:string[]=[];
  settings.subscribe(()=>settingsAtPublish.push(selection.hash));
  selection.activate(a);
  selection.activate(b);
  selection.activate((await getRecord<SongRecord>('songs','a'))!);
  expect(settingsAtPublish).toEqual(['a','b','a']);
  expect(settings.value).toMatchObject({tuningName:'Standard',capo:0});
  expect(await getRecord('songs','a')).toEqual(a);
  expect(await getRecord('songs','b')).toEqual(b);
 });

 it('applies an explicit Settings edit to the loaded song and leaves the other song intact',async()=>{
  const settings=new SettingsStore();
  const selection=new SongSelection(settings);
  const a=song('a'),b=song('b','Drop D',2);
  await rememberSong(a,undefined,false);
  await rememberSong(b,undefined,false);
  selection.activate(a);
  const editing=selection.edit({tuningName:'Open G',capo:3});
  selection.activate(b);
  await editing;
  expect(await getRecord('songs','b')).toEqual(b);
  selection.activate((await getRecord<SongRecord>('songs','a'))!);
  expect(settings.value).toMatchObject({tuningName:'Open G',capo:3});
 });
 it('rejects a form still bound to A after B becomes active',async()=>{
  const settings=new SettingsStore(),selection=new SongSelection(settings);
  const a=song('a'),b=song('b','Drop D',2);
  await rememberSong(a,undefined,false);
  await rememberSong(b,undefined,false);
  selection.activate(a);
  const formHash=selection.identity!.hash;
  selection.activate(b);
  expect(await selection.edit({tuningName:'Open G',capo:7},formHash)).toBe(false);
  expect(selection.identity).toEqual({hash:'b',name:'b.wav'});
  expect(await getRecord('songs','b')).toEqual(b);
  expect(settings.value).toMatchObject({tuningName:'Drop D',capo:2});
 });
 it('queues the next physical file read after Cancel and commits only the new file',async()=>{
  const importer=new SongImport(),commit=vi.fn(),report=vi.fn(),finish=vi.fn(),waiting=vi.fn();
  let release!:()=>void;
  const reading=new Promise<string>(resolve=>{release=()=>resolve('A')});
  const first=importer.run(current=>importer.readFile(current,()=>reading,waiting),commit,report,()=>false,finish);
  importer.cancel();
  const readB=vi.fn(async()=>'B');
  const second=importer.run(current=>importer.readFile(current,readB,waiting),commit,report,()=>false,finish);
  expect(waiting).toHaveBeenCalledOnce();
  expect(readB).not.toHaveBeenCalled();
  release();
  await Promise.all([first,second]);
  expect(readB).toHaveBeenCalledOnce();
  expect(commit).toHaveBeenCalledExactlyOnceWith('B');
 });

 it('discards A when its preparation finishes after B and saves edits only under B',async()=>{
  const importJob=new SongImport();
  const selection=new SongSelection(new SettingsStore());
  let resolveSlow!:(song:SongRecord)=>void;
  const slow=new Promise<SongRecord>(resolve=>{resolveSlow=resolve});
  const report=vi.fn(),finish=vi.fn();
  const saves:Promise<void>[]=[];
  const commit=(record:SongRecord)=>{
   selection.activate(record);
   saves.push(rememberSong(record,undefined,false));
  };
  const first=importJob.run(()=>slow,commit,report,()=>!!selection.hash,finish);
  await importJob.run(async()=>song('b'),commit,report,()=>!!selection.hash,finish);
  resolveSlow(song('a'));
  await first;
  await Promise.all(saves);
  await updateSong(selection.hash,{},{
   notes:[],fixes:{'0.10000:60':'deleted'},loop:{start:.2,end:.8}
  });
  expect(selection.hash).toBe('b');
  expect((await entries('songs')).map(([key])=>key)).toEqual(['b']);
  expect(await getRecord('tracks','a')).toBeUndefined();
  expect(await getRecord('tracks','b')).toMatchObject({fixes:{'0.10000:60':'deleted'}});
  expect(report).not.toHaveBeenCalled();
  expect(finish).toHaveBeenCalledTimes(1);
 });

 it('keeps the complete previous recording and explains it when decoding a new file fails',async()=>{
  const previous={hash:'demo',filename:'demo.wav',audio:{},notes:[60],loop:[.2,.8]};
  let loaded=previous;
  const report=vi.fn(),finish=vi.fn();
  await new SongImport().run<typeof previous>(async()=>{
   throw new SongImportError(songCopy.unsupported('wav'));
  },song=>{loaded=song},report,()=>!!loaded,finish);
  expect(loaded).toBe(previous);
  expect(report).toHaveBeenCalledWith(songCopy.unsupported('wav')+' Your previous song is still loaded.');
  expect(finish).toHaveBeenCalledOnce();
 });
});

describe('session settings',()=>{
 it('keeps onboarding and subsequent edits usable when the first save fails',async()=>{
  const db=await openDatabase();
  const settings=new SettingsStore();
  await settings.init();
  const transaction=vi.spyOn(db,'transaction').mockImplementation(()=>{
   throw new DOMException('No space','QuotaExceededError');
  });
  settings.onStorageUnavailable=vi.fn();
  const first=settings.set({onboarded:true,leftHanded:true});
  expect(settings.value.onboarded).toBe(true);
  await first;
  await settings.set({referenceA:432});
  expect(settings.value).toMatchObject({onboarded:true,leftHanded:true,referenceA:432});
  expect(settings.sessionOnly).toBe(true);
  expect(settings.onStorageUnavailable).toHaveBeenCalledOnce();
  expect(transaction).toHaveBeenCalledOnce();
 });

 it('falls back to defaults and keeps edits in memory when storage cannot even open',async()=>{
  vi.spyOn(indexedDB,'open').mockImplementation(()=>{throw new DOMException('Blocked','SecurityError')});
  const settings=new SettingsStore();
  settings.onStorageUnavailable=vi.fn();
  await settings.init();
  await settings.set({onboarded:true,capo:2});
  expect(settings.value).toMatchObject({onboarded:true,capo:2});
  expect(settings.sessionOnly).toBe(true);
  expect(settings.onStorageUnavailable).toHaveBeenCalledOnce();
 });
});
