import {reveal,closeMore,guessNotes} from './more.mjs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {createServer,preview} from 'vite';
import {cleanNotes,leadNotes,introLength,makeBandMix} from './fixtures/band-mix.mjs';
import {waveFile} from './fixtures/wave-file.mjs';

const baseline=process.argv.includes('--baseline');
const expectFix=process.argv.includes('--expect');
const capture=process.argv.includes('--screenshots');
const playback=process.argv.includes('--playback');
const controls=process.argv.includes('--controls');
const root='verification/real-songs';
const audit=await createServer({server:{middlewareMode:true,watch:null,ws:false}});
const app=await preview({preview:{host:'127.0.0.1',port:0,strictPort:true}});
const port=app.httpServer.address().port;
assert.notEqual(port,5173);
let browser;
async function saved(page,key){
 return page.evaluate(key=>new Promise((resolve,reject)=>{
  const request=indexedDB.open('fretsync');
  request.onerror=()=>reject(request.error);
  request.onsuccess=()=>{
   const db=request.result,get=db.transaction('tracks').objectStore('tracks').get(key);
   get.onsuccess=()=>{db.close();resolve(get.result??null)};
   get.onerror=()=>{db.close();reject(get.error)};
  };
 }),key);
}
async function load(context,bytes,name){
 const page=await context.newPage();
 await page.goto('http://127.0.0.1:'+port+'/#learn');
 await page.getByRole('button',{name:'Get started'}).click();
 await page.locator('#file').setInputFiles({name,mimeType:'audio/wav',buffer:bytes});
 await page.locator('#play').waitFor({timeout:60000});
 await guessNotes(page);
 const key=createHash('sha256').update(bytes).digest('hex');
 let data;
 for(let i=0;i<40&&!data;i++){
  data=await saved(page,key);
  if(!data)await page.waitForTimeout(50);
 }
 assert(data,'The app did not save its analysis');
 return {page,data};
}
function measurements(notes,mapped,truth,intro){
 const events=mapped.flatMap(n=>[[n.startTime,1],[n.startTime+n.duration,-1]]);
 events.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
 let lit=0,peak=0;
 for(const [,change] of events){lit+=change;peak=Math.max(peak,lit)}
 return {
  detected:notes.length,shown:mapped.length,peak,
  intro:mapped.filter(n=>n.startTime<intro&&n.startTime+n.duration>0).length,
  matched:truth.filter(lead=>mapped.some(n=>n.midiPitch===lead.midiPitch&&Math.abs(n.startTime-lead.startTime)<=.125)).length
 };
}
async function endBehaviour(page,loop){
 await page.locator('#countin').uncheck();
 // The speed slider lives in the Practice settings sheet; the bar only has Slower, Faster and the percentage.
 await (await reveal(page,'#practice-open')).click();
 await page.locator('#speed').fill('120');
 await page.locator('#practice-close').click();
 if(!loop)await page.locator('#loop').click();
 await page.locator('#play').click();
 await page.getByRole('button',{name:'Pause',exact:true}).waitFor();
 await page.waitForFunction(()=>Number(document.querySelector('#wave').getAttribute('aria-valuenow'))>27,{},{timeout:40000});
 if(loop){
  await page.waitForFunction(()=>Number(document.querySelector('#wave').getAttribute('aria-valuenow'))<1,{},{timeout:10000});
  assert.equal(await page.locator('#play').textContent(),'Pause');
  return 'loop on: playhead returned to A and playback continued';
 }
 await page.getByRole('button',{name:'Play',exact:true}).waitFor({timeout:10000});
 const time=Number(await page.locator('#wave').getAttribute('aria-valuenow'));
 assert(time>=29.9);
 return 'loop off: stopped at B ('+time.toFixed(2)+' s)';
}
try{
 const {cleanupNotes}=await audit.ssrLoadModule('/src/audio/noteCleanup.ts');
 const {mapFretboard}=await audit.ssrLoadModule('/src/guitar/fretboardMapper.ts');
 const plan=baseline
  ?data=>mapFretboard(cleanupNotes(data.notes))
  :(await audit.ssrLoadModule('/src/learn/notePlan.ts')).defaultNotePlan;
 browser=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader']});
 const bytes=makeBandMix();
 const results={};
 const fixtures=[
  ['band',bytes,'Generated band mix.wav',leadNotes,introLength],
  ['clean',await readFile('public/test-plucks.wav'),'test-plucks.wav',cleanNotes,0]
 ];
 const contexts=await Promise.all(fixtures.map(()=>browser.newContext({viewport:{width:844,height:390},serviceWorkers:'block'})));
 try{
  const loaded=await Promise.all(fixtures.map(([,audio,name],i)=>load(contexts[i],audio,name)));
  for(const [i,[label,,name,truth,intro]] of fixtures.entries()){
   const {page,data}=loaded[i],mapped=plan(data);
   assert.equal(await page.locator('#notecount').textContent(),mapped.length+' NOTES MAPPED');
   results[label]={...measurements(data.notes,mapped,truth,intro)};
   if(label==='clean')results.clean.positions=mapped.map(n=>[n.midiPitch,n.position.string,n.position.fret]);
   if(expectFix&&label==='band'){
    const quiet=page.getByText('No clear guitar here',{exact:true});
    const visible=await quiet.isVisible();
    results.band.quiet=visible;
   }
   console.log(name,JSON.stringify(results[label]));
   await mkdir('work',{recursive:true});
   await writeFile('work/'+(baseline?'baseline':'current')+'-'+label+'.json',JSON.stringify({data,mapped,results:results[label]}));
  }
  if(expectFix){
   const failures=[];
   if(results.band.intro!==0)failures.push('A2: '+results.band.intro+' notes in the guitar-free intro');
   if(results.band.peak!==1)failures.push('A3: '+results.band.peak+' simultaneous notes in the default band view');
   if(results.band.matched<18)failures.push('A2: fewer than 18 of 24 known lead notes survived');
   if(!results.band.quiet)failures.push('A6: missing quiet state over the introduction');
   assert.equal(results.clean.matched,8,'A2: retain the complete clean example');
   assert.deepEqual(results.clean.positions,[[60,3,5],[62,3,7],[64,4,5],[65,4,6],[67,4,8],[69,5,5],[71,5,7],[72,5,8]]);
   assert.deepEqual(failures,[]);
  }
  if(controls){
   const silent=await browser.newContext({serviceWorkers:'block'});
   try{
    const {page}=await load(silent,waveFile(2,22050,()=>0),'Generated silence.wav');
    const checks=[
     ['B2 busy',()=>loaded[0].page.locator('#song-result').textContent({timeout:1000}),/^Busy recording: showing the strongest notes only, use Detail to see more$/],
     ['B2 clear',()=>loaded[1].page.locator('#song-result').textContent({timeout:1000}),/^Found a clear lead line$/],
     ['B2 quiet',()=>page.locator('#song-result').textContent({timeout:1000}),/^No clear guitar found$/],
    ];
    const failures=[];
    for(const [name,result,pattern] of checks){
     const line=await result().catch(()=>null);
     if(!line||!pattern.test(line))failures.push(name+' missing or wrong result line: '+line);
    }
    const band=loaded[0].page,detail=band.getByRole('slider',{name:'Detail',exact:true});
    // Detail is in Practice settings; the sheet has to be open for it to be visible.
    await (await reveal(band,'#practice-open')).click();
    if(await detail.count()===0)failures.push('B1 no visible Detail control');
    else{
     const before=await band.locator('#notecount').textContent();
     await detail.focus();
     await band.keyboard.press('End');
     assert.equal(await band.locator('#note-mode').inputValue(),'everything');
     await band.waitForFunction(prior=>document.querySelector('#notecount').textContent!==prior,before);
     assert(await band.locator('#analysis').isHidden(),'Detail restarted the analysis');
     await band.keyboard.press('Home');
     assert.equal(await band.locator('#note-mode').inputValue(),'lead');
     await detail.fill('50');
     await band.waitForFunction(total=>document.querySelector('#notecount').textContent===total+' NOTES MAPPED',results.band.shown);
    }
    await band.locator('#practice-close').click();
    // The main controls are the title block with its note choice and the player bar (the sheet is closed).
    const main=(await band.locator('#drop').innerText())+' '+(await band.locator('#song-bar').innerText());
    if(/confidence|threshold|polyphony/i.test(main)||!main.includes('Lead line'))failures.push('B3 main controls do not use the requested names');
    assert.deepEqual(failures,[]);
    console.log('B1–B3: keyboard Detail, plain modes and all three result lines passed');
   }finally{await silent.close()}
  }
  if(capture){
   await mkdir(root,{recursive:true});
   const page=loaded[0].page;
   for(const [width,height] of [[390,844],[844,390]]){
    await page.setViewportSize({width,height});
    await page.locator('#song-fretboard').evaluate(element=>element.scrollIntoView({block:'end'}));
    await page.getByText('No clear guitar here',{exact:true}).waitFor();
    await page.screenshot({path:root+'/'+width+'x'+height+'-quiet-intro.png'});
   }
  }
  if(playback){
   const context=await browser.newContext({serviceWorkers:'block'});
   try{
    const {page}=await load(context,bytes,'Generated band mix.wav');
    console.log(...await Promise.all([endBehaviour(loaded[0].page,false),endBehaviour(page,true)]));
   }finally{await context.close()}
  }
 }finally{await Promise.all(contexts.map(context=>context.close()))}
}finally{
 await browser?.close();
 await app.close();
 await audit.close();
}
