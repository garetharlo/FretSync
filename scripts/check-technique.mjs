import assert from 'node:assert/strict';
import {group,item,layout,number,play,practiceBrowser,section} from './practice-browser.mjs';

await practiceBrowser(async(page,viewport,capture)=>{
 await section(page,'technique');
 await layout(page,viewport);
 if(viewport.width===390){
  assert(await page.evaluate(()=>document.querySelector('#lead-play').getBoundingClientRect().bottom<=
   (document.querySelector('#primary-nav')?.getBoundingClientRect().top??innerHeight)),'The bottom navigation covers Play');
  await capture('technique-warm-up');
 }
 await number(page,'tempo',100);
 await play(page,{countIn:true});
 if(viewport.width===1480)await capture('technique-warm-up-playing');
 await page.locator('#lead-play').click();
 await page.locator('#lead-count').uncheck();
 const aim=async(title,id)=>{
  await group(page,title);
  if(id)await item(page,id);
  await layout(page,viewport);
 };
 const tryPlaying=async()=>{
  await play(page);
  await page.locator('#lead-play').click();
 };
 await aim('Picking');
 await tryPlaying();
 await aim('Chord changes');
 await page.locator('#lead-play').click();
 await page.getByRole('spinbutton',{name:'How many clean changes did you make?'}).fill('27');
 await page.getByRole('button',{name:'Save result'}).click();
 await page.getByText('Best 27').waitFor();
 await page.locator('#lead-done').click();
 assert.equal(await page.locator('#lead-done').getAttribute('aria-pressed'),'true');
 if(viewport.width===1480)await capture('technique-chord-result');
 await item(page,'on-beat');
 await layout(page,viewport);
 await tryPlaying();
 await aim('Strumming','pop');
 await number(page,'tempo',70);
 await page.locator('#lead-half').check();
 assert.equal(await page.locator('[data-lead-step]').count(),8);
 if(viewport.width===1480)await capture('technique-strumming');
 await tryPlaying();
 await aim('Fingerstyle','travis');
 await page.locator('#lead-chord').selectOption('C');
 assert.equal(await page.locator('[data-lead-step]').count(),16);
 assert.match(await page.locator('[data-lead-step="0"]').textContent(),/p\+m/);
 await layout(page,viewport);
 if(viewport.width===1480)await capture('technique-fingerstyle');
 await tryPlaying();
 await aim('Muting');
 await tryPlaying();
 await aim('Lead moves','full');
 await page.locator('#lead-target').click();
 assert.equal(await page.locator('#lead-status').textContent(),'Target, then bend');
 if(viewport.width===1480)await capture('technique-bend');
 await tryPlaying();
 await aim('Timing','hold');
 await page.locator('#lead-silent').selectOption('4');
 await tryPlaying();
 await page.waitForFunction(()=>navigator.serviceWorker.controller!==null);
 await page.context().setOffline(true);
 await page.reload();
 await section(page,'technique');
 await group(page,'Chord changes');
 await page.getByText('Best 27').waitFor();
 assert.equal(await page.locator('#lead-done').getAttribute('aria-pressed'),'true');
 console.log('  Eight groups, saved score, daily tick and production reload offline');
});
