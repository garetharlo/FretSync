import {reveal,closeMore} from './more.mjs';
// Browser check for prepared notes. Run `npm run build` first; this serves dist on its own free port.
// Usage: node scripts/check-prepared-notes.mjs [--shots=<folder>]
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {preview} from 'vite';

const shotsArg=process.argv.find(a=>a.startsWith('--shots='));
const shots=shotsArg?shotsArg.slice(8):'';
if(shots)await mkdir(shots,{recursive:true});
const wav=await readFile('public/test-plucks.wav');
const hash=createHash('sha256').update(wav).digest('hex');
const notesText=await readFile('scripts/fixtures/prepared-demo.fretsync-notes.json','utf8');
const notesFile={name:'demo.fretsync-notes.json',mimeType:'application/json',buffer:Buffer.from(notesText)};
const wavFile={name:'test-plucks.wav',mimeType:'audio/wav',buffer:wav};
const withChanges=change=>{const file=JSON.parse(notesText);change(file);return {name:'changed.fretsync-notes.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(file))}};
const results=[];
const check=async(name,run)=>{await run();results.push(name);console.log('ok  '+name)};

const server=await preview({preview:{host:'127.0.0.1',port:0,strictPort:true}});
const address=server.httpServer.address();
assert(address&&typeof address==='object'&&address.port!==5173,'Expected a disposable preview port');
const origin='http://127.0.0.1:'+address.port;
let browser;
try{
 browser=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader']});
 const context=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});
 const page=await context.newPage();
 page.setDefaultTimeout(15000);
 const modelRequests=[];
 page.on('request',request=>{if(/\/(model|wasm)\//.test(request.url()))modelRequests.push(request.url())});
 await page.addInitScript(()=>{
  window.qaStages=[];
  new MutationObserver(()=>{
   const label=document.getElementById('analysislabel');
   if(label&&label.textContent&&!window.qaStages.includes(label.textContent))window.qaStages.push(label.textContent);
  }).observe(document,{childList:true,characterData:true,subtree:true});
 });
 const shot=async name=>{if(shots)await page.screenshot({path:join(shots,name)})};
 const result=()=>page.locator('#song-result');
 const notice=()=>page.locator('#song-notice');
 const records=()=>page.evaluate(key=>new Promise((resolve,reject)=>{
  const open=indexedDB.open('fretsync');
  open.onerror=()=>reject(open.error);
  open.onsuccess=()=>{
   const db=open.result,tx=db.transaction(['songs','tracks']);
   const song=tx.objectStore('songs').get(key),track=tx.objectStore('tracks').get(key);
   tx.oncomplete=()=>{db.close();resolve({song:song.result,track:track.result})};
  };
 }),hash);
 const openSheet=async()=>{if(await page.locator('#practice-settings').isHidden())await (await reveal(page,'#practice-open')).click()};
 const readStep=async()=>({
  items:await page.locator('#step-accessible [data-step-note]').allTextContents(),
  counter:await page.locator('#step-counter').textContent(),
  highlights:JSON.parse(await page.locator('#fretboard').getAttribute('data-highlights')||'[]'),
  big:await page.locator('#now-note').textContent(),
  where:await page.locator('#now-where').textContent(),
 });
 const stepTo=async index=>{
  const wanted='Note '+(index+1)+' of';
  await page.waitForFunction(w=>document.querySelector('#step-counter')?.textContent?.startsWith(w),wanted);
  await page.waitForFunction(()=>document.querySelector('#fretboard').dataset.highlights);
  await page.waitForTimeout(150);
  return readStep();
 };
 // The canvas is drawn at the current page scale; sample just above each disc's centre where no letter sits.
 const amberAt=highlights=>page.evaluate(points=>{
  const canvas=document.getElementById('fretboard'),ctx=canvas.getContext('2d'),scale=canvas.width/canvas.clientWidth;
  return points.map(p=>{const d=ctx.getImageData(Math.round(p.x*scale),Math.round((p.y-p.radius*.8)*scale),1,1).data;return [d[0],d[1],d[2]]});
 },highlights);
 const isAmber=([r,g,b])=>r>=235&&g>=70&&g<=150&&b>=15&&b<=60; // the sounding note is the hot-orange disc (gradient #FF8A2B to #FF4D1A) in the Gemini look

 const welcome=()=>page.locator('#welcome-skip').click({timeout:4000}).catch(()=>{});
 await page.goto(origin+'/#learn');
 await page.locator('#choose-recording').waitFor();
 await welcome();

 await check('a notes file on its own asks for the recording too, and nothing loads',async()=>{
  await page.locator('#file').setInputFiles(notesFile);
  await notice().waitFor();
  assert.match(await notice().textContent(),/recording/i);
  assert.match(await notice().textContent(),/prepared notes file/i);
  assert(await page.locator('#song-empty').isVisible(),'The empty Song screen should stay');
  assert(await page.locator('#song-ready').isHidden());
 });

 await check('audio and notes chosen together skip the analysis completely',async()=>{
  await page.locator('#file').setInputFiles([wavFile,notesFile]);
  await page.locator('#play').waitFor();
  await result().filter({hasText:'Notes from a tab'}).waitFor();
  const stages=await page.evaluate(()=>window.qaStages);
  assert(!stages.some(s=>/Finding the notes|pitch model/i.test(s)),'An analysis stage ran: '+stages.join(' | '));
  assert.deepEqual(modelRequests,[],'The note model or its runtime was requested');
 });

 await check('status line and count read "Notes from a tab"',async()=>{
  assert.equal((await result().textContent()).trim(),'Notes from a tab');
  assert(!/·/.test(await result().textContent()),'A middle dot is in the status line');
  assert.match(await page.locator('#prepared-info').textContent(),/Using prepared notes for Made-up prepared notes/);
  assert.match(await page.locator('#prepared-info').textContent(),/Written by hand/);
  assert(await page.locator('#prepared-warning').isHidden(),'Warning shown for matching lengths: '+await page.locator('#prepared-warning').evaluate(e=>e.hidden+'|'+e.textContent+'|'+getComputedStyle(e).display));
  await shot('song-prepared-1440x900.png');
 });

 await check('stepping shows the file string and fret, not the app\'s own choice',async()=>{
  await (await reveal(page,'#step')).click();
  const first=await stepTo(0);
  assert.deepEqual(first.items,['E4, string 1, fret 0']);
  await (await reveal(page,'#next')).click();
  const second=await stepTo(1);
  // F#4 is also string 1, fret 2: the app's mapper would choose that.
  assert.deepEqual(second.items,['F♯4, string 2, fret 7']);
  assert.equal(second.where,'String 2, fret 7');
  assert.equal(second.highlights.length,1);
  await (await reveal(page,'#next')).click();
  assert.deepEqual((await stepTo(2)).items,['D4, string 3, fret 7']);
 });

 await check('a double-stop shows two red discs and the read-out names both notes',async()=>{
  await (await reveal(page,'#next')).click();
  const dbl=await stepTo(3);
  assert.equal(dbl.highlights.length,2,'Expected two discs');
  assert.deepEqual([...dbl.items].sort(),['C♯4, string 2, fret 2','G♯3, string 3, fret 1']);
  assert.equal(dbl.big.trim(),'C♯4 + G♯3');
  assert.equal(dbl.where,'String 2, fret 2; String 3, fret 1');
  const pixels=await amberAt(dbl.highlights);
  assert(pixels.every(isAmber),'Both discs should be red: '+JSON.stringify(pixels));
  assert.notEqual(dbl.highlights[0].y,dbl.highlights[1].y,'The discs sit on different strings');
  await shot('double-stop-1440x900.png');
  await (await reveal(page,'#next')).click();
  const single=await stepTo(4);
  assert.deepEqual(single.items,['B5, string 1, fret 19']);
  assert.equal(single.big.trim(),'B5');
  assert.equal(single.highlights.length,1);
  assert(!(await page.locator('#now-note').evaluate(e=>e.classList.contains('multi'))),'A single note must keep the single-note look');
 });

 await check('a high-fret note and a low string land where the file says',async()=>{
  await (await reveal(page,'#next')).click();
  assert.deepEqual((await stepTo(5)).items,['E3, string 5, fret 7']);
  await page.locator('#live').click();
 });

 await check('the Detail control still works on prepared notes (Lead line shows the top note only)',async()=>{
  await openSheet();
  await page.locator('#song-detail').fill('0');
  await page.locator('#song-detail').dispatchEvent('input');
  await page.waitForFunction(()=>document.getElementById('notecount').textContent.startsWith('7 '));
  assert.equal((await result().textContent()).trim(),'Notes from a tab');
  await page.locator('#song-detail').fill('50');
  await page.locator('#song-detail').dispatchEvent('input');
  await page.waitForFunction(()=>document.getElementById('song-result').textContent.trim()==='Notes from a tab');
  await shot('practice-settings-1440x900.png');
  await page.locator('#practice-close').click();
 });

 await check('the song is saved as prepared with title and source kept',async()=>{
  const {song,track}=await records();
  assert(song,'No saved song');
  assert.equal(track.prepared.title,'Made-up prepared notes');
  assert.match(track.prepared.source,/Written by hand/);
  assert.equal(track.notes.length,8);
  assert.deepEqual(track.notes[1].fixed,{string:4,fret:7});
 });

 await check('after a reload the saved song opens from Saved songs with its prepared notes and no file',async()=>{
  await page.reload();
  await page.goto(origin+'/#backup');
  await welcome();
  await page.locator('[data-song]').first().waitFor();
  await page.locator('[data-song]').first().click();
  await result().filter({hasText:'Notes from a tab'}).waitFor();
  assert.equal((await result().textContent()).trim(),'Notes from a tab');
  assert(await page.locator('#play').isHidden(),'No audio should be loaded yet');
  await (await reveal(page,'#step')).click();
  await (await reveal(page,'#next')).click();
  assert.deepEqual((await stepTo(1)).items,['F♯4, string 2, fret 7']);
  await page.locator('#live').click();
 });

 await check('choosing just the recording again keeps the prepared notes (no analysis)',async()=>{
  await page.locator('#file').setInputFiles(wavFile);
  await page.locator('#play').waitFor();
  assert.equal((await result().textContent()).trim(),'Notes from a tab');
  const stages=await page.evaluate(()=>window.qaStages);
  assert(!stages.some(s=>/Finding the notes|pitch model/i.test(s)),'Analysis ran on reconnect');
 });

 await check('Back to FretSync\'s own notes re-runs the analysis, and prepared notes can be attached again',async()=>{
  await openSheet();
  assert(await page.locator('#prepared-use').isVisible());
  assert(await page.locator('#prepared-back').isVisible());
  await page.locator('#prepared-controls').scrollIntoViewIfNeeded();
  await shot('practice-settings-prepared-1440x900.png');
  await page.locator('#prepared-back').click();
  await page.locator('#analysis').waitFor({state:'visible'});
  await result().filter({hasText:/Found a clear lead line|No clear guitar found/}).waitFor({timeout:240000});
  assert.match(await page.locator('#prepared-info').textContent(),/finding the notes itself/);
  assert(await page.locator('#prepared-back').isHidden(),'The back button should go away');
  assert.equal((await records()).track.prepared,undefined);
  await openSheet();
  const chooser=page.waitForEvent('filechooser');
  await page.locator('#prepared-use').click();
  await (await chooser).setFiles(notesFile);
  await result().filter({hasText:'Notes from a tab'}).waitFor();
  assert((await records()).track.prepared,'Attached notes were not saved');
  await openSheet();
  assert(await page.locator('#prepared-back').isVisible());
  await page.locator('#prepared-controls').scrollIntoViewIfNeeded();
  await shot('practice-settings-attached-1440x900.png');
  await page.locator('#practice-close').click();
 });

 await check('an invalid notes file is refused with a plain message and the song stays as it was',async()=>{
  const before=[(await result().textContent()).trim(),await page.locator('#filename').textContent()];
  await page.locator('#prepared-file').setInputFiles({name:'wrong.fretsync-notes.json',mimeType:'application/json',buffer:Buffer.from('{"format":"something-else","notes":[]}')});
  await notice().filter({hasText:'not a FretSync notes file'}).waitFor();
  assert.deepEqual([(await result().textContent()).trim(),await page.locator('#filename').textContent()],before);
  assert(await page.locator('#play').isVisible(),'The loaded song was disturbed');
  await shot('invalid-file-1440x900.png');
  await page.locator('#file').setInputFiles([wavFile,withChanges(f=>{f.notes[2].midi=120})]);
  await notice().filter({hasText:'pitch outside the range of a guitar'}).waitFor();
  assert.match(await notice().textContent(),/Note 3/);
  assert.deepEqual([(await result().textContent()).trim(),await page.locator('#filename').textContent()],before);
  assert(await page.locator('#analysis').isHidden(),'A refused file must not start loading');
 });

 await check('a notes file longer than the recording by over 2 seconds loads with a visible warning',async()=>{
  await page.locator('#file').setInputFiles([wavFile,withChanges(f=>{f.duration=60})]);
  await page.locator('#prepared-warning').waitFor({state:'visible'});
  assert.match(await page.locator('#prepared-warning').textContent(),/may not line up with this recording/);
  assert.equal((await result().textContent()).trim(),'Notes from a tab');
  await shot('length-warning-1440x900.png');
  await page.locator('#file').setInputFiles([wavFile,withChanges(f=>{f.duration=9.4})]);
  await page.waitForFunction(()=>document.getElementById('prepared-warning').hidden);
 });

 await check('a notes file that covers only part of the song says so in the status line',async()=>{
  await page.locator('#file').setInputFiles([wavFile,withChanges(f=>{f.covers={start:1,end:6}})]);
  await result().filter({hasText:'Notes from a tab for 0:01 to 0:06'}).waitFor();
  assert.equal((await records()).track.prepared.covers.end,6);
 });

 await check('a phone-sized screen shows the same song, status line and double-stop',async()=>{
  await page.locator('#file').setInputFiles([wavFile,notesFile]);
  await result().filter({hasText:'Notes from a tab'}).waitFor();
  await page.setViewportSize({width:390,height:844});
  await page.waitForTimeout(300);
  await shot('song-prepared-390x844.png');
  await (await reveal(page,'#step')).click();
  for(let i=0;i<3;i++)await (await reveal(page,'#next')).click();
  const dbl=await stepTo(3);
  assert.equal(dbl.highlights.length,2);
  assert.equal(dbl.big.trim(),'C♯4 + G♯3');
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
  assert(overflow<=0,'The page scrolls sideways by '+overflow+'px');
  await shot('double-stop-390x844.png');
 });
 console.log('\n'+results.length+' prepared-notes checks passed');
}finally{
 await browser?.close();
 await server.close();
}
