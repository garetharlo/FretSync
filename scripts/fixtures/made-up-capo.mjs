// A made-up tune with a capo at fret 2, and a made-up recording that matches it. Nothing here is a real song.
// The tab has two guitar parts and a bass; the recording is the lead part played by a simple plucked tone after a
// short silence. Usage: node scripts/fixtures/made-up-capo.mjs <folder>   (writes the .gp and the .wav there)
import {writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import * as alphaTab from '@coderline/alphatab/core';
import {pluck} from './pluck.mjs';
import {waveFile} from './wave-file.mjs';

export const CAPO=2;
export const TEMPO=100;
/** Silence before the first note of the recording, in seconds. */
export const LEAD_IN=2.4;
export const TAB_NAME='made-up-capo-tune.gp';
export const WAVE_NAME='made-up-capo-tune.wav';
const OPEN=[64,59,55,50,45,40];
/** The lead part as [fret from the capo, string (1 = high e), length: 4 = a beat, 8 = half a beat]. */
export const LEAD=[
 [0,6,4],[3,6,8],[0,5,8],[2,5,4],[0,4,4],
 [2,4,8],[0,3,8],[2,3,4],[0,2,4],[1,2,4],
 [3,2,8],[0,1,8],[1,1,4],[3,1,4],[5,1,4],
 [3,1,8],[1,1,8],[3,2,4],[0,2,4],[2,3,4],
 [4,4,4],[2,4,8],[3,5,8],[2,5,4],[0,6,4],
 [0,1,4],[3,2,4],[2,4,8],[5,3,8],[1,2,4],
 [3,6,4],[2,3,4],[5,2,8],[3,1,8],[0,4,4],
 [3,5,4],[0,3,4],[2,2,8],[0,1,8],[0,6,4]
];
const bars=notes=>{
 const out=[];
 let bar=[],beats=0;
 for(const [fret,string,length] of notes){
  bar.push(fret+'.'+string+'.'+length);
  beats+=4/length;
  if(beats>=4){out.push(bar.join(' '));bar=[];beats=0}
 }
 if(bar.length)out.push(bar.join(' '));
 return out.join(' | ');
};
const part=(name,capo,body,tuning='e4 b3 g3 d3 a2 e2')=>`\\track "${name}"\n\\staff {tabs}\n\\tuning ${tuning}\n${capo?'\\capo '+capo+'\n':''}${body}`;

export function tabBytes(){
 const rhythm=Array.from({length:8},()=>'0.6.2 2.5.2').join(' | ');
 const bass=Array.from({length:8},()=>'0.4.1').join(' | ');
 const tex=`\\title "Made up capo tune"\n\\tempo ${TEMPO}\n.\n`+[part('Lead guitar',CAPO,bars(LEAD)),part('Rhythm guitar',CAPO,rhythm),part('Bass',0,bass,'g2 d2 a1 e1')].join('\n');
 const settings=new alphaTab.Settings();
 const importer=new alphaTab.importer.AlphaTexImporter();
 importer.initFromString(tex,settings);
 return new alphaTab.exporter.Gp7Exporter().export(importer.readScore(),settings);
}

/** The lead part's notes on the recording's clock: where each starts, and the pitch it sounds. */
export function playedNotes(){
 let at=LEAD_IN;
 return LEAD.map(([fret,string,length])=>{
  const start=at;
  at+=4/length*60/TEMPO;
  return {start,midi:OPEN[string-1]+CAPO+fret,string,fret};
 });
}

export function waveBytes(){
 const notes=playedNotes(),rate=22050;
 return waveFile(notes.at(-1).start+2.5,rate,time=>notes.reduce((sum,n)=>sum+pluck(n.midi,time-n.start),0)*.7);
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const folder=process.argv[2];
 if(!folder)throw new Error('Usage: node scripts/fixtures/made-up-capo.mjs <folder>');
 mkdirSync(folder,{recursive:true});
 writeFileSync(join(folder,TAB_NAME),tabBytes());
 writeFileSync(join(folder,WAVE_NAME),waveBytes());
}
