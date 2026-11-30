import {resolve} from 'node:path';
import {stat} from 'node:fs/promises';
import {checkSongs,noteStats} from './song-check.mjs';

const args=process.argv.slice(2);
const [path,start='0',seconds]=args;
const offset=Number(start),length=seconds===undefined?Infinity:Number(seconds);
if(!path||args.length>3||!Number.isFinite(offset)||offset<0||
 (seconds!==undefined&&(!Number.isFinite(length)||length<=0))){
 console.error('Usage: node scripts/check-real-song.mjs <path> [start] [seconds]');
 process.exit(2);
}
const file=resolve(path);
if(!(await stat(file)).isFile())throw Error('Audio path must be a file');

async function upload(page,url){
 if(!offset&&length===Infinity){
  await page.locator('#file').setInputFiles(file);
  return;
 }
 // Serve the input only to this Chromium page. Decode and trim on-device,
 // keeping the source channel layout without writing an excerpt to disk.
 await page.route(url+'/__local_audio__',route=>route.fulfill({path:file}));
 await page.evaluate(async({offset,length})=>{
  const response=await fetch('/__local_audio__');
  if(!response.ok)throw Error('Could not read the local audio');
  const context=new OfflineAudioContext(1,1,44100);
  const audio=await context.decodeAudioData(await response.arrayBuffer());
  const start=Math.floor(offset*audio.sampleRate);
  const frames=Math.min(audio.length-start,Math.ceil(length*audio.sampleRate));
  if(frames<=0)throw Error('The excerpt is outside the recording');
  const channels=audio.numberOfChannels,block=channels*2,pcm=frames*block;
  const bytes=new ArrayBuffer(44+pcm);
  const view=new DataView(bytes);
  const tag=(at,value)=>{for(let i=0;i<value.length;i++)view.setUint8(at+i,value.charCodeAt(i))};
  tag(0,'RIFF');view.setUint32(4,36+pcm,true);tag(8,'WAVE');tag(12,'fmt ');
  view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,channels,true);
  view.setUint32(24,audio.sampleRate,true);view.setUint32(28,audio.sampleRate*block,true);
  view.setUint16(32,block,true);view.setUint16(34,16,true);tag(36,'data');view.setUint32(40,pcm,true);
  for(let ch=0;ch<channels;ch++){
   const samples=audio.getChannelData(ch);
   for(let frame=0;frame<frames;frame++){
    const value=Math.max(-1,Math.min(1,samples[start+frame]));
    view.setInt16(44+frame*block+ch*2,Math.round(value*32767),true);
   }
  }
  const transfer=new DataTransfer();
  transfer.items.add(new File([bytes],'Local excerpt.wav',{type:'audio/wav'}));
  const input=document.querySelector('#file');
  input.files=transfer.files;
  input.dispatchEvent(new Event('change',{bubbles:true}));
 },{offset,length});
}

await checkSongs(async({browser,url,load})=>{
 const context=await browser.newContext({serviceWorkers:'block'});
 try{
  const {data,duration,mapped}=await load(context,page=>upload(page,url));
  const detected=data.notes.length;
  const rows={};
  for(const detail of [50,75,100])rows['Detail '+detail]=noteStats(await mapped(detail),detected,duration);
  console.log('Audio analysed: '+duration.toFixed(2)+' s');
  console.table(rows);
 }finally{await context.close()}
});
