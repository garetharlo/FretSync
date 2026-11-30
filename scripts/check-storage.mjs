import {reveal,closeMore} from './more.mjs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright';
import {preview} from 'vite';

const wav=await readFile('public/test-plucks.wav');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const standard={notes:[],fixes:{}};
const notes=[60,64].map((midiPitch,i)=>({midiPitch,startTime:.15+i*.5,duration:.3,velocity:.8,pitchBend:[]}));
async function waitFor(check,label){
 const deadline=Date.now()+8000;
 while(Date.now()<deadline){
  if(await check())return;
  await delay(50);
 }
 assert.fail(label);
}
async function records(page,key,put){
 return page.evaluate(({key,put})=>new Promise((resolve,reject)=>{
  const request=indexedDB.open('fretsync');
  request.onerror=()=>reject(request.error);
  request.onsuccess=()=>{
   const db=request.result,tx=db.transaction(['songs','tracks'],put?'readwrite':'readonly');
   const songs=tx.objectStore('songs'),tracks=tx.objectStore('tracks');
   const song=put?songs.put(put.song,key):songs.get(key),track=put?tracks.put(put.track,key):tracks.get(key);
   tx.oncomplete=()=>{db.close();resolve({song:song.result,track:track.result})};
   tx.onabort=()=>{db.close();reject(tx.error)};
  };
 }),{key,put});
}
async function seed(page,name,bytes,track=standard,tuningName='Standard',capo=0){
 const key=hash(bytes);
 await records(page,key,{song:{hash:key,name,type:'audio/wav',size:bytes.length,duration:7.5,createdAt:1,lastOpened:1,tuningName,capo,speedReached:0,notes:''},track});
 return key;
}
async function choose(page,name,buffer=wav){
 await page.locator('#file').setInputFiles({name,mimeType:'audio/wav',buffer});
}
// Bars setup, Tuning, Speed and the other practice controls live in the Practice settings sheet.
const openSheet=async page=>(await reveal(page,'#practice-open')).click();
const closeSheet=page=>page.locator('#practice-close').click();
async function openFixture(page){
 await seed(page,'qa-a.wav',wav,{notes,fixes:{}});
 await choose(page,'qa-a.wav');
 await page.locator('#play').waitFor();
}

const checks={
 async A1(page){
  const expected=await page.evaluate(()=>new Promise((resolve,reject)=>{
   const count=10*1024*1024+44,bytes=new Uint8Array(count),header=new DataView(bytes.buffer);
   bytes.set(new TextEncoder().encode('RIFF'),0);
   bytes.set(new TextEncoder().encode('WAVEfmt '),8);
   bytes.set(new TextEncoder().encode('data'),36);
   for(const [offset,value] of [[4,count-8],[16,16],[24,8000],[28,16000],[40,count-44]])header.setUint32(offset,value,true);
   for(const [offset,value] of [[20,1],[22,1],[32,2],[34,16]])header.setUint16(offset,value,true);
   for(let i=44;i<count;i++)bytes[i]=(i^(i>>>9))&255;
   const audio=new Blob([bytes],{type:'audio/wav'}),request=indexedDB.open('fretsync');
   request.onerror=()=>reject(request.error);
   request.onsuccess=()=>{
    const db=request.result,tx=db.transaction('songs','readwrite');
    tx.objectStore('songs').put({hash:'large-audio-proof',name:'Ten MiB generated.wav',type:audio.type,size:audio.size,duration:(count-44)/16000,
     tuningName:'Standard',capo:0,notes:'',speedReached:0,createdAt:1,lastOpened:1,audio},'large-audio-proof');
    tx.oncomplete=async()=>{db.close();resolve([...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))])};
    tx.onabort=()=>{db.close();reject(tx.error)};
   };
  }));
  await page.goto(new URL('#backup',page.url()).href);
  await page.locator('#backup-audio').check();
  const download=page.waitForEvent('download');
  await page.locator('#backup-download').click();
  const file=await (await download).path();
  page.once('dialog',dialog=>dialog.accept());
  await page.getByRole('button',{name:'Remove stored audio'}).click();
  await page.locator('#backup-status').filter({hasText:'Stored audio removed'}).waitFor();
  await page.locator('#backup-file').setInputFiles(file);
  await page.locator('#import-preview').waitFor();
  await page.locator('#backup-confirm').click();
  await page.locator('#backup-status').filter({hasText:'Backup restored.'}).waitFor();
  const actual=await page.evaluate(()=>new Promise((resolve,reject)=>{
   const req=indexedDB.open('fretsync');
   req.onsuccess=()=>{
    const db=req.result,get=db.transaction('songs').objectStore('songs').get('large-audio-proof');
    get.onsuccess=async()=>{
     db.close();
     const audio=get.result.audio;
     resolve({size:audio.size,digest:[...new Uint8Array(await crypto.subtle.digest('SHA-256',await audio.arrayBuffer()))]});
    };
    get.onerror=()=>reject(get.error);
   };
  }));
  assert.deepEqual(actual,{size:10*1024*1024+44,digest:expected});
 },
 async A2(page){
  const saved={notes,fixes:{'0.15000:60':'deleted'},loop:{start:.3,end:2.8},bars:{bpm:120,beats:4,anchor:.3}};
  const key=await seed(page,'qa-a.wav',wav,saved,'Drop D',2);
  await page.evaluate(key=>{
   const get=IDBObjectStore.prototype.get;
   IDBObjectStore.prototype.get=function(id){
    if(this.name==='tracks'&&this.transaction.mode==='readonly'&&id===key){
     IDBObjectStore.prototype.get=get;
     throw new DOMException('Injected failure reading saved tracks','UnknownError');
    }
    return get.call(this,id);
   };
  },key);
  await choose(page,'qa-a.wav');
  await page.locator('#play').waitFor({timeout:60000});
  await waitFor(async()=> (await records(page,key)).song.lastOpened>1,'Import never finished after the injected read error');
  const data=await records(page,key);
  assert.deepEqual([data.track.fixes,data.track.loop,data.track.bars],[saved.fixes,saved.loop,saved.bars],
   'Re-import lost the saved corrections, loop or grid');
  assert.deepEqual(data.track.notes,saved.notes);
  assert.equal(data.song.tuningName,'Drop D');
  assert.equal(data.song.capo,2);
  assert.equal(await page.locator('#notecount').textContent(),'1 NOTES MAPPED','The retried saved track should be used in the UI');
 },
 async A4(page){
  const a=await seed(page,'qa-a.wav',wav,{notes,fixes:{}});
  const other=Buffer.from(wav);other[other.length-12]^=16;
  const b=await seed(page,'qa-b.wav',other,{notes,fixes:{}},'Drop D',2);
  await choose(page,'qa-a.wav');
  await page.locator('#play').waitFor();
  await page.evaluate(()=>{
   const read=File.prototype.arrayBuffer;
   File.prototype.arrayBuffer=function(){
    if(this.name!=='qa-b.wav')return read.call(this);
    return new Promise(resolve=>{window.releaseSecondSong=()=>resolve(read.call(this))});
   };
  });
  await choose(page,'qa-b.wav',other);
  await page.waitForFunction(()=>!!window.releaseSecondSong);
  await page.locator('#menu-open').click();
  await page.locator('#drawer a[data-route=settings]').click();
  await page.locator('#setting-capo').fill('7');
  await page.locator('#setting-tuning').selectOption('Open G');
  await page.evaluate(()=>window.releaseSecondSong());
  await waitFor(async()=> (await records(page,b)).song.lastOpened>1,'Second song did not finish opening in the background');
  const label=await page.locator('#settings-song').textContent({timeout:1000}).catch(()=>null);
  await page.getByRole('button',{name:'Save guitar settings'}).click();
  await page.locator('#settings-status').filter({hasText:'Your guitar settings are saved.'}).waitFor();
  const {song}=await records(page,b);
  assert.deepEqual([song.tuningName,song.capo,label],['Drop D',2,'Tuning and capo for: qa-b.wav'],
   'The guitar form showed a stale song or saved its stale settings to B');
  // Your guitar saves as you change it: the edit made while A was still on screen belongs to A, never to B.
  assert.equal((await records(page,a)).song.tuningName,'Open G');
 },
 async A5(page){
  const key=await seed(page,'qa-a.wav',wav,{notes,fixes:{}});
  await choose(page,'qa-a.wav');
  await page.locator('#play').waitFor();
  await openSheet(page);
  await page.locator('#song-bars summary').click();
  await page.locator('#bars-tempo').fill('120');
  await page.locator('#bars-anchor').click();
  await closeSheet(page);
  await page.getByRole('button',{name:'Loop 2 bars'}).click();
  await (await reveal(page,'#step')).click();
  await page.getByRole('button',{name:/^Remove this note/}).click();
  await waitFor(async()=>{
   const {track}=await records(page,key);
   return track.bars?.bpm===120&&track.loop?.end===4&&Object.values(track.fixes).includes('deleted');
  },'Grid, loop and correction were not all saved');
  assert.equal((await records(page,key)).song.speedReached,0,'Editing an unplayed song invented a completed speed');
 },
 async B1(page){
  await openFixture(page);
  const active=await page.evaluate(async()=>{
   const sources=new Set(),proto=AudioBufferSourceNode.prototype,{start,stop}=proto;
   proto.start=function(...args){const result=start.apply(this,args);sources.add(this);this.addEventListener('ended',()=>sources.delete(this));return result};
   proto.stop=function(...args){const result=stop.apply(this,args);sources.delete(this);return result};
   document.querySelector('#step').click();
   await new Promise(resolve=>setTimeout(resolve,100));
   document.querySelector('#next').click();
   return sources.size;
  });
  assert.equal(active,1,'The first audition is still playing when the next note sounds');
 },
 async B3(page){
  const extended=Buffer.concat([wav,Buffer.alloc(44100)]);
  extended.writeUInt32LE(extended.length-8,4);extended.writeUInt32LE(extended.length-44,40);
  await seed(page,'qa-a.wav',extended,{notes,fixes:{}});
  await choose(page,'qa-a.wav',extended);
  await page.locator('#play').waitFor();
  assert.equal(Number(await page.locator('#wave').getAttribute('aria-valuemax')),8);
  await openSheet(page);
  await page.locator('#song-bars summary').click();
  const tempo=page.locator('#bars-tempo');
  await tempo.fill('120');
  await page.locator('#bars-anchor').click();
  await closeSheet(page);
  await page.locator('#bars-loop-2').click();
  await openSheet(page);
  await tempo.press('Control+a');
  await tempo.pressSequentially('200');
  await tempo.press('Enter');
  assert.match(await page.locator('#loopreadout').textContent(),/Loop 0:00 to 0:03/,'Retyping BPM discarded bars 1–2');
  assert(await page.locator('#bars-next').isEnabled(),'The two-bar selection must remain navigable');
 },
 async B5(page){
  await openFixture(page);
  await openSheet(page);
  await page.locator('#song-bars summary').click();
  await page.locator('#bars-meter').selectOption('6');
  await page.locator('#bars-tempo').fill('60');
  await page.locator('#bars-anchor').click();
  await closeSheet(page);
  await page.locator('#bars-loop-2').click();
  assert.match(await page.locator('#loopreadout').textContent(),/Loop 0:00 to 0:04/,'Song 6/8 must use the same dotted-quarter BPM as Metronome');
 },
 async B6a(page){
  await seed(page,'second.wav',wav,{notes,fixes:{}});
  await page.evaluate(()=>{
   const read=File.prototype.arrayBuffer;
   window.physicalReads=[];
   File.prototype.arrayBuffer=function(){
    window.physicalReads.push(this.name);
    if(this.name!=='first.wav')return read.call(this);
    return new Promise(resolve=>{window.finishFirst=()=>resolve(read.call(this))});
   };
  });
  await choose(page,'first.wav');
  await page.waitForFunction(()=>!!window.finishFirst);
  await page.locator('#cancel').click();
  await choose(page,'second.wav');
  await delay(350);
  const state=await page.evaluate(()=>[window.physicalReads,document.querySelector('#analysislabel').textContent]);
  await page.evaluate(()=>window.finishFirst());
  assert.deepEqual(state,[['first.wav'],'Finishing the previous file…'],'Two physical reads ran at the same time or waiting was unexplained');
  await page.locator('#play').waitFor();
 },
 async B6b(page){
  await page.evaluate(()=>{window.Worker=class {constructor(){throw new Error('Injected transcription worker failure')}}});
  await page.locator('#file').setInputFiles('public/test-plucks.wav');
  await page.locator('#no-tab-guess').click();
  await page.locator('#song-notice').filter({hasText:'The note search could not finish'}).waitFor();
  const button=page.getByRole('button',{name:'Re-check speed-up methods'});
  assert.equal(await button.count(),1,'The first failure has no visible Re-check action');
  await button.click();
  assert.match(await page.locator('#song-notice').textContent(),/reset/);
 },
 async B6c(page){
  await page.addInitScript(()=>{
   const request=async()=>{
    const audio=new AudioContext(),stream=audio.createMediaStreamDestination().stream;
    window.testTrack=stream.getAudioTracks()[0];
    return stream;
   };
   Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:request});
   const RealWorker=window.Worker;
   window.Worker=class extends RealWorker{
    constructor(url,options){
     super(url,options);
     if(String(url).includes('pitch.worker'))setTimeout(()=>this.dispatchEvent(new ErrorEvent('error',{message:'Injected pitch worker failure'})),100);
    }
   };
  });
  const origin=new URL(page.url()).origin;
  await page.goto(origin+'/?tuner-test#tuner');
  await page.locator('#tuner-toggle').waitFor();
  await delay(250);
  const defaults=page.getByRole('button',{name:'Get started'});
  if(await defaults.isVisible())await defaults.click();
  await page.locator('#tuner-toggle').click();
  await page.waitForFunction(()=>!!window.testTrack);
  await delay(350);
  assert.equal(await page.evaluate(()=>window.testTrack.readyState),'ended','A failed pitch worker left the microphone track live');
  assert.match(await page.locator('#microphone-status').textContent(),/stopped/i);
 },
 async B6d(page){
  await openFixture(page);
  await page.evaluate(()=>{
   const transaction=IDBDatabase.prototype.transaction;
   IDBDatabase.prototype.transaction=function(stores,mode,...options){
    if(mode==='readwrite'&&Array.from(typeof stores==='string'?[stores]:stores).includes('songs')){
     throw new DOMException('Injected song tuning write failure','QuotaExceededError');
    }
    return transaction.call(this,stores,mode,...options);
   };
  });
  await openSheet(page);
  await page.locator('#tuning').selectOption('Drop D');
  await delay(100);
  assert.match(await page.locator('#song-notice').textContent(),/could not save.*tuning/i);
 },
 async C1(page){
  await openFixture(page);
  await openSheet(page);
  await page.locator('#speed').fill('67');
  await page.locator('.studio-brand').click();
  await page.locator('#home-resume').click();
  await page.getByRole('heading',{name:'Song',exact:true}).waitFor({state:'attached'});
  await page.locator('#song-ready').waitFor();
  await page.waitForFunction(()=>document.querySelector('#analysis').hidden);
  await delay(150);
  assert(await page.locator('#play').isVisible(),'Resume discarded the recording that was already loaded');
  assert.equal(await page.locator('#speed').inputValue(),'67');
  await page.evaluate(()=>{location.hash='backup'});
  await page.locator('#backup-songs [data-song]').first().click();
  await page.waitForFunction(()=>location.hash==='#learn');
  await page.waitForFunction(()=>document.querySelector('#analysis').hidden);
  await delay(150);
  assert(await page.locator('#play').isVisible(),'Open song in Backup also discarded loaded audio');
 },
 async C2(page){
  const a=await seed(page,'qa-a.wav',wav,{notes,fixes:{}});
  const other=Buffer.from(wav);other[other.length-12]^=16;
  const b=await seed(page,'qa-b.wav',other,{notes,fixes:{}},'Drop D',2);
  await choose(page,'qa-a.wav');
  await page.locator('#play').waitFor();
  await page.evaluate(()=>{
   const read=File.prototype.arrayBuffer;
   File.prototype.arrayBuffer=function(){
    if(this.name!=='qa-b.wav')return read.call(this);
    return new Promise(resolve=>{window.releaseSecondSong=()=>resolve(read.call(this))});
   };
  });
  await choose(page,'qa-b.wav',other);
  await page.waitForFunction(()=>!!window.releaseSecondSong);
  await page.locator('#menu-open').click();
  await page.locator('#drawer a[data-route=settings]').click();
  await page.locator('#setting-capo').fill('7');
  await page.evaluate(()=>window.releaseSecondSong());
  await waitFor(async()=> (await records(page,b)).song.lastOpened>1,'Song B did not finish opening');
  assert.match(await page.locator('#settings-status').textContent(),/song changed/i,'A changed active song silently reset the form');
  assert.equal(await page.locator('#setting-capo').inputValue(),'2');
  assert.match(await page.locator('#settings-song').textContent(),/qa-b\.wav/);
  assert.equal((await records(page,a)).song.capo,0);
 },
 async C5(page){
  await page.setViewportSize({width:844,height:390});
  await openFixture(page);
  await openSheet(page);
  await page.locator('#song-bars summary').click();
  const tempo=page.locator('#bars-tempo');
  await page.waitForTimeout(120);
  // Page content has to end above the sticky playback row and the bottom bar (stage blue).
  const fit=locator=>locator.evaluate(element=>{
   const box=element.getBoundingClientRect(),main=document.querySelector('#song-bar .bar-main'),nav=document.querySelector('#primary-nav'),bottom=Math.min(...[main,nav].map(e=>e&&e.getBoundingClientRect().height?e.getBoundingClientRect().top:innerHeight));
   return box.width>0&&box.height>0&&box.top>=0&&box.bottom<=bottom;
  });
  assert(await fit(tempo),'Opening Bars takes another scroll to reach the tempo');
  await tempo.fill('120');
  await page.locator('#bars-anchor').click();
  await page.locator('#song-bars summary').click();
  await closeSheet(page);
  // With the sheet closed, one scroll to the waveform shows the loop buttons and the loop tempo together.
  await page.locator('#wave').evaluate(element=>{element.scrollIntoView({block:'start'});scrollBy(0,-8)});
  assert(await fit(page.locator('#bars-loop-2')),'A configured grid should need zero taps to expose Loop 2 bars');
  assert(await fit(page.locator('#bars-count-tempo')));
 },
 async C6(page){
  await choose(page,'qa-first.wav');
  await page.locator('#play').waitFor({timeout:60000});
  await reveal(page,'#keep-audio-offer');
  await page.locator('#keep-audio-offer').waitFor({timeout:3000}).catch(()=>{assert.fail('The first saved song does not explain that audio is off by default')});
  assert.match(await page.locator('#keep-audio-offer').innerText(),/Audio is off by default.*choose the file again/i);
  assert.equal(await page.getByRole('switch',{name:'Keep original audio'}).isChecked(),false);
  await page.getByRole('switch',{name:'Keep original audio'}).check();
  await page.locator('#keep-audio-status').filter({hasText:'Audio saved'}).waitFor();
  const key=hash(wav);
  const size=await page.evaluate(key=>new Promise(resolve=>{
   const request=indexedDB.open('fretsync');
   request.onsuccess=()=>{
    const db=request.result,get=db.transaction('songs').objectStore('songs').get(key);
    get.onsuccess=()=>{db.close();resolve(get.result.audio?.size)};
   };
  }),key);
  assert.equal(size,wav.length);
  await page.getByRole('switch',{name:'Keep original audio'}).uncheck();
  await page.locator('#keep-audio-status').filter({hasText:'Future songs will ask'}).waitFor();
  await page.reload();
  const next=Buffer.from(wav);next[next.length-8]^=16;
  await choose(page,'qa-next.wav',next);
  await page.locator('#play').waitFor();
  await page.waitForFunction(key=>new Promise(resolve=>{
   const request=indexedDB.open('fretsync');
   request.onsuccess=()=>{
    const db=request.result,get=db.transaction('songs').objectStore('songs').get(key);
    get.onsuccess=()=>{db.close();resolve(!!get.result&&!get.result.audio)};
   };
  }),hash(next));
  assert(await page.locator('#keep-audio-offer').isHidden());
 }
};

const server=await preview({preview:{host:'127.0.0.1',port:0,strictPort:true}});
let browser,failed=false;
try{
 const {port}=server.httpServer.address();
 assert.notEqual(port,5173);
 browser=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader']});
 for(const [name,check] of Object.entries(checks)){
  if(process.argv.length>2&&!process.argv.includes(name))continue;
  const context=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});
  try{
   const page=await context.newPage();
   page.setDefaultTimeout(10000);
   await page.goto('http://127.0.0.1:'+port+'/#learn');
   await page.getByRole('button',{name:'Get started'}).click();
   await page.locator('#testtrack').waitFor();
   await check(page);
   console.log(name+' passed in Chromium Headless Shell '+browser.version());
  }catch(error){failed=true;console.error(name,error)}
  finally{await context.close()}
 }
}finally{
 await browser?.close();
 await server.close();
}
if(failed)process.exitCode=1;
