import {describe,expect,it} from 'vitest';
import {entryKey,keptRows,type KeptInfo,keptHomeRows,songDisplayName} from './library';

describe('Your songs',()=>{
 const kept=(notes:string|null,audio:string,lastOpened=1,title='K'):KeptInfo=>({key:entryKey(notes,audio),title,duration:30,notes,audio,keptAt:1,lastOpened,timingChanged:false});
 it('lists the device songs, most recently opened first',()=>{
  expect(keptRows([kept('A.json','a.wav',1,'Old'),kept(null,'c.wav',7,'Newest')]).map(r=>r.title)).toEqual(['Newest','Old']);
 });
});

describe('Home list',()=>{
 const kept=(key:string,title:string,notes:string|null,lastOpened:number,duration=60)=>({key,title,duration,notes,audio:'a.wav',keptAt:1,lastOpened,timingChanged:false});
 it('lists only kept songs, most recently opened first, with title, length and whether it has a tab',()=>{
  const rows=keptHomeRows([kept('|a.wav','Old',null,5),kept('n.json|b.wav','New','n.json',9,125),kept('m.json|c.wav','Middle','m.json',7)]);
  expect(rows.map(r=>[r.title,r.hasTab,r.duration,r.lastOpened])).toEqual([['New',true,125,9],['Middle',true,60,7],['Old',false,60,5]]);
 });
 it('is empty when nothing is kept',()=>{expect(keptHomeRows([])).toEqual([])});
});

describe('songDisplayName',()=>{
 it('uses the kept title for the recording, else the file name without its number',()=>{
  const kept=[{audio:'B072 - The Quimble Otters And Friends - Vellum Reel.flac',title:'Vellum Reel'}];
  expect(songDisplayName('B072 - The Quimble Otters And Friends - Vellum Reel.flac',kept)).toBe('Vellum Reel');
  expect(songDisplayName('05 - Tovrik Lantern.flac')).toBe('Tovrik Lantern');
  expect(songDisplayName('01-Plover Ink Shuffle.flac')).toBe('Plover Ink Shuffle');
  expect(songDisplayName('01 Marrow Kettle.flac')).toBe('Marrow Kettle');
  expect(songDisplayName('04. Two Spoons North.flac')).toBe('Two Spoons North');
  expect(songDisplayName('1-Gravel Teacup Polka.flac')).toBe('Gravel Teacup Polka');
  expect(songDisplayName('12 - Paper Heron (Slow Take).flac')).toBe('Paper Heron (Slow Take)');
  expect(songDisplayName('Vellum Reel')).toBe('Vellum Reel');
  expect(songDisplayName('2087.mp3')).toBe('2087');
  expect(songDisplayName('88 Teacups.mp3')).toBe('88 Teacups');
  expect(songDisplayName(null)).toBe('');
 });
});
