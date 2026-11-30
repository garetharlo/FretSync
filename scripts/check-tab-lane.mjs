import {reveal,closeMore} from './more.mjs';
// Browser check for the scrolling tab lane. Run `npm run build` first; this serves dist on its own free port
// picks the demo recording plus a made-up notes file with technique marks.
// Usage: node scripts/check-tab-lane.mjs
//        node scripts/check-tab-lane.mjs --shots=<folder>
import assert from 'node:assert/strict';
import {copyFileSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {preview} from 'vite';

const arg=name=>process.argv.find(a=>a.startsWith('--'+name+'='))?.slice(name.length+3)||'';
const shots=arg('shots');
if(shots)mkdirSync(shots,{recursive:true});
const temp=mkdtempSync(join(tmpdir(),'fretsync-tab-lane-check-'));
const picked=[join(temp,'01 - Tab Lane Tune.wav'),join(temp,'Tab Lane Tune.fretsync-notes.json')];
{
 copyFileSync('public/test-plucks.wav',join(temp,'01 - Tab Lane Tune.wav'));
 copyFileSync('scripts/fixtures/tab-lane-demo.fretsync-notes.json',join(temp,'Tab Lane Tune.fretsync-notes.json'));
}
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
 const welcome=()=>page.locator('#welcome-skip').click({timeout:4000}).catch(()=>{});
 const overflow=()=>page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
 const seconds=async()=>{const t=(await page.locator('#tab-canvas').getAttribute('aria-valuenow'));return Number(t)};
 const picture=()=>page.locator('#tab-canvas').evaluate(c=>c.toDataURL());
 const lane=page.locator('#tab-canvas');
 const seekTo=t=>page.evaluate(t=>window.dispatchEvent(new CustomEvent('fretsync:seek',{detail:t})),t);
 const play=()=>page.locator('#play').click();
 const settle=ms=>page.waitForTimeout(ms);
 await page.goto(origin+'/?diagnostics#learn');
 await page.locator('#choose-recording').waitFor();
 await welcome();
 await page.locator('#file').setInputFiles(picked);
 await page.locator('#play').waitFor();
 await page.locator('#song-result').filter({hasText:'Notes from a tab'}).waitFor();
 await page.locator('#countin').evaluate(e=>{e.checked=false;e.dispatchEvent(new Event('change',{bubbles:true}))});

 await check('with prepared notes the tab lane appears above the fretboard, with a visible canvas',async()=>{
  await lane.waitFor({state:'visible'});
  const box=await lane.boundingBox(),neck=await page.locator('#fretboard').boundingBox();
  assert(box.width>300&&box.height>200,'Lane too small: '+JSON.stringify(box));
  assert(box.y+box.height<=neck.y+1,'The lane is not above the fretboard');
  assert(box.height>neck.height,'The fretboard should be smaller than the lane');
 });

 await check('the lane is drawn on a high-resolution canvas',async()=>{
  const sizes=await lane.evaluate(c=>({w:c.width,cw:c.clientWidth,d:devicePixelRatio}));
  assert.equal(sizes.w,Math.round(sizes.cw*sizes.d));
 });

 await check('paused, the lane stays still',async()=>{
  const a=await picture();await settle(400);const b=await picture();
  assert.equal(a,b,'The lane changed while paused');
  assert(a.length>5000,'The lane looks blank');
 });

 await check('while playing, the lane moves with the recording',async()=>{
  await seekTo(0.2);await settle(200);
  const before=await picture(),t0=await seconds();
  await play();
  await page.waitForFunction(()=>document.querySelector('#play').textContent==='Pause');
  await settle(900);
  const during=await picture(),t1=await seconds();
  await play();
  assert(t1>t0+.3,'The playhead did not advance: '+t0+' to '+t1);
  assert.notEqual(before,during,'The lane did not move while playing');
  await settle(300);
  const stopped=await picture(),later=await (async()=>{await settle(300);return picture()})();
  assert.equal(stopped,later,'The lane kept moving after pause');
 });

 await check('clicking in the lane seeks to that time, and a click on a note lands on the note',async()=>{
  await seekTo(1);await settle(200);
  const box=await lane.boundingBox();
  // The lane spaces each song to its own notes (pixels per second on the canvas) and the now line sits at 15.5%: 2 seconds ahead of it is the note at 3.0 s.
  const pps=Number(await lane.evaluate(el=>el.dataset.pps));
  await page.mouse.click(box.x+box.width*.155+2*pps,box.y+box.height/2);
  await settle(250);
  const t=await seconds();
  assert(Math.abs(t-3)<.2,'Expected about 3.0 s, got '+t);
 });

 await check('dragging scrubs: dragging left moves later in the song',async()=>{
  await seekTo(1);await settle(200);
  const box=await lane.boundingBox();
  const y=box.y+box.height/2,x=box.x+box.width*.6,pps=Number(await lane.evaluate(el=>el.dataset.pps));
  await page.mouse.move(x,y);await page.mouse.down();
  await page.mouse.move(x-pps/2,y,{steps:4});await page.mouse.move(x-pps,y,{steps:4});
  await settle(120);
  const during=await seconds();
  await page.mouse.up();
  assert(Math.abs(during-2)<.25,'Expected about 2.0 s after dragging one second of lane, got '+during);
 });

 await check('the lane can be focused and the arrow keys move by a note',async()=>{
  await seekTo(1.0);await settle(200);
  await lane.focus();
  assert.equal(await page.evaluate(()=>document.activeElement.id),'tab-canvas');
  await page.keyboard.press('ArrowRight');await settle(250);
  const a=await seconds();
  assert(Math.abs(a-1.19)<.05,'Expected the next note at 1.19 s, got '+a);
  await page.keyboard.press('ArrowRight');await settle(250);
  await page.keyboard.press('ArrowLeft');await settle(250);
  assert(Math.abs(await seconds()-1.19)<.05,'Left did not step back one note');
  await (await reveal(page,'#live')).click();await closeMore(page);
 });

 await check('Closer and Wider change the zoom, stop at the ends and are remembered',async()=>{
  const closer=page.locator('#tab-closer'),wider=page.locator('#tab-wider');
  await reveal(page,'#tab-closer');   // Zoom lives in the More sheet in the new look
  await seekTo(1.0);await settle(200);
  const base=await picture();
  await closer.click();await settle(250);
  assert.notEqual(await picture(),base,'Closer did not change the lane');
  assert(await closer.isDisabled(),'Closer should stop at the closest step');
  await wider.click();await wider.click();await settle(250);
  assert(await wider.isDisabled(),'Wider should stop at the widest step');
  await closer.click();await settle(400);
  await page.reload();
  await page.goto(origin+'/?diagnostics#learn');
  await welcome();
  await page.locator('#song-empty [data-library-song]').first().click();
  await page.locator('#play').waitFor();
  await lane.waitFor({state:'visible'});
  assert.equal(await page.locator('#tab-closer').isDisabled()||await page.locator('#tab-wider').isDisabled(),false,'The zoom step was not remembered as the middle step');
 });

 await check('"What the marks mean" opens and lists the marks',async()=>{
  const legend=page.locator('#tab-legend');
  await reveal(page,'#tab-legend');   // in the More sheet in the new look
  await legend.locator('summary').click();
  const text=await legend.textContent();
  for(const word of ['Hammer-on','Pull-off','Vibrato','Palm mute','Harmonic','Ghost note','Bend'])assert(text.includes(word),'Missing in legend: '+word);
  await legend.locator('summary').click();
  await closeMore(page);
 });

 await check('no sideways scrolling and the lane fits at 1440x900, 1480x924, 924x1480 and 390x844',async()=>{
  for(const [w,h] of [[1440,900],[1480,924],[924,1480],[390,844]]){
   await page.setViewportSize({width:w,height:h});await settle(300);
   assert((await overflow())<=0,`Sideways scroll at ${w}x${h}: ${await overflow()}`);
   const box=await lane.boundingBox();
   assert(box.x>=0&&box.x+box.width<=w+.5,`The lane runs off the screen at ${w}x${h}`);
   if(shots)await page.screenshot({path:join(shots,`fixture-${w}x${h}.png`)});
  }
  await page.setViewportSize({width:1440,height:900});
 });

 await check('at 1440x900 and 1480x924 the whole lane and the whole fretboard are visible above the player bar without scrolling',async()=>{
  for(const [w,h] of [[1440,900],[1480,924]]){
   await page.setViewportSize({width:w,height:h});await settle(300);
   await page.evaluate(()=>window.scrollTo(0,0));
   const lane=await page.locator('#tab-lane').boundingBox(),neck=await page.locator('#fretboard').boundingBox(),bar=await page.locator('#song-bar').boundingBox();
   assert(lane.y>=0&&lane.y+lane.height<=bar.y,`Lane not fully above the bar at ${w}x${h}`);
   assert(neck.y+neck.height<=bar.y,`Fretboard hidden behind the bar at ${w}x${h}: bottom ${neck.y+neck.height}, bar top ${bar.y}`);
  }
  await page.setViewportSize({width:1440,height:900});
 });

 await check('a song using FretSync\'s own notes does not get the lane',async()=>{
  await (await reveal(page,'#practice-open')).click();
  await page.locator('#prepared-back').click();
  await page.locator('#song-result').filter({hasText:/Found|No clear guitar|Busy/}).waitFor({timeout:60000});
  assert(await page.locator('#tab-lane').isHidden(),'The lane shows for FretSync\'s own notes');
 });
 assert.deepEqual(errors,[],'Page errors: '+errors.join(' | '));
 console.log('\n'+results.length+' tab lane checks passed');
}finally{
 await browser?.close();
 await server.close();
 rmSync(temp,{recursive:true,force:true});
}
