import {reveal,closeMore} from './more.mjs';
// Browser check for picking and keeping songs on this device. Run `npm run build` first; this serves dist on its own free port.
// Nothing under library/ and nothing outside this origin is ever requested; Add a song opens the file picker, a recording plus its
// notes file are kept and survive a reload, the same recording is never listed twice, a notes file picked later joins the kept song,
// and a timing change is saved on the device.
// Usage: node scripts/check-app-mode.mjs [--shots=<folder>]
import assert from 'node:assert/strict';
import {copyFileSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {preview} from 'vite';

const arg=name=>process.argv.find(a=>a.startsWith('--'+name+'='))?.slice(name.length+3)||'';
const shots=arg('shots');
if(shots)mkdirSync(shots,{recursive:true});
const picks=mkdtempSync(join(tmpdir(),'fretsync-app-mode-picks-'));
const base=JSON.parse(readFileSync('scripts/fixtures/tab-lane-demo.fretsync-notes.json','utf8'));
// The files "picked on the device": the demo recording and tab, and a second recording (one sample changed) with no tab.
const WAV=join(picks,'test-plucks.wav'),NOTES=join(picks,'tab-lane-demo.fretsync-notes.json'),BARE=join(picks,'Bare_Take.wav');
copyFileSync('public/test-plucks.wav',WAV);
copyFileSync('scripts/fixtures/tab-lane-demo.fretsync-notes.json',NOTES);
const NOTES2=join(picks,'Attached.fretsync-notes.json');writeFileSync(NOTES2,JSON.stringify({...base,title:'Attached tune'}));
const bytes=Buffer.from(readFileSync('public/test-plucks.wav'));bytes[4100]^=1;writeFileSync(BARE,bytes);
const bareSize=bytes.length,wavSize=readFileSync(WAV).length;

const results=[];
const check=async(name,run)=>{await run();results.push(name);console.log('ok  '+name)};
const welcome=p=>p.locator('#welcome-skip').click({timeout:3000}).catch(()=>{});
const starts=p=>p.evaluate(()=>{let out;window.dispatchEvent(new CustomEvent('fretsync:inspect-note-plan',{detail:v=>{out=v.notes.map(n=>Number(n.startTime.toFixed(3)))}}));return out});
const keptRows=p=>p.evaluate(()=>new Promise((resolve,reject)=>{
 const open=indexedDB.open('fretsync');
 open.onerror=()=>reject(open.error);
 open.onsuccess=()=>{
  const db=open.result;
  if(!db.objectStoreNames.contains('kept')){db.close();resolve([]);return}
  const r=db.transaction('kept').objectStore('kept').getAll();
  r.onsuccess=()=>{db.close();resolve(r.result.map(k=>({key:k.key,title:k.title,audio:k.audio,audioBytes:k.audioBlob.size,notes:k.notes,notesText:k.notesText,duration:k.duration})).sort((a,b)=>a.key.localeCompare(b.key)))};
  r.onerror=()=>reject(r.error);
 };
}));
const server=await preview({preview:{host:'127.0.0.1',port:0,strictPort:true}});
const address=server.httpServer.address();
assert(address&&typeof address==='object'&&address.port!==5173,'Expected a disposable preview port');
const origin='http://127.0.0.1:'+address.port;
let browser;
try{
 browser=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader']});
 const context=await browser.newContext({viewport:{width:1000,height:900}});
 const page=await context.newPage();
 page.setDefaultTimeout(20000);
 const errors=[],laptopRequests=[],choosers=[];
 page.on('pageerror',e=>errors.push(String(e)));
 const outside=[];
 context.on('request',r=>{const u=new URL(r.url());if(u.protocol.startsWith('http')&&u.origin!==origin)outside.push(r.url())});
 page.on('request',r=>{const u=new URL(r.url());if(/\/library\//.test(u.pathname))laptopRequests.push(r.method()+' '+u.pathname)});
 page.on('filechooser',c=>choosers.push(c));
 const shot=async name=>{if(shots)await page.screenshot({path:join(shots,name)})};
 const rows=page.locator('#song-empty [data-library-song]');
 const registrations=()=>page.evaluate(async()=>(await navigator.serviceWorker.getRegistrations()).length);
 const addFiles=async files=>{await page.locator('#file').setInputFiles(files)};
 const opened=async()=>{await page.locator('#play').waitFor();await page.waitForFunction(()=>document.querySelector('#song-ready')&&!document.querySelector('#song-ready').hidden)};
 const withTab=()=>page.locator('#song-result').filter({hasText:'Notes from a tab'}).waitFor();
 const goList=async()=>{await page.goto('about:blank');await page.goto(origin+'/?diagnostics#learn');await page.locator('#choose-recording').waitFor()};
 const openFromList=async title=>{await rows.filter({hasText:title}).first().click();await opened()};

 await check('on a first visit: no request to any library/ URL, no songs listed, no Find a tab, Add a song ready, the offline helper registers',async()=>{
  await goList();
  await welcome(page);
  await page.waitForTimeout(2500);
  assert.equal(await rows.count(),0,'A song is listed before any was picked');
  assert.equal(await page.locator('#song-empty [data-library]').isVisible(),false,'An empty Your songs box is showing');
  assert.equal(await page.getByText('Needs the laptop').count(),0);
  assert.equal(await page.getByRole('button',{name:/Find a tab/}).count(),0,'Find a tab is still offered');
  const add=page.locator('#add-song-open-empty');
  assert(await add.isVisible()&&await add.isEnabled(),'Add a song is not visible and enabled');
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller,null,{timeout:30000});
  assert.equal(await registrations(),1);
  assert.deepEqual(laptopRequests,[],'Asked the laptop: '+laptopRequests.join(', '));
  await shot('app-mode-empty.png');
 });

 await check('Add a song opens the device file picker; the recording and its notes file are picked together, open, and are kept',async()=>{
  await goList();
  const before=choosers.length;
  await page.locator('#add-song-open-empty').click();
  await page.waitForFunction(()=>true);
  await new Promise(r=>setTimeout(r,300));
  assert.equal(choosers.length,before+1,'Add a song did not open the file picker');
  await addFiles([WAV,NOTES]);
  await opened();await withTab();
  assert.equal(await page.locator('#filename').textContent(),'Made-up tab lane tune');
  assert((await starts(page)).length>0,'The tab has no notes');
  await page.waitForTimeout(500);
  const kept=await keptRows(page);
  assert.equal(kept.length,1,JSON.stringify(kept.map(k=>k.key)));
  assert.equal(kept[0].audio,'test-plucks.wav');
  assert.equal(kept[0].audioBytes,wavSize);
  assert.equal(kept[0].notes,'tab-lane-demo.fretsync-notes.json');
  assert.equal(kept[0].title,'Made-up tab lane tune');
  assert.equal(JSON.parse(kept[0].notesText).title,'Made-up tab lane tune');
  assert(kept[0].duration>6&&kept[0].duration<9,'duration '+kept[0].duration);
 });

 await check('after a reload the song is in Your songs and opens with its notes with no file picking',async()=>{
  const pickers=choosers.length;
  laptopRequests.length=0;
  await goList();
  await rows.first().waitFor();
  assert.equal(await rows.count(),1);
  const text=await rows.first().textContent();
  assert(/Made-up tab lane tune/.test(text)&&/tab/.test(text)&&/0:0[78]/.test(text),text);
  assert(!/on the laptop/.test(text),text);
  assert.equal(await page.locator('#song-empty .library-remove').count(),1,'There is no way to remove the kept song');
  assert.equal(await page.locator('#songs-panel .library-remove').count(),1,'The Your songs panel has no way to remove the kept song');
  assert.match(await page.locator('#song-empty .library-usage').textContent(),/Kept on this device: 1 song, /);
  await shot('app-mode-your-songs.png');
  await openFromList('Made-up tab lane tune');
  await withTab();
  assert.equal(await page.locator('#songs-panel .library-remove').count(),0,'The song that is open must not offer Remove');
  assert((await starts(page)).length>0);
  assert.equal(choosers.length,pickers,'A file picker opened');
  assert.deepEqual(laptopRequests,[]);
 });

 await check('Home lists the kept song by its title, never says "Audio not stored", and Carry on and Open reopen it with its notes, also after a reload',async()=>{
  const goHome=async()=>{await page.goto('about:blank');await page.goto(origin+'/?diagnostics#home');await page.locator('#home-songs .song-row').first().waitFor()};
  const pickers=choosers.length;
  laptopRequests.length=0;
  for(const again of [false,true]){
   await goHome();
   assert.equal(await page.locator('#home-songs .song-row').count(),1);
   assert.match(await page.locator('#home-songs .song-row .n').textContent(),/^Made-up tab lane tune$/);
   assert.equal(await page.getByText('Audio not stored').count(),0,'"Audio not stored" is showing');
   assert.equal(await page.locator('#home-resume-title').textContent(),'Made-up tab lane tune');
   if(!again)await shot('app-mode-home.png');
   await page.locator('#home-resume').click();
   await opened();await withTab();
   assert((await starts(page)).length>0,'Carry on opened it without its notes');
   await goHome();
   await page.locator('#home-songs [data-kept-song]').first().click();
   await opened();await withTab();
   assert((await starts(page)).length>0,'Open opened it without its notes');
  }
  assert.equal(choosers.length,pickers,'A file picker opened from Home');
  assert.deepEqual(laptopRequests,[]);
 });

 await check('a song only in the older record is not listed on Home, and Try a first song still works',async()=>{
  await page.goto('about:blank');await page.goto(origin+'/?diagnostics#home');
  await page.locator('#home-demo,#home-resume').first().waitFor();
  await page.locator('#home-add').waitFor();
  await page.locator('#home-songs [data-kept-song]').first().waitFor();
  // A song that exists only in the older record (opened once, no audio, no kept copy), newer than the kept one.
  await page.evaluate(()=>new Promise((res,rej)=>{const o=indexedDB.open('fretsync');o.onerror=()=>rej(o.error);o.onsuccess=()=>{const tx=o.result.transaction('songs','readwrite');tx.objectStore('songs').put({hash:'old-only',name:'Old only.wav',type:'audio/wav',size:10,duration:5,tuningName:'Standard',capo:0,customTuning:[],notes:'',createdAt:1,lastOpened:Date.now()+100000},'old-only');tx.oncomplete=()=>{o.result.close();res()};tx.onerror=()=>rej(tx.error)}}));
  await page.locator('#home-demo').click();
  await page.locator('#play').waitFor();
  await page.waitForTimeout(600);
  await page.goto('about:blank');await page.goto(origin+'/?diagnostics#home');
  await page.locator('#home-songs .song-row').first().waitFor();
  assert.equal(await page.locator('#home-songs .song-row').count(),1,'A song that is not kept is listed on Home');
  assert.equal(await page.getByText('Old only').count(),0);
  assert.equal(await page.getByText('Audio not stored').count(),0);
 });

 await check('picking the same recording again, with or without its notes, does not add a second row',async()=>{
  await goList();
  await addFiles([WAV,NOTES]);await opened();await withTab();await page.waitForTimeout(400);
  assert.equal((await keptRows(page)).length,1,'Same recording and notes twice');
  await goList();
  await addFiles([WAV]);await opened();await withTab();await page.waitForTimeout(400);
  assert.equal((await keptRows(page)).length,1,'Same recording again without notes made another row');
  assert.equal((await keptRows(page))[0].notes,'tab-lane-demo.fretsync-notes.json','The tab was lost');
 });

 await check('a recording picked without notes is kept and opens with the no-tab panel; a notes file picked later joins it',async()=>{
  await goList();
  await addFiles([BARE]);await opened();
  assert(await page.locator('#no-tab').isVisible(),'The no-tab panel is not showing');
  assert.equal(await page.getByRole('button',{name:/Find a tab/}).count(),0);
  assert(await page.locator('#no-tab-guess').isVisible());
  assert.equal(await page.locator('#filename').textContent(),'Bare_Take');
  await page.waitForTimeout(500);
  let kept=await keptRows(page);
  assert.deepEqual(kept.map(k=>[k.key,k.title,k.audioBytes]).sort((a,b)=>a[0]<b[0]?-1:1),[['tab-lane-demo.fretsync-notes.json|test-plucks.wav','Made-up tab lane tune',wavSize],['|Bare_Take.wav','Bare_Take',bareSize]]);
  await addFiles([NOTES2]);
  await withTab();
  await page.waitForTimeout(600);
  kept=await keptRows(page);
  assert.equal(kept.length,2,'Attaching notes made an extra row: '+JSON.stringify(kept.map(k=>k.key)));
  const joined=kept.find(k=>k.audio==='Bare_Take.wav');
  assert.equal(joined.notes,'Attached.fretsync-notes.json');
  assert.equal(joined.title,'Attached tune');
  assert.equal(joined.audioBytes,bareSize);
  assert.equal(await page.locator('#no-tab').isVisible(),false);
  await goList();
  await rows.first().waitFor();
  assert.equal(await rows.count(),2);
  assert.equal(await page.locator('#song-empty [data-library-song="|Bare_Take.wav"]').count(),0,'The no-tab copy is still listed');
 });

 await check('a notes file picked with no song open is refused as before, and nothing is kept',async()=>{
  await goList();
  await addFiles([NOTES]);
  await page.locator('#song-notice').filter({hasText:'prepared notes file'}).waitFor();
  assert.equal((await keptRows(page)).length,2);
 });

 await check('Save timing saves on this device, says so, and survives closing and reopening',async()=>{
  await goList();
  await openFromList('Made-up tab lane tune');await withTab();
  const original=await starts(page);
  await (await reveal(page,'#timing-toggle')).click();
  await page.locator('#timing-later').click();
  await page.locator('#timing-much-later').click();
  const state=await page.locator('#timing-state').textContent();
  assert.equal(state,'Tab moved 0.55 s later');
  const save=page.locator('#timing-save');
  await save.waitFor({state:'visible'});
  assert.equal((await save.textContent()).trim(),'Save timing on this device');
  laptopRequests.length=0;
  await save.click();
  await page.locator('#timing-message').filter({hasText:'Saved on this device'}).waitFor();
  assert.deepEqual(laptopRequests,[],'Saving timing called the laptop: '+laptopRequests.join(', '));
  const kept=(await keptRows(page)).find(k=>k.audio==='test-plucks.wav');
  const points=JSON.parse(kept.notesText).timing?.points;
  assert(Array.isArray(points)&&points.length>=1,'The kept notes have no timing: '+kept.notesText.slice(0,80));
  // Close the app's page for good and open it again (a new page in the same profile).
  await page.close();
  const again=await context.newPage();
  again.setDefaultTimeout(20000);
  again.on('request',r=>{if(/\/library\//.test(new URL(r.url()).pathname))laptopRequests.push(r.url())});
  await again.goto(origin+'/?diagnostics#learn');
  await again.locator('#song-empty [data-library-song]',{hasText:'Made-up tab lane tune'}).first().click();
  await again.locator('#play').waitFor();
  await again.locator('#song-result').filter({hasText:'Notes from a tab'}).waitFor();
  await (await reveal(again,'#timing-toggle')).click();
  assert.equal(await again.locator('#timing-state').textContent(),state,'The timing was not kept');
  const later=await starts(again);
  assert(Math.abs(later[0]-original[0]-.55)<.003,'The tab is not where it was saved: '+later[0]+' vs '+original[0]);
  assert.deepEqual(laptopRequests,[]);
  await again.close();
 });

 await check('removing a kept song from the device works and uses device wording',async()=>{
  const p=await context.newPage();
  p.setDefaultTimeout(20000);
  await p.goto(origin+'/?diagnostics#learn');
  const list=p.locator('#song-empty [data-library-song]');
  await list.first().waitFor();
  assert.equal(await list.count(),2);
  await p.locator('#song-empty .library-remove').first().click();
  assert.match(await p.locator('#song-empty .library-confirm-text').textContent(),/from this device\?/);
  await p.locator('#song-empty .library-confirm-yes').click();
  await p.waitForFunction(()=>document.querySelectorAll('#song-empty [data-library-song]').length===1);
  const note=p.locator('#song-empty .library-status:not([hidden])');await note.waitFor();
  assert.match(await note.textContent(),/was removed from this device\./);
  assert.equal((await keptRows(p)).length,1);
  await p.close();
 });

 assert.deepEqual(outside,[],'Called outside the app: '+outside.join(', '));
 assert.deepEqual(errors,[],'Page errors: '+errors.join(' | '));
 console.log('\n'+results.length+' on-this-device checks passed');
}finally{
 await browser?.close();
 await server.close();
 rmSync(picks,{recursive:true,force:true});
}
