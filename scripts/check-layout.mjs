import {reveal,closeMore} from './more.mjs';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright';
import {preview} from 'vite';
import {assertLayout,inspectScreen,viewports,walkTouchScreens} from './check-touch-targets.mjs';

const screenshotDir=process.argv.includes('--screenshots')?'verification/cleanup-round':null;
const prove=process.argv.includes('--prove');
const damaged=new Map();
if(screenshotDir)await mkdir(screenshotDir,{recursive:true});

async function loadingAndCancel(page,sample){
 const recording='**/example-tune.wav';
 let release,started,finished;
 const hold=new Promise(resolve=>{release=resolve});
 const reached=new Promise(resolve=>{started=resolve});
 const handled=new Promise(resolve=>{finished=resolve});
 const route=async request=>{started();await hold;try{await request.abort()}finally{finished()}};
 await page.route(recording,route);
 let intercepted=false;
 try{
  const requested=page.waitForRequest(recording);
  await page.locator('#testtrack').click();
  await requested;
  await reached;
  intercepted=true;
  await page.locator('#cancel').waitFor();
  await sample('learn loading');
  await page.locator('#cancel').click();
  await page.locator('#choose-recording').waitFor();
  assert.match(await page.locator('#song-notice').textContent(),/cancelled/i);
  await sample('learn cancelled');
 }finally{
  release();
  if(intercepted)await handled;
  await page.unroute(recording,route);
 }
}

async function changedScreens(page,origin,sample){
 const go=async (route,anchor,query='')=>{
  await page.goto(origin+'/'+query+'#'+route);
  await page.locator(anchor).waitFor();
  await page.evaluate(()=>scrollTo(0,0));
 };
 await page.goto(origin+'/#learn');
 await page.locator('#file').waitFor({state:'attached'});
 await page.locator('#file').setInputFiles('public/test-plucks.wav');
 await page.locator('#play').waitFor();
 await page.waitForTimeout(600);
 await go('home','#home-resume');
 await sample('home returning');
 await go('backup','#backup-songs [data-song]');
 await sample('backup saved');
 const downloaded=page.waitForEvent('download');
 await page.locator('#backup-download').click();
 await page.locator('#backup-file').setInputFiles(await (await downloaded).path());
 await page.locator('#import-preview').waitFor();
 await page.locator('#import-preview').scrollIntoViewIfNeeded();
 await sample('backup restore');
 await page.locator('#backup-cancel').click();
 await page.reload();
 await page.locator('#backup-songs [data-song]').click();
 await (await reveal(page,'#choose-next-recording')).waitFor();await closeMore(page);
 await page.evaluate(()=>scrollTo(0,0));
 await sample('learn reconnect');
 await go('settings','#settings-song');
 await sample('settings song');
 await go('metronome','#metro-toggle');
 await page.locator('#metro-options summary').click();
 await page.locator('[data-chips=metro-meter] [data-value="7/8"]').click();
 await page.locator('#metro-options summary').click();
 await page.locator('#metro-toggle').click();
 await page.getByRole('button',{name:'Stop metronome'}).waitFor();
 await page.evaluate(()=>scrollTo(0,0));
 await sample('metronome running');
 await go('tuner','#tuner-toggle','?diagnostics');
 await page.locator('#tuner-mode').selectOption('chromatic');
 await page.locator('#tuner-view details').last().locator('summary').click();
 await page.locator('#tuner-generated').click();
 await page.waitForFunction(()=>document.querySelector('#tuner-note')?.textContent==='F2');
 await page.locator('#tuner-view details').last().locator('summary').click();
 await page.evaluate(()=>scrollTo(0,0));
 await sample('tuner generated');
}

async function dragBars(page,viewport,from,to){
 if(viewport.width>=1000){
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...to,{steps:5});
  await page.mouse.up();
  return;
 }
 const session=await page.context().newCDPSession(page);
 const touch=(type,point)=>session.send('Input.dispatchTouchEvent',{type,touchPoints:point?[{x:point[0],y:point[1]}]:[]});
 try{
  await touch('touchStart',from);
  await touch('touchMove',[(from[0]+to[0])/2,from[1]]);
  await touch('touchMove',to);
  await touch('touchEnd');
 }finally{await session.detach()}
}

async function checkBars(page,viewport,sample){
 const tap=locator=>viewport.width<1000?locator.tap():locator.click();
 const firstNote=page.locator('[data-step-note]').first();
 const original=await firstNote.textContent();
 await (await reveal(page,'#next')).click();
 await page.waitForFunction(note=>document.querySelector('[data-step-note]')?.textContent!==note,original);
 await (await reveal(page,'#prev')).click();
 await page.waitForFunction(note=>document.querySelector('[data-step-note]')?.textContent===note,original);
 await page.locator('#live').click();
 const bars=page.locator('#song-bars'),summary=bars.locator('summary');
 assert.equal(await bars.getAttribute('open'),null,'Bars should start folded');
 // Bars setup, speed, nudges and zoom live in the Practice settings sheet; the loop buttons stay under the waveform.
 // The first synthetic tap after the scripted touch-drag on the waveform is sometimes not delivered as a click
 // (no click event reaches the page), so allow one more tap before failing.
 const openSheet=async()=>{
  for(let attempt=1;;attempt++){
   await tap(await reveal(page,'#practice-open'));
   try{await page.locator('#practice-settings').waitFor({state:'visible',timeout:attempt<3?1500:10000});return}
   catch(error){if(attempt>=3)throw error}
  }
 };
 const closeSheet=async()=>{await tap(page.locator('#practice-close'));await page.locator('#practice-settings').waitFor({state:'hidden'})};

 const clockText=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
 const readLoop=async (a,b)=>{
  const [m,s]=(await page.locator('#duration').textContent()).split(':').map(Number);
  const whole=a<=0.005&&b>=m*60+s-0.05;
  assert.equal(await page.locator('#loopreadout').textContent(),whole?'':'Loop '+clockText(Math.floor(a))+' to '+clockText(Math.ceil(b)));
 };
 const tempo=page.locator('#bars-tempo');
 await openSheet();                    // Practice settings
 await tap(summary);                    // first tap on a song with no grid
 await tap(tempo);                      // focus the tempo field
 await tempo.fill('160');
 await tap(page.locator('#bars-anchor'));
 await closeSheet();
 await tap(page.locator('#bars-loop-4'));
 await readLoop(0,6);
 console.log('Loop four bars: 5 taps plus typing from a loaded song without a grid.');
 await page.locator('#bars-loop-2').click();
 await readLoop(0,3);
 await page.evaluate(()=>scrollTo(0,0));
 await sample('learn bars');

 const speed=page.locator('#speed'),wave=page.locator('#wave');
 assert(await wave.isVisible(),'Live view should restore the waveform');
 const setSpeed=async percent=>{
  const sheetWasClosed=await page.locator('#practice-settings').isHidden();
  if(sheetWasClosed)await openSheet();
  await speed.fill(String(percent));
  if(sheetWasClosed)await closeSheet();
  assert.equal(await page.locator('#speedvalue').textContent(),percent+'%');
 };
 // At 1100px and wider the open sheet narrows the page, so let the canvas repaint at its new width before reading a pixel.
 const paintedBar=()=>wave.evaluate(async canvas=>{
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const duration=Number(canvas.getAttribute('aria-valuemax'));
  const p=Math.floor(1.5/duration*canvas.clientWidth);
  return [...canvas.getContext('2d').getImageData(p,20,1,1).data];
 });
 for(const percent of [100,75,50]){
  await setSpeed(percent);
  await readLoop(0,3);
  assert.deepEqual(await paintedBar(),[197,212,240,255],'Bar 2 moved or disappeared at '+percent+'%'); // bar-line colour of the Gemini look
 }
 await page.locator('#play').click();
 await page.getByRole('button',{name:'Pause',exact:true}).waitFor();
 if(screenshotDir){
  await page.waitForFunction(()=>Number(document.querySelector('#wave').getAttribute('aria-valuenow'))>.2);
 }
 await page.evaluate(()=>scrollTo(0,0));
 await sample('learn bars 50');
 await page.locator('#play').click();

 await page.locator('#bars-next').click();
 await readLoop(3,6);
 await page.locator('#bars-previous').click();
 await readLoop(0,3);
 await openSheet();
 await tap(summary);
 assert.equal(await bars.getAttribute('open'),null,'Bars should be folded before counting taps');
 await closeSheet();
 await tap(page.locator('#bars-loop-4'));
 await readLoop(0,6);
 console.log('Loop four bars: 1 tap with a saved grid, Practice settings closed and Bars folded.');
 await page.locator('#bars-loop-2').click();
 await openSheet();
 await tap(summary);
 await closeSheet();

 // Use the production canvas with ordinary pointer gestures.
 // Centre the waveform so the fixed player bar is not over the point that is tapped.
 await wave.evaluate(canvas=>canvas.scrollIntoView({block:'center',behavior:'instant'}));
 const rect=await wave.boundingBox();
 const duration=Number(await wave.getAttribute('aria-valuemax'));
 const point=time=>[rect.x+rect.width*time/duration,rect.y+50];
 if(viewport.width<1000)await page.touchscreen.tap(...point(1.8));
 else await page.mouse.click(...point(1.8));
 await readLoop(1.5,3);
 // Extend the selection by dragging backwards across the preceding bar.
 await dragBars(page,viewport,point(1.8),point(.7));
 await readLoop(0,3);
 await openSheet();
 await page.locator('#bars-later').click();
 await readLoop(.01,3.01);
 await page.locator('#bars-faster').click();
 assert.equal(await tempo.inputValue(),'160.1');
 await page.locator('.song-loop-options summary').click();
 await page.locator('#aplus').click();
 await readLoop(.06,3.01);
 // Wait for the app's debounced write by observing the actual stored values.
 const savedGrid=()=>page.evaluate(()=>new Promise(resolve=>{
  const request=indexedDB.open('fretsync');
  request.onerror=()=>resolve(false);
  request.onsuccess=()=>{
   const db=request.result;
   if(!db.objectStoreNames.contains('tracks')){db.close();resolve(false);return}
   const tx=db.transaction('tracks','readonly');
   const get=tx.objectStore('tracks').getAll();
   get.onsuccess=()=>resolve(get.result.some(saved=>saved.bars?.bpm===160.1&&saved.bars?.anchor===.01&&Math.abs(saved.loop?.start-.06)<1e-8));
   tx.oncomplete=()=>db.close();
  };
 }));
 const deadline=Date.now()+5000;
 let written=false;
 while(!(written=await savedGrid())&&Date.now()<deadline)await delay(50);
 assert(written,'The final grid and manual loop were not saved');
 await page.reload();
 await page.locator('#file').waitFor({state:'attached'});
 await page.locator('#file').setInputFiles('public/test-plucks.wav');
 await page.getByText('8 NOTES MAPPED',{exact:true}).waitFor({state:'visible',timeout:60000});
 assert.equal(await bars.getAttribute('open'),null,'Restored Bars should stay folded');
 await openSheet();
 await summary.click();
 assert.equal(await tempo.inputValue(),'160.1');
 assert.equal(await page.locator('#bars-meter').inputValue(),'4');
 assert.equal(await page.locator('#bars-position').textContent(),'Bar 1 · 0.01 s');
 await readLoop(.06,3.01);
 // Record the actual click interval on this device; two taps at 50% should
 // enter twice the heard tempo. Leave enough time for actual input delivery.
 await setSpeed(50);
 await page.locator('#play').click();
 await page.getByRole('button',{name:'Pause',exact:true}).waitFor();
 await page.locator('#bars-tap').evaluate(button=>{
  window.qaTaps=[];
  button.addEventListener('click',()=>window.qaTaps.push(performance.now()),{capture:true});
 });
 const tapAlong=page.locator('#bars-tap');
 await tapAlong.evaluate(element=>element.scrollIntoView({block:'center',behavior:'instant'}));
 await tapAlong.click();
 await delay(750);
 await tapAlong.click();
 const [first,second]=await page.evaluate(()=>window.qaTaps);
 const measured=Number(await tempo.inputValue()),expected=120000/(second-first);
 assert(Math.abs(measured-expected)<1,'Tap along must convert the heard tempo to source BPM. Expected '+expected.toFixed(1)+' BPM, saw '+measured);
 await page.locator('#play').click();
 await closeSheet();
 await page.locator('#file').setInputFiles({name:'unreadable.wav',mimeType:'audio/wav',buffer:Buffer.from('unreadable recording')});
 await page.locator('#song-notice').filter({hasText:'Your previous song is still loaded.'}).waitFor();
 await page.evaluate(()=>scrollTo(0,0));
 await sample('learn import error');
}

const server=await preview({preview:{host:'127.0.0.1',port:0,strictPort:true}});
let browser;
try{
 const address=server.httpServer.address();
 assert(address&&typeof address==='object'&&address.port!==5173,'Expected a disposable preview port');
 const origin='http://127.0.0.1:'+address.port;
 browser=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader']});
 const groups=[];
 for(const viewport of viewports){
  const context=await browser.newContext({viewport,hasTouch:viewport.width<1000,serviceWorkers:'block'});
  try{
   const page=await context.newPage();
   page.setDefaultTimeout(10000);
   const report=await walkTouchScreens(page,origin,{
    beforeDemo:()=>page.evaluate(()=>{
     const loading=document.querySelector('#analysis');
     const rows=[];
     const observer=new MutationObserver(()=>{
      if(loading.hidden)return;
      const label=loading.querySelector('#analysislabel').textContent;
      const percent=loading.querySelector('progress').getAttribute('value');
      const hasPrimary=!!loading.querySelector('.primary');
      if(!rows.some(row=>row.label===label&&row.percent===percent&&row.hasPrimary===hasPrimary))rows.push({label,percent,hasPrimary});
     });
     observer.observe(loading,{attributes:true,childList:true,characterData:true,subtree:true});
     window.qaSongLoading=rows;
    }),
    afterDemo:async()=>{
     const rows=await page.evaluate(()=>window.qaSongLoading);
     assert(rows.some(row=>row.label.startsWith('Reading')&&row.percent===null),'Reading the file needs indeterminate progress');
     assert(rows.some(row=>row.label.startsWith('Loading the pitch model')&&row.percent===null),'Loading the pitch model needs indeterminate progress');
     assert(rows.some(row=>row.label.startsWith('Finding the notes')&&Number(row.percent)>0),'No measured note-search progress');
     assert(rows.every(row=>!row.hasPrimary),'Loading contains a primary action');
     assert(rows.every(row=>row.percent!=='0'),'Loading shows a frozen 0%');
    },
    afterStep:sample=>checkBars(page,viewport,sample),
    cancelDemo:sample=>loadingAndCancel(page,sample),
    afterWalk:sample=>changedScreens(page,origin,sample),
    onSample:async screen=>{
     if(screenshotDir){
      const name=screen.toLowerCase().replace(/[^a-z0-9]+/g,'-');
      await page.screenshot({path:join(screenshotDir,viewport.width+'x'+viewport.height+'-'+name+'.png')});
     }
     if(!prove||(screen!=='home'&&viewport.width!==844))return;
     const scenario={
      home:['navigation','#menu-open{display:none!important}'],
      backup:['width','#backup-download{position:absolute;left:2000px}'],
      'learn step':['fret numbers','#fret-numbers{transform:translateY(100px)}']
     }[screen];
     if(!scenario)return;
     const style=await page.addStyleTag({content:scenario[1]});
     try{damaged.set(scenario[0]+' '+viewport.width,await page.evaluate(inspectScreen,screen))}
     finally{await style.evaluate(element=>element.remove())}
    }
   });
   groups.push(report);
   console.log(viewport.width+'×'+viewport.height+' · '+report.length+' screen states');
  }finally{await context.close()}
 }
 assertLayout(...groups);
 if(prove){
  const missing=groups.map(group=>group.filter(sample=>sample.screen!=='privacy'));
  const tests=[
   ['navigation',/Primary navigation is missing/],
   ['width',/backup-download.*outside the page width/],
   ['missing state',/Missing screen state: privacy/],
   ['fret numbers',/Fret numbers are clipped/]
  ];
  const undetected=[];
  for(const [name,expected] of tests){
   const broken=name==='missing state'?missing:groups.map(group=>group.map(row=>{
    const sample=damaged.get(name+' '+row.width);
    return sample?.screen===row.screen?sample:row;
   }));
   try{assertLayout(...broken);undetected.push(name)}
   catch(error){
    const line=error.message.split('\n').find(line=>expected.test(line));
    if(line)console.log('Intentional '+name+' failure · '+line);
    else undetected.push(name+' ('+error.message+')');
   }
  }
  assert.deepEqual(undetected,[],'The audit accepted intentional defects');
 }
 console.log(groups.flat().length+' screen states passed. Loading, stepping, bar loops and saved grids checked at all three sizes.');
}finally{
 await browser?.close();
 await server.close();
}
