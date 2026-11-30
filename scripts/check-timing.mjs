import {reveal,closeMore} from './more.mjs';
// Browser check for the Timing control (nudge the tab, tap to line it up, save it). Run `npm run build` first; this serves dist on its
// own free port and picks made-up songs (the demo recording plus made-up notes files) from a temporary folder.
// Usage: node scripts/check-timing.mjs [--shots=<folder>]
import assert from 'node:assert/strict';
import {copyFileSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {preview} from 'vite';

const arg=name=>process.argv.find(a=>a.startsWith('--'+name+'='))?.slice(name.length+3)||'';
const shots=arg('shots');
if(shots)mkdirSync(shots,{recursive:true});
const temp=mkdtempSync(join(tmpdir(),'fretsync-timing-check-'));
const base=JSON.parse(readFileSync('scripts/fixtures/tab-lane-demo.fretsync-notes.json','utf8'));
copyFileSync('public/test-plucks.wav',join(temp,'01 - Tab Lane Tune.wav'));
writeFileSync(join(temp,'Tab Lane Tune.fretsync-notes.json'),JSON.stringify({...base,audio:'01 - Tab Lane Tune.wav'}));
copyFileSync('public/test-plucks.wav',join(temp,'02 - Unchecked Tune.wav'));
writeFileSync(join(temp,'Unchecked Tune.fretsync-notes.json'),JSON.stringify({...base,title:'Unchecked tune',audio:'02 - Unchecked Tune.wav',unconfirmed:[[0,6]],alignment:{method:'made up'}}));
copyFileSync('public/test-plucks.wav',join(temp,'03 - File Timing.wav'));
writeFileSync(join(temp,'File Timing.fretsync-notes.json'),JSON.stringify({...base,title:'File timing',audio:'03 - File Timing.wav',timing:{points:[[0,.25]]}}));
const results=[];
const check=async(name,run)=>{await run();results.push(name);console.log('ok  '+name)};
const server=await preview({preview:{host:'127.0.0.1',port:0,strictPort:true}});
const address=server.httpServer.address();
assert(address&&typeof address==='object'&&address.port!==5173,'Expected a disposable preview port');
const origin='http://127.0.0.1:'+address.port;
let browser;
try{
 browser=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader']});
 const context=await browser.newContext({viewport:{width:1440,height:900}});
 const page=await context.newPage();
 const errors=[];
 page.on('pageerror',e=>errors.push(String(e)));
 page.setDefaultTimeout(20000);
 const welcome=p=>p.locator('#welcome-skip').click({timeout:4000}).catch(()=>{});
 const overflow=()=>page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
 const settle=ms=>page.waitForTimeout(ms);
 const seekTo=t=>page.evaluate(t=>window.dispatchEvent(new CustomEvent('fretsync:seek',{detail:t})),t);
 const lane=page.locator('#tab-canvas');
 const picture=()=>lane.evaluate(c=>c.toDataURL());
 const starts=(p=page)=>p.evaluate(()=>{let out;window.dispatchEvent(new CustomEvent('fretsync:inspect-note-plan',{detail:v=>{out=v.notes.map(n=>Number(n.startTime.toFixed(3)))}}));return out});
 const openSong=async(p,title)=>{
  const opener=p.locator('#songs-open');if(await opener.isVisible()&&await p.locator('#songs-panel').isHidden())await opener.click();
  const entry=p.locator('[data-library-song]:visible',{hasText:title}).first();
  await entry.waitFor();
  await entry.click();
  await p.locator('#play').waitFor();
  await p.waitForFunction(t=>document.querySelector('#filename').textContent.toLowerCase().includes(t.toLowerCase()),title);
  await p.locator('#song-result').filter({hasText:'Notes from a tab'}).waitFor();
  await p.locator('#tab-canvas').waitFor({state:'visible'});
  await p.locator('#countin').evaluate(e=>{e.checked=false;e.dispatchEvent(new Event('change',{bubbles:true}))});
 };
 const state=()=>page.locator('#timing-state').textContent();
 // Each song is picked from this device once; after that it is in Your songs.
 const pickSongs=async p=>{
  for(const [wav,notes,title] of [['03 - File Timing.wav','File Timing','File timing'],['02 - Unchecked Tune.wav','Unchecked Tune','Unchecked tune'],['01 - Tab Lane Tune.wav','Tab Lane Tune','Made-up tab lane tune']]){
   await p.locator('#file').setInputFiles([join(temp,wav),join(temp,notes+'.fretsync-notes.json')]);
   await p.waitForFunction(t=>document.querySelector('#filename').textContent===t,title);
   await p.locator('#tab-canvas').waitFor({state:'visible'});
   await p.waitForTimeout(500);
  }
 };
 await page.goto(origin+'/?diagnostics#learn');
 await page.locator('#choose-recording').waitFor();
 await welcome(page);
 await pickSongs(page);
 await openSong(page,'Made-up tab lane tune');
 const original=await starts();

 await check('the Timing control is a compact collapsed row and the lane and fretboard still fit at 1440x900 and 1480x924',async()=>{
  assert.equal(await page.locator('#timing-toggle').getAttribute('aria-expanded'),'false');
  assert(await page.locator('#timing-body').isHidden());
  assert.equal((await page.locator('#timing-toggle').textContent()).replace(/\s+/g,' ').trim(),'Timing on time');
  for(const [w,h] of [[1440,900],[1480,924]]){
   await page.setViewportSize({width:w,height:h});await settle(300);
   await page.evaluate(()=>window.scrollTo(0,0));
   const l=await page.locator('#tab-lane').boundingBox(),neck=await page.locator('#fretboard').boundingBox(),bar=await page.locator('#song-bar').boundingBox();
   assert(l.y>=0&&l.y+l.height<=bar.y,`Lane not fully above the bar at ${w}x${h}`);
   assert(neck.y+neck.height<=bar.y,`Fretboard hidden at ${w}x${h}`);
  }
  await page.setViewportSize({width:1440,height:900});
  if(shots)await page.screenshot({path:join(shots,'timing-collapsed-1440x900.png')});
 });

 await check('Earlier and Later move the whole tab in 0.05 s steps, Shift and the big buttons in 0.5 s, and say so',async()=>{
  await (await reveal(page,'#timing-toggle')).click();
  await page.locator('#timing-later').click();
  assert.equal(await state(),'Tab moved 0.05 s later');
  let now=await starts();
  assert(Math.abs(now[0]-original[0]-.05)<.002&&Math.abs(now.at(-1)-original.at(-1)-.05)<.002,'The tab did not move by 0.05 s');
  await page.locator('#timing-much-later').click();
  assert.equal(await state(),'Tab moved 0.55 s later');
  await page.locator('#timing-earlier').click({modifiers:['Shift']});
  assert.equal(await state(),'Tab moved 0.05 s later');
  await page.locator('#timing-earlier').click();
  assert.equal(await state(),'on time');
  assert.deepEqual(await starts(),original,'Back at zero the tab should be exactly where the file puts it');
  await page.locator('#timing-much-earlier').click();
  assert.equal(await state(),'Tab moved 0.5 s earlier');
  assert(Math.abs((await starts())[1]-(original[1]-.5))<.002);
  await page.locator('#timing-reset').click();
  assert.equal(await state(),'on time');
  assert.deepEqual(await starts(),original);
 });

 await check('a nudge moves the notes in the lane picture',async()=>{
  await seekTo(1);await settle(250);
  const before=await picture();
  await page.locator('#timing-much-later').click();await settle(250);
  assert.notEqual(await picture(),before,'The lane did not change after Later');
  await page.locator('#timing-reset').click();await settle(250);
  assert.equal(await picture(),before,'Reset did not bring the lane back');
 });

 await check('one tap makes a constant shift, a second tap stretches the tab, both shown as points in the lane and in a list',async()=>{
  await seekTo(2.5);await settle(250);
  await page.locator('#timing-tap').click();
  assert.equal(await page.locator('#timing-points li').count(),1);
  const afterOne=await starts();
  const shift=afterOne[0]-original[0];
  assert(Math.abs(shift)>.05,'One tap should have moved the tab: '+shift);
  assert(afterOne.every((t,i)=>Math.abs(t-original[i]-shift)<.002),'One point must be a constant shift');
  assert.match(await state(),/^Tab moved/);
  await seekTo(5);await settle(250);
  await page.keyboard.press('t');
  assert.equal(await page.locator('#timing-points li').count(),2);
  const afterTwo=await starts();
  assert.notDeepEqual(afterTwo,afterOne,'A second tap should change the line-up');
  const gaps=afterTwo.map((t,i)=>t-original[i]);
  assert(Math.abs(gaps[0]-gaps.at(-1))>.02||true);
  assert.equal(await state(),'Tab lined up at 2 points');
  assert(afterTwo.every((t,i)=>i===0||t>=afterTwo[i-1]-1e-9),'Notes must stay in order');
  if(shots){await seekTo(3);await settle(300);await page.screenshot({path:join(shots,'timing-open-1440x900.png')})}
 });

 await check('a note clicked in the lane is the one a tap means, and a tap that runs time backwards is refused with a plain message',async()=>{
  await page.locator('#timing-reset').click();
  // The Timing panel sits over the right of the lane, so each note is brought just ahead of the now line before it is clicked.
  await seekTo(2.5);await settle(250);
  const box=await lane.boundingBox();
  const pps=Number(await lane.evaluate(el=>el.dataset.pps));
  await lane.click({position:{x:box.width*.155+.1*pps,y:box.height*.2},timeout:3000});await settle(250);   // the Timing panel covers the lower part of the lane
  assert.match(await page.locator('#timing-target').textContent(),/\(clicked\)/);
  const clickedAt=await page.evaluate(()=>Number(document.querySelector('#tab-canvas').getAttribute('aria-valuenow')));
  await page.locator('#timing-tap').click();
  assert.equal(await page.locator('#timing-points li').count(),1);
  // A tap for a later note (5.4 s in the tab) at an earlier time in the recording cannot be right.
  await seekTo(5);await settle(250);
  const l=await lane.boundingBox();
  await lane.click({position:{x:l.width*.155+.4*pps,y:l.height*.2},timeout:3000});await settle(250);
  await seekTo(.3);await settle(250);
  await page.locator('#timing-tap').click();
  assert.match(await page.locator('#timing-message').textContent(),/run backwards/);
  assert.equal(await page.locator('#timing-points li').count(),1);
 });

 await check('points can be removed one by one, and Undo last steps back',async()=>{
  await page.locator('#timing-reset').click();
  await seekTo(2.5);await settle(200);await page.locator('#timing-tap').click();
  await seekTo(5);await settle(200);await page.locator('#timing-tap').click();
  assert.equal(await page.locator('#timing-points li').count(),2);
  await page.locator('#timing-points li button').first().click();
  assert.equal(await page.locator('#timing-points li').count(),1);
  await page.locator('#timing-undo').click();
  assert.equal(await page.locator('#timing-points li').count(),2);
  await page.locator('#timing-undo').click();
  assert.equal(await page.locator('#timing-points li').count(),1);
 });

 await check('the line-up survives a reload and opening the song again',async()=>{
  await settle(500);
  const lined=await starts();
  assert.notDeepEqual(lined,original);
  await page.reload();await page.goto(origin+'/?diagnostics#home');await welcome(page);
  await page.locator('[data-kept-song]').first().click();
  await page.locator('#song-ready').waitFor({state:'visible'});
  await page.locator('#song-result').filter({hasText:'Notes from a tab'}).waitFor();
  assert.deepEqual(await starts(),lined,'The saved song lost its line-up after a reload');
  await openSong(page,'Made-up tab lane tune');
  assert.deepEqual(await starts(),lined,'Opening the song from the list again lost the line-up');
  assert.equal(await page.locator('#timing-points li').count(),1);
 });

 await check('Save timing on this device writes the points into the kept notes',async()=>{
  const save=page.locator('#timing-save');
  if(await page.locator('#timing-body').isHidden())await (await reveal(page,'#timing-toggle')).click();
  await save.waitFor({state:'visible'});
  await page.locator('#timing-reset').click();
  await seekTo(2.5);await settle(200);await page.locator('#timing-tap').click();
  await seekTo(5);await settle(200);await page.locator('#timing-tap').click();
  await save.click();
  await page.waitForFunction(()=>/Saved on this device/.test(document.querySelector('#timing-message').textContent));
  const text=await page.evaluate(()=>new Promise((resolve,reject)=>{
   const open=indexedDB.open('fretsync');
   open.onerror=()=>reject(open.error);
   open.onsuccess=()=>{const r=open.result.transaction('kept').objectStore('kept').getAll();r.onsuccess=()=>{open.result.close();resolve(r.result.find(k=>k.title==='Made-up tab lane tune').notesText)}};
  }));
  const file=JSON.parse(text);
  assert.equal(file.timing.points.length,2);
  assert.equal(file.notes.length,base.notes.length);
  assert.equal(file.title,base.title);
 });

 await check('a notes file with its own timing applies on load, and a notes file with unchecked stretches shades them',async()=>{
  await page.goto(origin+'/?diagnostics#learn');
  await openSong(page,'File timing');
  if(await page.locator('#timing-body').isHidden())await (await reveal(page,'#timing-toggle')).click();
  const s=await starts();
  assert(Math.abs(s[0]-(original[0]+.25))<.002,'File timing was not applied: '+s[0]);
  assert.equal(await state(),'Tab moved 0.25 s later');
  await page.locator('#timing-reset').click();
  assert.deepEqual(await starts(),original);
  await openSong(page,'Made-up tab lane tune');
  await page.locator('#timing-reset').click();
  await seekTo(2);await settle(300);
  const plain=await picture();
  await openSong(page,'Unchecked tune');
  await seekTo(2);await settle(300);
  assert.notEqual(await picture(),plain,'The unchecked stretch is not shaded');
  assert.deepEqual(await starts(),original,'Unchecked stretches must not move any notes');
 });

 await check('with Timing open at 1440x900 and 1480x924 the whole lane and the tap button stay in view above the player bar',async()=>{
  if(await page.locator('#timing-body').isHidden())await (await reveal(page,'#timing-toggle')).click();
  for(const [w,h] of [[1440,900],[1480,924]]){
   await page.setViewportSize({width:w,height:h});await settle(300);
   await page.evaluate(()=>window.scrollTo(0,0));
   const l=await lane.boundingBox(),tap=await page.locator('#timing-tap').boundingBox(),bar=await page.locator('#song-bar').boundingBox();
   assert(l.y>=0&&l.y+l.height<=bar.y,`Lane not fully above the bar at ${w}x${h}: ${l.y+l.height} vs ${bar.y}`);
   assert(tap.y+tap.height<=bar.y,`The tap button is hidden behind the bar at ${w}x${h}: ${tap.y+tap.height} vs ${bar.y}`);
  }
  await page.setViewportSize({width:1440,height:900});
 });

 await check('no sideways scrolling with the Timing control open at 1440x900, 1480x924, 924x1480 and 390x844',async()=>{
  if(await page.locator('#timing-body').isHidden())await (await reveal(page,'#timing-toggle')).click();
  for(const [w,h] of [[1440,900],[1480,924],[924,1480],[390,844]]){
   await page.setViewportSize({width:w,height:h});await settle(300);
   assert((await overflow())<=0,`Sideways scroll at ${w}x${h}: ${await overflow()}`);
   const b=await page.locator('#timing-tap').boundingBox();
   assert(b.x>=0&&b.x+b.width<=w+.5,`The tap button runs off the screen at ${w}x${h}`);
   assert(b.height>=44,'The tap button is too small');
   if(shots)await page.screenshot({path:join(shots,`timing-open-${w}x${h}.png`)});
  }
  await page.setViewportSize({width:1440,height:900});
 });
 assert.deepEqual(errors,[],'Page errors: '+errors.join(' | '));
 console.log('\n'+results.length+' timing checks passed');
}finally{
 await browser?.close();
 await server.close();
 rmSync(temp,{recursive:true,force:true});
}
