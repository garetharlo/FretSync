import {describe,expect,it} from 'vitest';
import {isNotesFileName,parsePreparedNotes,preparedMismatch,preparedResultLine,preparedWarning,PreparedNotesError,readPreparedFile} from './preparedNotes';
import {planNotes,defaultMode} from './notePlan';
import {noteKey,type Saved} from '../audio/cache';
import {TUNINGS} from '../guitar/fretboardMapper';
import {soundingTuning,DEFAULT_SETTINGS} from '../app/settings';
import {mayTakeTabTuning,setupForTab,tabOpenTuning,tabPositionsFit} from './tabTuning';

const note=(over:Record<string,unknown>={})=>({start:12.345,duration:.38,midi:66,string:2,fret:7,...over});
const file=(over:Record<string,unknown>={})=>({format:'fretsync-notes',version:1,title:'Vellum Otter Waltz',source:'Written by hand for this test',duration:418,notes:[note()],...over});
const reject=(input:unknown,pattern:RegExp)=>{
 let error:unknown;
 try{parsePreparedNotes(input)}catch(e){error=e}
 expect(error).toBeInstanceOf(PreparedNotesError);
 expect((error as Error).message).toMatch(pattern);
};

describe('prepared notes file',()=>{
 it('accepts the documented example and keeps title, source and length',()=>{
  const parsed=parsePreparedNotes(file());
  expect(parsed.meta).toEqual({title:'Vellum Otter Waltz',source:'Written by hand for this test',duration:418});
  expect(parsed.notes).toHaveLength(1);
  expect(parsed.notes[0]).toMatchObject({startTime:12.345,duration:.38,midiPitch:66,pitchBend:[],fixed:{string:4,fret:7}});
 });
 it('converts file strings (1 = high E) to the app strings (0 = low E)',()=>{
  const parsed=parsePreparedNotes(file({notes:[note({string:1,midi:64,fret:0}),note({string:6,midi:40,fret:0,start:13})]}));
  expect(parsed.notes.map(n=>n.fixed)).toEqual([{string:5,fret:0},{string:0,fret:0}]);
 });
 it('sorts notes by start time',()=>{
  const parsed=parsePreparedNotes(file({notes:[note({start:5}),note({start:1})]}));
  expect(parsed.notes.map(n=>n.startTime)).toEqual([1,5]);
 });
 it('accepts an empty note list and a file with no length',()=>{
  expect(parsePreparedNotes(file({notes:[],duration:undefined})).meta.duration).toBe(0);
 });
 it.each([
  ['wrong format',file({format:'other'}),/not a FretSync notes file/],
  ['no format',{notes:[]},/not a FretSync notes file/],
  ['not an object',[1,2],/not a FretSync notes file/],
  ['null',null,/not a FretSync notes file/],
  ['unsupported version',file({version:2}),/version/],
  ['missing notes',file({notes:undefined}),/no list of notes/],
  ['non-array notes',file({notes:{}}),/no list of notes/],
  ['more than 50,000 notes',file({notes:Array.from({length:50001},(_,i)=>note({start:i}))}),/more than 50,000/],
  ['non-finite start',file({notes:[note({start:'x'})]}),/Note 1 .*not a time/],
  ['infinite start',file({notes:[note({start:Infinity})]}),/not a time/],
  ['negative start',file({notes:[note({start:-1})]}),/not a time/],
  ['negative length',file({notes:[note({duration:-.1})]}),/not a time/],
  ['midi too low',file({notes:[note(),note({midi:27})]}),/Note 2 .*pitch/],
  ['midi too high',file({notes:[note({midi:101})]}),/pitch/],
  ['fractional midi',file({notes:[note({midi:60.5})]}),/pitch/],
  ['string 0',file({notes:[note({string:0})]}),/string number/],
  ['string 7',file({notes:[note({string:7})]}),/string number/],
  ['fret 25',file({notes:[note({fret:25})]}),/fret number/],
  ['negative fret',file({notes:[note({fret:-1})]}),/fret number/],
  ['a note that is not an object',file({notes:[5]}),/not a note/],
 ])('rejects %s with a plain message',(_name,input,pattern)=>reject(input,pattern));
 it('accepts the edge values of every range',()=>{
  const edges=[note({midi:28,string:6,fret:0}),note({midi:100,string:1,fret:24,start:0,duration:0})];
  expect(parsePreparedNotes(file({notes:edges})).notes).toHaveLength(2);
  expect(parsePreparedNotes(file({notes:Array.from({length:50000},(_,i)=>note({start:i}))})).notes).toHaveLength(50000);
 });
 it('accepts an optional covers range, keeps it, and tolerates unknown extra fields',()=>{
  const parsed=parsePreparedNotes(file({covers:{start:300,end:419},extra:{a:1}}));
  expect(parsed.meta.covers).toEqual({start:300,end:419});
  expect(parsePreparedNotes(file()).meta.covers).toBeUndefined();
  expect(parsePreparedNotes(file({covers:{start:0,end:420}})).meta.covers).toBeDefined();
 });
 it.each([
  ['not an object',5],['null',null],['negative start',{start:-1,end:5}],['end not after start',{start:5,end:5}],
  ['missing end',{start:1}],['non-finite',{start:1,end:'x'}],['end beyond length plus 2',{start:1,end:420.01}],
 ])('rejects a covers range that is %s',(_n,covers)=>reject(file({covers}),/which part of the song/));
 it('says the covered range in the status line',()=>{
  expect(preparedResultLine(1234,1234,{start:300,end:720})).toBe('Notes from a tab for 5:00 to 12:00');
  expect(preparedResultLine(3,9,{start:65,end:125})).toBe("Notes from a tab for 1:05 to 2:05. Some notes can't be shown");
 });
 it('rejects files over 10 MB and unreadable text',async()=>{
  await expect(readPreparedFile(new Blob([new Uint8Array(10*1024*1024+1)]))).rejects.toThrow(/10 MB/);
  await expect(readPreparedFile(new Blob(['{not json']))).rejects.toThrow(/could not be read/);
  await expect(readPreparedFile(new Blob([JSON.stringify(file({version:9}))]))).rejects.toThrow(/version/);
  expect((await readPreparedFile(new Blob([JSON.stringify(file())]))).notes).toHaveLength(1);
 });
 it('treats any .json name as a notes file and audio names as audio',()=>{
  expect(['a.fretsync-notes.json','B.FRETSYNC-NOTES.JSON','x.json'].every(isNotesFileName)).toBe(true);
  expect(['a.wav','b.mp3','json'].some(isNotesFileName)).toBe(false);
 });
 it('warns only when the lengths differ by more than 2 seconds',()=>{
  const meta={title:'',source:'',duration:100};
  expect(preparedMismatch(meta,102)).toBe(false);
  expect(preparedMismatch(meta,98.5)).toBe(false);
  expect(preparedMismatch(meta,102.01)).toBe(true);
  expect(preparedMismatch(meta,10)).toBe(true);
  expect(preparedMismatch({...meta,duration:0},10)).toBe(false);
  expect(preparedMismatch(undefined,10)).toBe(false);
  expect(preparedWarning(meta,10)).toMatch(/may not line up with this recording/);
 });
 it('words the status line in sentence case without middle dots',()=>{
  expect(preparedResultLine(1234,1234)).toBe('Notes from a tab');
  expect(preparedResultLine(1,1)).toBe('Notes from a tab');
  expect(preparedResultLine(312,1234)).toBe("Notes from a tab. Some notes can't be shown");
  expect(preparedResultLine(312,1234,undefined,false)).toBe('Notes from a tab');
 });
});

const prepared=(notes:object[]):Saved=>{
 const parsed=parsePreparedNotes(file({notes}));
 return {notes:parsed.notes,fixes:{},mix:false,prepared:parsed.meta};
};
// Midi 66 can sit on string 2 fret 7 (app string 4), string 3 fret 11 or string 4 fret 16. The file picks string 2.
const line=[note({start:1,midi:66,string:2,fret:7}),note({start:2,midi:60,string:2,fret:1}),note({start:3,midi:52,string:5,fret:7})];
const positions=(plan:ReturnType<typeof planNotes>)=>plan.notes.map(n=>[n.midiPitch,n.position!.string,n.position!.fret]);
const standard=TUNINGS.Standard;
const otherName=Object.keys(TUNINGS).find(name=>name!=='Standard')!;

describe('prepared notes onto the existing note plan',()=>{
 it('uses the file positions in Standard tuning with no capo',()=>{
  const plan=planNotes(prepared(line),false,'everything',undefined,standard,'Auto',22,false,true);
  expect(positions(plan)).toEqual([[66,4,7],[60,4,1],[52,1,7]]);
 });
 it('really takes the position from the file, not the mapper (a deliberately unusual high-fret choice)',()=>{
  const odd=prepared([note({midi:66,string:4,fret:16})]);
  expect(positions(planNotes(odd,false,'everything',undefined,standard,'Auto',22,false,true))).toEqual([[66,2,16]]);
  expect(positions(planNotes(odd,false,'everything',undefined,standard,'Auto',22,false,false))).not.toEqual([[66,2,16]]);
 });
 it('falls back to the app mapper (same pitches) for another tuning',()=>{
  const other=soundingTuning({...DEFAULT_SETTINGS,tuningName:otherName});
  const plan=planNotes(prepared(line),false,'everything',undefined,other,'Auto',22,false,false);
  expect(plan.notes.map(n=>n.midiPitch)).toEqual([66,60,52]);
  expect(plan.notes.every(n=>other[n.position!.string]+n.position!.fret===n.midiPitch)).toBe(true);
 });
 it('falls back to the app mapper for a capo, within the frets left above it',()=>{
  const capo=soundingTuning({...DEFAULT_SETTINGS,tuningName:'Standard',capo:2});
  const plan=planNotes(prepared(line),false,'everything',undefined,capo,'Auto',20,false,false);
  expect(plan.notes.map(n=>n.midiPitch)).toEqual([66,60,52]);
  expect(plan.notes.every(n=>capo[n.position!.string]+n.position!.fret===n.midiPitch&&n.position!.fret<=20)).toBe(true);
 });
 it('ignores a file position that does not match its pitch',()=>{
  const plan=planNotes(prepared([note({midi:66,string:1,fret:3})]),false,'everything',undefined,standard,'Auto',22,false,true);
  expect(standard[plan.notes[0].position!.string]+plan.notes[0].position!.fret).toBe(66);
 });
 it('shows prepared notes as given: no threshold, no length filter, no busy rules',()=>{
  const many=Array.from({length:600},(_,i)=>note({start:i*.1,duration:.02,midi:60,string:2,fret:1}));
  const plan=planNotes(prepared(many),true,'everything',undefined,standard,'Auto',22,false,true);
  expect(plan.notes).toHaveLength(600);
 });
 it('maps the three-way control: Everything all, Lead and chords up to three, Lead line the highest one',()=>{
  const four=[note({start:1,duration:2,midi:52,string:5,fret:7}),note({start:1,duration:2,midi:55,string:3,fret:0}),note({start:1,duration:2,midi:59,string:2,fret:0}),note({start:1,duration:2,midi:64,string:1,fret:0})];
  const s=prepared(four);
  const shown=(mode:'lead'|'chords'|'everything')=>planNotes(s,false,mode,undefined,standard,'Auto',22,false,true).notes.map(n=>n.midiPitch).sort();
  expect(shown('everything')).toEqual([52,55,59,64]);
  expect(shown('chords')).toEqual([55,59,64]);
  expect(shown('lead')).toEqual([64]);
 });
 it('does not leave a sliver of the lower note when the top note ends first',()=>{
  const s=prepared([note({start:1,duration:.8,midi:61,string:2,fret:2}),note({start:1.01,duration:.8,midi:56,string:3,fret:1})]);
  const lead=planNotes(s,false,'lead',undefined,standard,'Auto',22,false,true).notes;
  expect(lead.map(n=>n.midiPitch)).toEqual([61]);
 });
 it('keeps a long enough tail of a held lower note under a short top note',()=>{
  const s=prepared([note({start:1,duration:.3,midi:64,string:1,fret:0}),note({start:1,duration:2,midi:52,string:5,fret:7})]);
  const lead=planNotes(s,false,'lead',undefined,standard,'Auto',22,false,true).notes;
  expect(lead.map(n=>n.midiPitch)).toEqual([64,52]);
  expect(lead[1].startTime).toBeCloseTo(1.3);
 });
 it('defaults to Everything because prepared songs are never marked as busy mixes',()=>{
  expect(defaultMode(false)).toBe('everything');
 });
 it('keeps note corrections: a moved note and a deleted note',()=>{
  const s=prepared(line);
  const [first,second]=s.notes;
  s.fixes={[noteKey(first)]:{string:3,fret:11},[noteKey(second)]:'deleted'};
  const plan=planNotes(s,false,'everything',undefined,standard,'Auto',22,false,true);
  expect(positions(plan)).toEqual([[66,3,11],[52,1,7]]);
 });
 it('leaves songs without prepared notes on the analysis path',()=>{
  const analysed:Saved={notes:[{startTime:1,duration:.5,midiPitch:64,velocity:.9,pitchBend:[]}],fixes:{}};
  const plan=planNotes(analysed,false,'everything',undefined,standard,'Auto',22,false,true);
  expect(plan.notes).toHaveLength(1);
 });
});

describe('timing and unchecked stretches in a notes file',()=>{
 it('reads a saved line-up and the unchecked ranges, and ignores the alignment field',()=>{
  const meta=parsePreparedNotes(file({timing:{points:[[1,1.5],[9,10.2]]},unconfirmed:[[30,60],[90,100]],alignment:{method:'heard notes',sections:[1,2]}})).meta;
  expect(meta.timing).toEqual([[1,1.5],[9,10.2]]);
  expect(meta.unconfirmed).toEqual([[30,60],[90,100]]);
  expect(meta).not.toHaveProperty('alignment');
 });
 it('drops damaged timing and ranges instead of refusing the file',()=>{
  const meta=parsePreparedNotes(file({timing:{points:[[5,6],[3,9],'x']},unconfirmed:[[5,2],'y',[1]]})).meta;
  expect(meta.timing).toEqual([[3,9]]);
  expect(meta.unconfirmed).toBeUndefined();
  expect(parsePreparedNotes(file({timing:7,unconfirmed:'no'})).meta).toEqual({title:'Vellum Otter Waltz',source:'Written by hand for this test',duration:418});
 });
});

describe('a tab\'s own tuning in a notes file',()=>{
 const dStandard=[62,57,53,48,43,38]; // string 1 (high e) first, a whole step down
 it('reads six MIDI numbers, string 1 first, and leaves old files without one',()=>{
  expect(parsePreparedNotes(file({tuning:dStandard})).meta.tuning).toEqual(dStandard);
  expect(parsePreparedNotes(file()).meta).not.toHaveProperty('tuning');
 });
 it('drops a damaged tuning instead of refusing the file',()=>{
  for(const bad of [[62,57,53,48,43],[62,57,53,48,43,38,30],'D standard',[62,57,53,48,43,'x'],[62,57,53,48,43,12],[62.5,57,53,48,43,38],null,7]){
   const parsed=parsePreparedNotes(file({tuning:bad}));
   expect(parsed.meta).not.toHaveProperty('tuning');
   expect(parsed.notes).toHaveLength(1);
  }
 });
 it('turns the tab tuning into the app order (low string first) and Standard when the file says nothing',()=>{
  expect(tabOpenTuning({tuning:dStandard})).toEqual([38,43,48,53,57,62]);
  expect(tabOpenTuning({})).toEqual(TUNINGS.Standard);
  expect(tabOpenTuning(undefined)).toEqual(TUNINGS.Standard);
 });
 it('picks a preset when the tuning matches one, otherwise Custom, always with no capo',()=>{
  expect(setupForTab({tuning:[63,58,54,49,44,39]},[40,45,50,55,59,64])).toEqual({tuningName:'Eb Standard',capo:0,customTuning:[40,45,50,55,59,64]});
  expect(setupForTab({tuning:[64,59,55,50,45,38]},[40,45,50,55,59,64])).toEqual({tuningName:'Drop D',capo:0,customTuning:[40,45,50,55,59,64]});
  expect(setupForTab({tuning:dStandard},[40,45,50,55,59,64])).toEqual({tuningName:'Custom',capo:0,customTuning:[38,43,48,53,57,62]});
  expect(setupForTab({},[40,45,50,55,59,64])).toBeNull();
 });
 it('never replaces a tuning the owner picked for the song',()=>{
  expect(mayTakeTabTuning(undefined)).toBe(true); // a new song
  expect(mayTakeTabTuning({tuningName:'Drop D',capo:2,tuningChosen:false})).toBe(true);
  expect(mayTakeTabTuning({tuningName:'Custom',capo:0,tuningChosen:true})).toBe(false);
  expect(mayTakeTabTuning({tuningName:'Standard',capo:0,tuningChosen:true})).toBe(false);
  // Songs saved before this was tracked: only the untouched Standard set-up may change.
  expect(mayTakeTabTuning({tuningName:'Standard',capo:0})).toBe(true);
  expect(mayTakeTabTuning({tuningName:'Custom',capo:0})).toBe(false);
  expect(mayTakeTabTuning({tuningName:'Standard',capo:3})).toBe(false);
 });
 it('uses the file\'s own strings and frets whenever the app tuning is the tab\'s tuning with no capo',()=>{
  const open=[38,43,48,53,57,62];
  expect(tabPositionsFit({tuning:dStandard},open,0)).toBe(0);
  expect(tabPositionsFit({tuning:dStandard},open,2)).toBe(false);
  expect(tabPositionsFit({tuning:dStandard},TUNINGS.Standard,0)).toBe(false);
  expect(tabPositionsFit({},TUNINGS.Standard,0)).toBe(0);
  expect(tabPositionsFit(undefined,TUNINGS.Standard,0)).toBe(0);
 });
 it('with a capo places the notes itself instead of using a file\'s strings made without the capo',()=>{
  // A draft fretted high from the nut: B3 on the D string fret 9, F#4 on the B string fret 7, and a low E (below a capo on 2).
  const meta=parsePreparedNotes(file({notes:[note({midi:59,string:4,fret:9}),note({midi:66,string:2,fret:7,start:13}),note({midi:40,string:6,fret:0,start:14}),note({midi:62,string:2,fret:3,start:15})]}));
  const saved:Saved={notes:meta.notes,fixes:{},prepared:meta.meta};
  const sounding=TUNINGS.Standard.map(n=>n+2);
  const plan=planNotes(saved,false,'everything',undefined,sounding,'Auto',20,false,tabPositionsFit(meta.meta,TUNINGS.Standard,2));
  // With the capo on 2: B3 on the G string fret 2, F#4 the open top string; the low E cannot sound at all.
  expect(plan.notes.map(n=>[n.midiPitch,n.position!.string,n.position!.fret])).toEqual([[59,3,2],[66,5,0],[62,4,1]]);
 });
 it('shows every low D note on the tab\'s own strings in D standard',()=>{
  const meta=parsePreparedNotes(file({tuning:dStandard,notes:[note({midi:38,string:6,fret:0}),note({midi:39,string:6,fret:1,start:13}),note({midi:50,string:4,fret:2,start:14})]}));
  const open=tabOpenTuning(meta.meta);
  const saved:Saved={notes:meta.notes,fixes:{},prepared:meta.meta};
  const plan=planNotes(saved,false,'everything',undefined,open,'Auto',22,false,tabPositionsFit(meta.meta,open,0));
  expect(plan.notes.map(n=>[n.midiPitch,n.position!.string,n.position!.fret])).toEqual([[38,0,0],[39,0,1],[50,2,2]]);
  // In Standard tuning the two lowest notes cannot be shown at all.
  expect(planNotes(saved,false,'everything',undefined,TUNINGS.Standard,'Auto',22,false,false).notes.map(n=>n.midiPitch)).toEqual([50]);
 });
});
