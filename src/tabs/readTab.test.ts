import {describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {readTab,trackInfos,defaultPart,ReadTabError,type TabNoteRaw,type TabPart} from './readTab';

const fixture=(name:string)=>new Uint8Array(readFileSync(new URL('./fixtures/'+name,import.meta.url)));
const expected=(name:string)=>JSON.parse(readFileSync(new URL('./fixtures/'+name+'.json',import.meta.url),'utf8'));
const find=(notes:TabNoteRaw[],where:Partial<TabNoteRaw>)=>notes.filter(n=>Object.entries(where).every(([k,v])=>(n as unknown as Record<string,unknown>)[k]===v));

describe('readTab on the made-up Guitar Pro files (the same values as the laptop reader)',()=>{
 it('made-up-1.gp5 equals the laptop reader output, field for field',async()=>{
  const got=await readTab(fixture('made-up-1.gp5'),{fileName:'C:/x/made-up-1.gp5'});
  const want=expected('made-up-1.gp5');
  expect(got).toEqual(want);
 });
 it('made-up-2.gp equals the laptop reader output, field for field',async()=>{
  const got=await readTab(fixture('made-up-2.gp'),{fileName:'made-up-2.gp'});
  expect(got).toEqual(expected('made-up-2.gp'));
 });
 it('gp5: 11 notes; bar 1 at 120 bpm; tempo change makes bar 2 start at 2.0 s with beats 1 s apart',async()=>{
  const {notes}=await readTab(fixture('made-up-1.gp5'));
  expect(notes).toHaveLength(11);
  expect(notes.slice(0,4).map(n=>n.start)).toEqual([0,0.5,1,1.5]);
  expect(notes.slice(0,4).every(n=>n.duration===0.5)).toBe(true);
  expect(notes.slice(4,8).map(n=>n.start)).toEqual([2,3,4,5]);
  expect(notes.slice(4,8).every(n=>n.duration===1)).toBe(true);
 });
 it('gp5: string 1 is the high E (fret 3 = midi 67); string 6 fret 0 = midi 40',async()=>{
  const {notes}=await readTab(fixture('made-up-1.gp5'));
  expect([notes[0].string,notes[0].fret,notes[0].midi]).toEqual([1,3,67]);
  expect(find(notes,{string:6,fret:0})[0].midi).toBe(40);
 });
 it('gp5: hammer, bend of 2 semitones, tie, palm mute, dead, slide, harmonic and vibrato are flagged',async()=>{
  const {notes}=await readTab(fixture('made-up-1.gp5'));
  expect(find(notes,{start:1})[0].technique).toEqual(['hammer']);
  expect(find(notes,{start:1.5})[0].bend).toBe(2);
  expect(find(notes,{start:1.5})[0].technique).toContain('bend');
  expect(find(notes,{start:3})[0].technique).toContain('tie');
  expect(find(notes,{start:4})[0].technique).toContain('palm_mute');
  expect(find(notes,{start:5})[0].technique).toContain('dead');
  expect(find(notes,{start:6})[0].technique).toContain('slide');
  expect(find(notes,{start:8})[0].technique).toEqual(expect.arrayContaining(['harmonic','vibrato']));
 });
 it('gp: the repeat is unrolled (17 notes, 7 bars played) and tempo changes are honoured',async()=>{
  const out=await readTab(fixture('made-up-2.gp'));
  expect(out.notes).toHaveLength(17);
  expect(out.bars_played).toBe(7);
  expect(find(out.notes,{start:10})).not.toHaveLength(0);
  expect(find(out.notes,{start:12})[0].duration).toBe(1);
  const last=find(out.notes,{start:20})[0];
  expect([last.duration,last.midi]).toEqual([4,76]);
  expect(find(out.notes,{start:0.5})[0].technique).toContain('hammer');
  expect(find(out.notes,{start:1})[0].bend).toBe(2);
  expect(find(out.notes,{start:2})[0].technique).toContain('tie');
  expect(find(out.notes,{start:3})[0].technique).toContain('vibrato');
  expect(find(out.notes,{start:4})[0].technique).toContain('dead');
 });
 it('a part can be asked for by number or by name; an unknown one is refused like read_tab.mjs (code 4)',async()=>{
  const byNumber=await readTab(fixture('made-up-1.gp5'),{track:0});
  const byName=await readTab(fixture('made-up-1.gp5'),{track:'guitar'});
  expect(byName.notes).toEqual(byNumber.notes);
  await expect(readTab(fixture('made-up-1.gp5'),{track:'banjo'})).rejects.toMatchObject({code:4});
  await expect(readTab(fixture('made-up-1.gp5'),{track:7})).rejects.toBeInstanceOf(ReadTabError);
 });
 it('bytes that are not a tab are refused with code 3',async()=>{
  await expect(readTab(new Uint8Array(200).fill(7))).rejects.toMatchObject({code:3});
 });
 it('the parts list marks the guitar part usable and recommended',async()=>{
  const out=await readTab(fixture('made-up-1.gp5'));
  expect(trackInfos(out.tracks)).toEqual({tracks:[{index:0,name:'Test Guitar',strings:6,notes:11,drums:false,usable:true,recommended:true}],recommended:0});
 });
});

describe('the default part rule (as read_tab.mjs)',()=>{
 const part=(index:number,name:string,over:Partial<TabPart>={}):TabPart=>({index,name,strings:6,percussion:false,tuning:[64,59,55,50,45,40],capo:0,notes:100,single:10,beats:50,...over});
 it('prefers the guitar-like part with the most single-note beats, never bass or drums',()=>{
  const list=[part(0,'Bass',{strings:4,tuning:[43,38,33,28],single:500}),part(1,'Drums',{percussion:true,strings:0,tuning:[],single:900}),part(2,'Rhythm',{single:20}),part(3,'Lead',{single:300})];
  expect(defaultPart(list)?.index).toBe(3);
  const info=trackInfos(list);
  expect(info.recommended).toBe(3);
  expect(info.tracks.map(t=>[t.usable,t.recommended])).toEqual([[true,false],[false,false],[true,false],[true,true]]);
 });
 it('falls back to any stringed non-drum part, and says nothing is recommended when the chosen one has no notes',()=>{
  const list=[part(0,'Bass guitar',{strings:4,tuning:[43,38,33,28],single:5,notes:0})];
  expect(defaultPart(list)?.index).toBe(0);
  expect(trackInfos(list).recommended).toBeNull();
  expect(defaultPart([part(0,'Drums',{percussion:true,strings:0})])).toBeUndefined();
 });
});

describe('an empty or odd track does not make the file unreadable',()=>{
 it('skips a track with no staves and still reads the others',async()=>{
  const at=await import('@coderline/alphatab/core');
  const proto=at.midi.MidiFileGenerator.prototype as unknown as {generate():void};
  const real=proto.generate;
  // The odd track appears after alphaTab's own MIDI pass (which would choke on it), exactly where readTab starts looking at tracks.
  const spy=vi.spyOn(proto,'generate').mockImplementation(function(this:{_score:{tracks:unknown[]}}){
   real.call(this);
   this._score.tracks.unshift({index:99,name:'Odd',staves:[],isPercussion:false});
  });
  try{
   const got=await readTab(fixture('made-up-1.gp5'));
   expect(got.tracks.map(t=>t.name)).not.toContain('Odd');
   expect(got.notes).toHaveLength(11);
  }finally{spy.mockRestore()}
 });
});
