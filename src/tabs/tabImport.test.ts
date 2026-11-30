/** "Add a tab file", with made-up files only: a capo tab, a recording synthesised to match it, and made-up values. */
import {beforeEach,afterEach,describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {IDBFactory} from 'fake-indexeddb';
import {CAPO,LEAD,playedNotes,waveBytes} from '../../scripts/fixtures/made-up-capo.mjs';
import {TUNING_PRESETS} from '../app/settings';
import {noteKey,type Saved} from '../audio/cache';
import {planNotes} from '../learn/notePlan';
import {parsePreparedNotes} from '../learn/preparedNotes';
import {setupForTab,tabPositionsFit} from '../learn/tabTuning';
import {laneNotes} from '../learn/tabLane';
import {lineUp} from '../lineup';
import {closeDatabase,getRecord,putRecord,type SongRecord} from '../storage/database';
import {exportBackup,importBackup,readBackup,validateBackup} from '../storage/backup';
import {mergeTies} from './lineUpAdapter';
import {buildNotesDocument,toTabNotes} from './notesDocument';
import {readTab,trackInfos} from './readTab';
import {notesFromNut,partTuning,savedCapo,sixStringParts,sortPicked} from './tabImport';

const fixture=(name:string)=>new Uint8Array(readFileSync(new URL('./fixtures/'+name,import.meta.url)));
const capoTab=()=>readTab(fixture('made-up-3-capo.gp'),{track:0});
/** The tab built into a notes file the way the app does it, with the notes at the tab's own times. */
async function document(){
 const tab=await capoTab(),{tuning,capo}=partTuning(tab);
 return buildNotesDocument({title:'Made up',audioName:'made-up.wav',duration:30,tuning,capo:savedCapo(capo),
  outcome:{engine:'engine',knots:[],extRatio:1,confidence:.5,sections:[],unconfirmed:[],fit:{ratio:1,offset:0},warnings:[],
   notes:notesFromNut(mergeTies(toTabNotes(tab.notes)),tuning,capo)}});
}

describe('which picked file is which',()=>{
 const file=(name:string,type='')=>({name,type});
 it('takes one recording and one Guitar Pro file in either order, with every Guitar Pro ending',()=>{
  for(const ending of ['gp3','gp4','gp5','gpx','gp','GP5'])
   expect(sortPicked([file('a.'+ending),file('a.mp3','audio/mpeg')])).toMatchObject({tab:{name:'a.'+ending},audio:{name:'a.mp3'},other:false});
  expect(sortPicked([file('a.gp')])).toMatchObject({tab:{name:'a.gp'},audio:undefined,other:false});
 });
 it('refuses anything else, or two of a kind',()=>{
  expect(sortPicked([file('a.pdf','application/pdf')]).other).toBe(true);
  expect(sortPicked([file('a.gp'),file('b.gp5')]).other).toBe(true);
  expect(sortPicked([file('a.wav'),file('b.mp3'),file('a.gp')]).other).toBe(true);
 });
});

describe('a tab with a capo',()=>{
 it('only offers six-string parts, with the lead part recommended',async()=>{
  const parts=sixStringParts(trackInfos((await readTab(fixture('made-up-3-capo.gp'))).tracks).tracks);
  expect(parts.map(p=>[p.name,p.usable,p.recommended])).toEqual([['Lead guitar',true,true],['Rhythm guitar',true,false],['Bass',false,false]]);
 });
 it('keeps the tuning and capo, with frets counted from the nut in the notes file',async()=>{
  const {doc}=await document();
  expect(doc.capo).toBe(CAPO);
  expect(doc.tuning).toEqual([64,59,55,50,45,40]);
  expect(doc.notes.map(n=>[n.fret,n.string,n.midi])).toEqual(playedNotes().map(n=>[n.fret+CAPO,n.string,n.midi]));
  const {meta}=parsePreparedNotes(doc);
  expect(meta.capo).toBe(CAPO);
  expect(setupForTab(meta,TUNING_PRESETS.Standard)).toEqual({tuningName:'Standard',capo:CAPO,customTuning:TUNING_PRESETS.Standard});
 });
 it('shows every note on the string and fret the tab writes',async()=>{
  const file=parsePreparedNotes((await document()).doc);
  const sounding=TUNING_PRESETS.Standard.map(n=>n+CAPO),fit=tabPositionsFit(file.meta,TUNING_PRESETS.Standard,CAPO);
  expect(fit).toBe(CAPO);
  const saved:Saved={notes:file.notes,fixes:{},prepared:file.meta};
  const plan=planNotes(saved,false,'everything',undefined,sounding,'Auto',22-CAPO,false,fit);
  expect(plan.dropped).toBe(0);
  const shown=[...plan.notes].sort((a,b)=>a.startTime-b.startTime);
  // The app counts frets from the capo, as the tab does; its string 0 is the low E.
  expect(shown.map(n=>[n.position!.fret,6-n.position!.string])).toEqual(LEAD.map(([fret,string])=>[fret,string]));
  expect(laneNotes(shown,0).map(n=>[n.fret,n.row])).toEqual(LEAD.map(([fret,string])=>[fret,string-1]));
  expect(new Set(shown.map(noteKey)).size).toBe(LEAD.length);
  // With the capo taken off in the app, the file's positions no longer apply.
  expect(tabPositionsFit(file.meta,TUNING_PRESETS.Standard,0)).toBe(false);
 });
 it('lines up with the matching made-up recording',async()=>{
  const wave=waveBytes(),view=new DataView(wave.buffer,wave.byteOffset+44,wave.byteLength-44);
  const audio=Float32Array.from({length:view.byteLength/2},(_,i)=>view.getInt16(i*2,true)/32768);
  const tab=await capoTab();
  const result=lineUp({tabNotes:mergeTies(toTabNotes(tab.notes)),tabTotalSeconds:tab.total_seconds,audio,sampleRate:22050});
  const want=playedNotes();
  expect(result.notes).toHaveLength(want.length);
  expect(Math.max(...result.notes.map((n,i)=>Math.abs(n.start-want[i].start)))).toBeLessThan(.15);
 },60000);
});

describe('pitch that does not match the string and fret',()=>{
 const note=(string:number,fret:number,midi:number)=>({start:0,duration:1,string,fret,midi,technique:[],pass:0,bar:1});
 const track={index:0,name:'G',strings:6,tuning:[64,59,55,50,45,40],capo:2};
 it('follows a part whose pitch is shifted as a whole',()=>{
  expect(partTuning({track,notes:[note(1,0,65),note(6,3,44)]}).tuning).toEqual([63,58,54,49,44,39]);
 });
 it('shows a harmonic where it is fingered',()=>{
  const [n]=notesFromNut([{start:0,duration:1,string:1,fret:7,midi:83,technique:['harmonic']}],[64,59,55,50,45,40],2);
  expect([n.fret,n.midi]).toEqual([9,73]);
 });
 it('saves no capo above the highest the app can set',()=>{
  expect([savedCapo(0),savedCapo(2),savedCapo(12),savedCapo(13)]).toEqual([0,2,12,0]);
 });
});

describe('a tab-file song in a backup',()=>{
 beforeEach(()=>{vi.stubGlobal('indexedDB',new IDBFactory());vi.stubGlobal('window',new EventTarget())});
 afterEach(async()=>{await closeDatabase();vi.unstubAllGlobals()});
 it('comes back with its notes, tuning and capo',async()=>{
  const file=parsePreparedNotes((await document()).doc);
  const saved:Saved={notes:file.notes,fixes:{},mix:false,prepared:file.meta};
  const song:SongRecord={hash:'made-up',name:'made-up.wav',type:'audio/wav',size:4,duration:30,createdAt:1,lastOpened:2,tuningName:'Standard',capo:CAPO,notes:''};
  await putRecord('tracks','made-up',saved);
  await putRecord('songs','made-up',song);
  const backup=await readBackup(new Blob([JSON.stringify(await exportBackup(false))]));
  await closeDatabase();vi.stubGlobal('indexedDB',new IDBFactory());
  await importBackup(backup,'merge');
  expect(await getRecord('tracks','made-up')).toEqual(saved);
  expect(await getRecord('songs','made-up')).toEqual(song);
 });
 it('drops a damaged capo and keeps the rest',()=>{
  const track:Saved={notes:[],fixes:{},prepared:{title:'t',source:'s',duration:1,capo:40}};
  const checked=validateBackup({format:'fretsync-backup',schemaVersion:2,createdAt:'',meta:[],
   songs:[['a',{hash:'a',name:null,type:'',size:0,duration:1,createdAt:0,lastOpened:0,tuningName:'Standard',capo:0,notes:''}]],tracks:[['a',track]]});
  expect(checked.tracks[0][1].prepared).toEqual({title:'t',source:'s',duration:1});
 });
});
