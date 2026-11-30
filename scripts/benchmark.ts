import {Transcriber} from '../src/audio/transcriber';
import type {Backend} from '../src/audio/inference';
const transcriber=new Transcriber();let cancelled=false;
const $=(id:string)=>document.getElementById(id)!;
$('cancel').onclick=()=>{cancelled=true;transcriber.cancel()};
$('run').onclick=async()=>{
 cancelled=false;($('run') as HTMLButtonElement).disabled=true;$('results').textContent='';
 const ctx=new OfflineAudioContext(1,180*22050,22050),buffer=ctx.createBuffer(1,180*22050,22050),a=buffer.getChannelData(0),pitches=[60,62,64,65,67,69,71,72];
 for(let i=0;i<a.length;i++){const t=i/22050,local=t%.85,m=pitches[Math.floor(t/.85)%8],f=440*2**((m-69)/12);if(local<.7){let v=0;for(let h=1;h<=5;h++)v+=Math.sin(2*Math.PI*f*h*local)/h**1.6;a[i]=v*.38*Math.min(1,local/.006)*Math.exp(-local*3.5)}}
 const chosen=($('backend') as HTMLSelectElement).value;
 for(const backend of (chosen==='all'?['webgl','wasm','cpu']:[chosen]) as Backend[]){if(cancelled)break;const started=performance.now();try{$('status').textContent=`Running ${backend}…`;
 const notes=await transcriber.analyze(buffer,p=>{($('progress') as HTMLProgressElement).value=p;$('status').textContent=`${backend.toUpperCase()} · ${Math.round(p*100)}%`},()=>{},backend);
 $('results').textContent+=`${backend.toUpperCase()}: ${(transcriber.elapsedMs/1000).toFixed(2)} s worker, ${((performance.now()-started)/1000).toFixed(2)} s total; ${notes.length} raw notes\n`;
 }catch(error){$('results').textContent+=`${backend.toUpperCase()}: FAILED (${((performance.now()-started)/1000).toFixed(2)} s): ${String(error)}\n`}}
 $('status').textContent=cancelled?'Cancelled':'Benchmark complete';($('run') as HTMLButtonElement).disabled=false;
};
