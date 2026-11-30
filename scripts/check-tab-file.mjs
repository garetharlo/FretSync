// Browser check for "Add a tab file", with made-up files only. Run `npm run build` first; this serves dist on port 5199.
// Usage: node scripts/check-tab-file.mjs
//        node scripts/check-tab-file.mjs --shots=<folder>
import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {preview} from 'vite';
import {CAPO,LEAD,TAB_NAME,WAVE_NAME,playedNotes,tabBytes,waveBytes} from './fixtures/made-up-capo.mjs';

const arg=name=>process.argv.find(a=>a.startsWith('--'+name+'='))?.slice(name.length+3)||'';
const shots=arg('shots');
if(shots)mkdirSync(shots,{recursive:true});
const temp=mkdtempSync(join(tmpdir(),'fretsync-tab-file-check-'));
const file=(name,bytes)=>{const path=join(temp,name);writeFileSync(path,bytes);return path};
const wave=file(WAVE_NAME,waveBytes()),tab=file(TAB_NAME,tabBytes());
const junkTab=file('broken.gp5',Buffer.alloc(400,7)),junkWave=file('broken-recording.wav',Buffer.alloc(400,7)),other=file('notes.pdf','not a tab');
const results=[];
const check=async(name,run)=>{await run();results.push(name);console.log('ok  '+name)};
const server=await preview({preview:{host:'127.0.0.1',port:5199,strictPort:true}});
const origin='http://127.0.0.1:5199';
let browser;
try{
 browser=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader']});
 const errors=[],outside=[];
 const open=async()=>{
  const context=await browser.newContext({viewport:{width:1480,height:924},acceptDownloads:true});
  const page=await context.newPage();
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('request',r=>{if(!/^(data|blob):/.test(r.url())&&!r.url().startsWith(origin))outside.push(r.url())});
  page.setDefaultTimeout(30000);
  await page.goto(origin+'/?diagnostics#learn');
  await page.locator('#choose-recording').waitFor();
  await page.waitForFunction(()=>!!document.querySelector('#add-tab-empty').onclick);
  await page.locator('#welcome-skip').click({timeout:4000}).catch(()=>{});
  return page;
 };
 let page=await open();
 const shot=async name=>{if(shots)await page.screenshot({path:join(shots,name+'.png')})};
 const pick=async(button,files)=>{
  const chooser=page.waitForEvent('filechooser');
  await page.locator(button).click();
  await (await chooser).setFiles(files);
 };
 const says=text=>page.locator('#song-notice').filter({hasText:text}).waitFor();
 const card=page.locator('#find-tab'),lane=page.locator('#tab-canvas');
 const plan=()=>page.evaluate(()=>{let got;window.dispatchEvent(new CustomEvent('fretsync:inspect-note-plan',{detail:v=>{got=v}}));return got.notes.map(n=>({start:n.startTime,fret:n.position?.fret,string:n.position?6-n.position.string:null,midi:n.midiPitch}))});
 const stored=(p,store)=>p.evaluate(store=>new Promise(resolve=>{const r=indexedDB.open('fretsync');r.onsuccess=()=>{const db=r.result,g=db.transaction(store).objectStore(store).getAll();g.onsuccess=()=>{db.close();resolve(g.result.map(v=>{const {audio,audioBlob,...rest}=v;return rest}))}}}),store);
 /** Every note on the tab's own string and fret, near the time the recording plays it, with the capo set. */
 const correct=async()=>{
  const notes=(await plan()).sort((a,b)=>a.start-b.start);
  assert.deepEqual(notes.map(n=>[n.fret,n.string]),LEAD.map(([fret,string])=>[fret,string]),'Wrong strings or frets');
  const late=Math.max(...notes.map((n,i)=>Math.abs(n.start-playedNotes()[i].start)));
  assert(late<.15,'Notes are up to '+late+' s from the recording');
  assert.equal(await page.locator('#tuning').inputValue(),'Standard');
  const songs=await stored(page,'songs');
  assert.deepEqual(songs.map(s=>[s.tuningName,s.capo]),[['Standard',CAPO]]);
 };

 await check('the empty song screen has the button beside Choose a recording',async()=>{
  const a=await page.locator('#choose-recording').boundingBox(),b=await page.locator('#add-tab-empty').boundingBox();
  assert(Math.abs(a.y-b.y)<2&&b.x>a.x,'Not beside Choose a recording');
  await shot('after-song-screen-empty');
 });

 await check('a bad tab file, or the wrong kind of file, gets a short message and saves nothing',async()=>{
  await pick('#add-tab-empty',[wave,junkTab]);
  await says('FretSync could not read that tab file.');
  assert(await card.isHidden());
  await shot('after-bad-file-message');
  await pick('#add-tab-empty',[other]);
  await says('Choose one recording and one Guitar Pro file');
  assert.equal((await stored(page,'kept')).length,0);
 });

 await check('a bad recording gets a short message on the part list and saves nothing',async()=>{
  await pick('#add-tab-empty',[junkWave,tab]);
  await card.waitFor();
  await page.locator('#find-tab-use').click();
  await page.locator('#find-tab-status').filter({hasText:'FretSync could not read that recording.'}).waitFor();
  await page.keyboard.press('Escape');
  await card.waitFor({state:'hidden'});
  assert.equal((await stored(page,'kept')).length,0);
 });

 await check('the recording and the tab can be picked one after the other, then the part list appears',async()=>{
  await pick('#add-tab-empty',[wave]);
  await says('choose the Guitar Pro file');
  await pick('#add-tab-empty',[tab]);
  await card.waitFor();
  const parts=page.locator('#find-tab-part-list label');
  assert.deepEqual(await parts.allTextContents(),['Lead guitar, 40 notesRecommended','Rhythm guitar, 16 notes','Bass, 8 notes']);
  assert(await parts.nth(0).locator('input').isChecked());
  assert(await parts.nth(2).locator('input').isDisabled());
  await shot('after-part-list');
 });

 await check('Use this part lines the tab up and opens it with the tab tuning and capo',async()=>{
  await page.locator('#find-tab-use').click();
  await lane.waitFor({state:'visible',timeout:90000});
  await says('40 notes lined up with your recording.');
  await correct();
  await shot('after-song-opened');
 });

 await check('step by step, the first note reads as the open low string with the capo on',async()=>{
  await page.locator('#more-open').click();
  await page.locator('#step').click();
  await page.locator('#now-where').filter({hasText:'Open string 6'}).waitFor();
  await shot('after-capo-first-note');
  await page.locator('#more-open').click();
  await page.locator('#live').click();
  await page.locator('#more-close').click().catch(()=>{});
 });

 await check('pressing Play moves the notes',async()=>{
  await page.locator('#countin').evaluate(e=>{e.checked=false;e.dispatchEvent(new Event('change',{bubbles:true}))});
  await page.locator('#restart').click();
  await page.waitForFunction(()=>Number(document.querySelector('#tab-canvas').getAttribute('aria-valuenow'))<.5);
  const picture=()=>lane.evaluate(c=>c.toDataURL()),neck=()=>page.locator('#fretboard').evaluate(c=>c.toDataURL());
  const t0=Number(await lane.getAttribute('aria-valuenow')),a=await picture(),n=await neck();
  await page.locator('#play').click();
  await page.waitForTimeout(5000);
  const t1=Number(await lane.getAttribute('aria-valuenow'));
  assert(t1>t0+2,'The playhead did not advance: '+t0+' to '+t1);
  assert.notEqual(await picture(),a,'The tab did not move');
  assert.notEqual(await neck(),n,'The neck did not change');
  assert((await page.locator('#now-where').textContent()).length>0,'No note is shown');
  await shot('after-playing');
  await page.locator('#play').click();
 });

 await check('the song list panel has the button, and the song is listed with its tab',async()=>{
  await page.locator('#songs-open').click();
  const a=await page.locator('#songs-choose').boundingBox(),b=await page.locator('#songs-add-tab').boundingBox();
  assert(Math.abs(a.y-b.y)<2&&b.x>a.x,'Not beside Choose a recording');
  assert.equal(await page.locator('#songs-panel .library-tag').textContent(),'tab');
  await shot('after-song-list');
  await page.locator('#songs-close').click();
 });

 await check('after a reload the song reopens with the same notes, tuning and capo',async()=>{
  await page.reload();
  await page.goto(origin+'/?diagnostics#learn');
  await page.locator('#song-empty [data-library-song]').first().click();
  await lane.waitFor({state:'visible'});
  await correct();
 });

 await check('adding a tab for a song that has one asks first; with the song open the tab alone is enough',async()=>{
  await page.locator('#songs-open').click();
  await pick('#songs-add-tab',[tab]);
  await card.waitFor();
  await page.locator('#find-tab-use').click();
  await page.locator('#find-tab-status').filter({hasText:'already has a tab'}).waitFor();
  assert.equal(await page.locator('#find-tab-use').textContent(),'Replace the tab');
  await page.locator('#find-tab-close').click();
  await card.waitFor({state:'hidden'});
  assert.equal((await stored(page,'kept')).length,1);
 });

 await check('a backup restored on a fresh copy brings back the tab, tuning and capo',async()=>{
  await page.goto(origin+'/?diagnostics#backup');
  const download=page.waitForEvent('download');
  await page.locator('#backup-download').click();
  const saved=join(temp,'backup.json');
  await (await download).saveAs(saved);
  await page.context().close();
  page=await open();
  await page.goto(origin+'/?diagnostics#backup');
  await page.locator('#backup-file').setInputFiles(saved);
  await page.locator('#backup-confirm:enabled').click();
  await page.locator('#backup-songs [data-song]').click();
  await page.locator('#choose-next-recording').waitFor({state:'attached'});
  // The backup was made without audio, so the app asks for the recording again.
  await page.locator('#more-open').click();
  await pick('#choose-next-recording',[wave]);
  await page.locator('#tab-canvas').waitFor({state:'visible'});
  await correct();
  await shot('after-restore');
 });

 assert.deepEqual(errors,[],'Page errors');
 assert.deepEqual(outside,[],'Requests left this device');
 console.log(results.length+' tab file checks passed');
}finally{
 await browser?.close();
 await new Promise(resolve=>server.httpServer.close(resolve));
 rmSync(temp,{recursive:true,force:true});
}
