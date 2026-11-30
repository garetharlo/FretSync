import {guessNotes,reveal} from './more.mjs';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer,preview} from 'vite';

export async function checkSongs(check,{forceWasm=false}={}){
 const audit=await createServer({server:{middlewareMode:true,watch:null,ws:false}});
 let app,browser;
 try{
  app=await preview({preview:{host:'127.0.0.1',port:0,strictPort:true}});
  browser=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader']});
  const url='http://127.0.0.1:'+app.httpServer.address().port;
  const {planNotes,filtersForDetail,looksBusy}=await audit.ssrLoadModule('/src/learn/notePlan.ts');
  await check({browser,url,async load(context,upload){
   const page=await context.newPage();
   await page.goto(url+'/?diagnostics'+(forceWasm?'&force-wasm':'')+'#learn');
   await page.getByRole('button',{name:'Get started'}).click();
   await upload(page);
   const play=page.locator('#play'),notice=page.locator('#song-notice');
   try{await page.locator('#play:visible,#song-notice:visible').first().waitFor({timeout:240000})}catch(error){
    throw new Error('The production app did not finish importing: '+await page.locator('#analysislabel').textContent(),{cause:error});
   }
   assert(await play.isVisible(),'The production app could not import the recording: '+await notice.textContent());
   await guessNotes(page);
   const handle=await page.waitForFunction(()=>new Promise(resolve=>{
    const request=indexedDB.open('fretsync');
    request.onerror=()=>resolve(null);
    request.onsuccess=()=>{
     const db=request.result;
     const get=db.transaction('tracks').objectStore('tracks').getAll();
     get.onsuccess=()=>{db.close();resolve(get.result[0]??null)};
     get.onerror=()=>{db.close();resolve(null)};
    };
   }),undefined,{polling:100,timeout:10000});
   const data=await handle.jsonValue();
   await handle.dispose();
   const duration=Number(await page.locator('#wave').getAttribute('aria-valuemax'));
   assert(duration>0,'Missing recording duration');
   const inspect=()=>page.evaluate(()=>{
    let snapshot;
    window.dispatchEvent(new CustomEvent('fretsync:inspect-note-plan',{detail:value=>{snapshot=value}}));
    return snapshot;
   });
   return {page,data,duration,inspect,async mapped(detail){
    if(detail!==50){
     // Detail lives in the Practice settings sheet.
     await (await reveal(page,'#practice-open')).click();
     await page.locator('#song-detail').fill(String(detail));
     await page.locator('#practice-close').click();
    }
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const live=await inspect();
    const mix=data.mix??looksBusy(data.notes,duration),filters=filtersForDetail(mix,detail);
    const mapped=live?.notes??planNotes(data,mix,filters.mode,filters).notes;
    assert.equal(await page.locator('#notecount').textContent(),mapped.length+' NOTES MAPPED');
    return mapped;
   }};
  }});
 }finally{
  await browser?.close();
  await app?.close();
  await audit.close();
 }
}

export function noteStats(mapped,detected,duration){
 const notes=[...mapped].sort((a,b)=>a.startTime-b.startTime||a.midiPitch-b.midiPitch);
 const events=notes.flatMap(note=>[[note.startTime,1],[note.startTime+note.duration,-1]])
  .sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
 let active=0,peak=0;
 for(const [,change] of events){active+=change;peak=Math.max(peak,active)}
 return {
  shown:notes.length,detected,'under 0.2 s':notes.filter(note=>note.duration<.2).length,'peak simultaneous':peak,
  'below E3':notes.filter(note=>note.midiPitch<52).length,
  'octave jumps':notes.filter((note,i)=>i>0&&Math.abs(note.midiPitch-notes[i-1].midiPitch)>=12).length,
  'notes/min':Number((notes.length*60/duration).toFixed(1))
 };
}
