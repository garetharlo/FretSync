import assert from 'node:assert/strict';
import {checkSongs} from './song-check.mjs';
import {makeBandMix} from './fixtures/band-mix.mjs';
import {hardMixRatios,hardMixTruth,makeHardMixes} from './fixtures/hard-mix.mjs';

function compare(truth,shown){
 const unused=new Set(shown);
 const coverage=truth.map(note=>{
  const match=[...unused].filter(n=>n.midiPitch===note.midiPitch&&Math.abs(n.startTime-note.startTime)<=.125)
   .sort((a,b)=>Math.abs(a.startTime-note.startTime)-Math.abs(b.startTime-note.startTime))[0];
  if(match)unused.delete(match);
  const end=note.startTime+note.duration;
  const spans=shown.filter(n=>n.midiPitch===note.midiPitch)
   .map(n=>[Math.max(n.startTime,note.startTime),Math.min(n.startTime+n.duration,end)])
   .filter(([start,stop])=>start<stop).sort((a,b)=>a[0]-b[0]);
  let latest=note.startTime,covered=0;
  for(const [start,stop] of spans){
   covered+=Math.max(0,stop-Math.max(latest,start));
   latest=Math.max(latest,stop);
  }
  return {matched:!!match,covered:Math.round(100*covered/note.duration)};
 });
 return {
  matched:coverage.filter(note=>note.matched).length,truth:truth.length,wrong:unused.size,
  'coverage by note (%)':coverage.map(note=>note.covered).join(' ')
 };
}

const baseline=process.argv.includes('--baseline');
const forceWasm=process.argv.includes('--wasm');
await checkSongs(async({browser,load})=>{
 const fixtures=makeHardMixes();
 const summary={};
 for(const [index,bytes] of [...fixtures,makeBandMix(0)].entries()){
  const ratio=hardMixRatios[index];
  const context=await browser.newContext({serviceWorkers:'block'});
  try{
   const {page,data,mapped}=await load(context,page=>page.locator('#file').setInputFiles({
    name:'Generated mix.wav',mimeType:'audio/wav',buffer:bytes
   }));
   const shown=await mapped(50);
   if(ratio===undefined){
    const wording=await page.locator('#song-result').textContent();
    console.log('No guitar:',wording);
    if(!baseline){
     assert.match(wording,/^No clear guitar found|^Busy recording/);
     assert(shown.length<=2,'The guitar-free control showed '+shown.length+' notes');
    }
   }else summary['1:'+1/ratio]={...compare(hardMixTruth,shown),detected:data.notes.length};
  }finally{await context.close()}
 }
 console.table(summary);
},{forceWasm});
