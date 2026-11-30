import {describe,expect,it} from 'vitest';
import {buildNotesDocument,clock,describeUse,dropUnplayableNotes,toTabNotes} from './notesDocument';
import {noLineUp,type LineUpOutcome,type TabNote} from './lineUpAdapter';

const n=(start:number,over:Partial<TabNote>={}):TabNote=>({start,duration:0.5,midi:64,string:1,fret:0,...over});
const real=(notes:TabNote[],over:Partial<LineUpOutcome>={}):LineUpOutcome=>({engine:'engine',knots:[[0,0],[10,10.5]],extRatio:1.05,notes,confidence:0.62,sections:[{start:0,end:30,tabNotes:5,share:0.6,chance:0.1,status:'confirmed'}],unconfirmed:[],fit:{ratio:1.05,offset:0},warnings:[],...over});

describe('buildNotesDocument (the same document tab_to_notes.py writes)',()=>{
 it('writes the header fields and the notes sorted by start then higher string number first',()=>{
  const built=buildNotesDocument({title:'My Song (tab)',audioName:'My Song.wav',duration:20.123,outcome:real([n(2,{string:1}),n(1,{string:2}),n(1,{string:5}),n(3)])});
  expect(built.fileName).toBe('My Song (tab).fretsync-notes.json');
  expect(built.doc).toMatchObject({format:'fretsync-notes',version:1,title:'My Song (tab)',audio:'My Song.wav',duration:20.12});
  expect(built.doc.source).toBe('Tab file, lined up to the recording (rough notes read from the audio)');
  expect(built.doc.notes.map(x=>[x.start,x.string])).toEqual([[1,5],[1,2],[2,1],[3,1]]);
  expect(built.doc.alignment).toMatchObject({method:'rough notes read from the audio',confidence:0.62,fit:{ratio:1.05,offset:0},ext_ratio:1.05});
  expect(built.doc.unconfirmed).toEqual([]);
 });
 it('removes tie and dead from technique, and leaves the field out when nothing is left',()=>{
  const built=buildNotesDocument({title:'T',audioName:'a.wav',duration:10,outcome:real([n(0,{technique:['tie','dead']}),n(1,{technique:['tie','bend','vibrato'],bend:2}),n(2,{technique:[]})])});
  expect(built.doc.notes[0]).not.toHaveProperty('technique');
  expect(built.doc.notes[1]).toMatchObject({technique:['bend','vibrato'],bend:2});
  expect(built.doc.notes[2]).not.toHaveProperty('bend');
 });
 it('leaves out notes that start outside the recording, clips the last one, and rounds to milliseconds',()=>{
  const built=buildNotesDocument({title:'T',audioName:'a.wav',duration:5,outcome:real([n(-0.5),n(1.23456,{duration:0.1234567}),n(4.9,{duration:2}),n(5),n(7)])});
  expect(built.doc.notes.map(x=>x.start)).toEqual([1.235,4.9]);
  expect(built.doc.notes[0].duration).toBe(0.123);
  expect(built.doc.notes[1].duration).toBe(0.1);
  expect(built.notes).toBe(2);
 });
 it('drops notes that are off the guitar neck and counts them',()=>{
  const built=buildNotesDocument({title:'T',audioName:'a.wav',duration:10,outcome:real([n(0),n(1,{fret:25}),n(2,{string:7}),n(3,{fret:24,string:6})])});
  expect(built.notes).toBe(2);
  expect(built.dropped).toBe(2);
  expect(built.doc.notes.map(x=>x.start)).toEqual([0,3]);
 });
 it('says which part of the recording it covers only when the notes fill less than 80 percent of it',()=>{
  const short=buildNotesDocument({title:'T',audioName:'a.wav',duration:100,outcome:real([n(10),n(30)])});
  expect(short.doc.covers).toEqual({start:10,end:30.5});
  const full=buildNotesDocument({title:'T',audioName:'a.wav',duration:10,outcome:real([n(0),n(9)])});
  expect(full.doc).not.toHaveProperty('covers');
 });
 it('carries the engine\'s unconfirmed stretches',()=>{
  const built=buildNotesDocument({title:'T',audioName:'a.wav',duration:100,outcome:real([n(0)],{unconfirmed:[[10,20],[40,50]]})});
  expect(built.doc.unconfirmed).toEqual([[10,20],[40,50]]);
 });
 it('a fallback document says it is not lined up, with confidence 0',()=>{
  const outcome=noLineUp({tabNotes:[n(1),n(2)],tabTotalSeconds:3});
  const built=buildNotesDocument({title:'T',audioName:'a.wav',duration:10,outcome});
  expect(built.doc.source).toContain('not lined up');
  expect(built.doc.alignment).toMatchObject({method:'none',confidence:0});
  expect(JSON.stringify(built.doc.alignment)).toContain('Timing not lined up yet, use Timing');
  expect(built.doc.notes.map(x=>x.start)).toEqual([1,2]);
 });
});

describe('describeUse (summary and warnings in the laptop\'s words)',()=>{
 it('a real line-up reads as notes lined up with a confidence',()=>{
  const outcome=real([n(0)]);
  const out=describeUse({notes:1234,dropped:0},outcome);
  expect(out.summary).toBe('1,234 notes lined up with your recording. Confidence 0.62 out of 1.');
  expect(out.warnings).toEqual(['Nothing independent could check the line-up, so use Timing if it sounds off.']);
 });
 it('lists unconfirmed stretches and flags low confidence, engine warnings are capitalised, and notes off the neck are mentioned',()=>{
  const outcome=real([n(0)],{unconfirmed:[[0,3],[65,125]],confidence:0.2,warnings:['the recording is a semitone flat']});
  const out=describeUse({notes:10,dropped:2},outcome);
  expect(out.summary).toBe('10 notes lined up with your recording. Confidence 0.20 out of 1. 2 notes were left out because they are off the guitar neck.');
  expect(out.warnings).toContain('The timing could not be checked in these stretches: 0:00-0:03, 1:05-2:05.');
  expect(out.warnings).toContain('The recording is a semitone flat');
  expect(out.warnings).toContain('The line-up is a rough guess in places, so check it by ear.');
 });
 it('the fallback never reads like a line-up',()=>{
  const out=describeUse({notes:1,dropped:1},noLineUp({tabNotes:[n(0)],tabTotalSeconds:1}));
  expect(out.summary).toBe('1 notes placed at the tab\'s own times. They are not lined up with your recording yet. 1 note was left out because they are off the guitar neck.');
  expect(out.summary).not.toMatch(/Confidence|lined up with your recording\./);
  expect(out.warnings).toEqual(['Timing not lined up yet, use Timing']);
 });
 it('clock formats m:ss and toTabNotes copies the reader\'s fields only',()=>{
  expect(clock(0)).toBe('0:00');expect(clock(125.9)).toBe('2:05');
  expect(toTabNotes([{start:1,duration:2,midi:60,string:1,fret:3,technique:['bend'],bend:2,pass:0,bar:1} as never])).toEqual([{start:1,duration:2,midi:60,string:1,fret:3,technique:['bend'],bend:2}]);
 });
});

describe('dropUnplayableNotes',()=>{
 it('dropUnplayableNotes keeps only strings 1 to 6 with whole frets 0 to 24 and counts the rest',()=>{
  const notes=[{string:1,fret:0},{string:6,fret:24},{string:7,fret:3},{string:0,fret:3},{string:2,fret:25},{string:2,fret:-1},{string:2.5,fret:3},{string:3,fret:'5'},{string:3,fret:12}];
  const out=dropUnplayableNotes(notes);
  expect(out.notes).toEqual([{string:1,fret:0},{string:6,fret:24},{string:3,fret:12}]);
  expect(out.dropped).toBe(6);
  expect(dropUnplayableNotes([])).toEqual({notes:[],dropped:0});
 });
});
