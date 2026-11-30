import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {preview} from 'vite';
import {reveal,closeMore,guessNotes} from './more.mjs';

const server=await preview({preview:{host:'127.0.0.1',port:0,strictPort:true}});
const origin='http://127.0.0.1:'+server.httpServer.address().port;
const phone={width:390,height:844},stand={width:844,height:390},desktop={width:1440,height:900};
const absent=[];
let browser;
try{
 browser=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader']});
 const page=await browser.newPage({viewport:desktop,serviceWorkers:'block'});
 page.setDefaultTimeout(2500);
 const go=async (route,anchor)=>{
  await page.goto(origin+'/#'+route);
  await page.locator(anchor).first().waitFor();
 };
 const check=async (id,assertion)=>{
  try{await assertion();console.log(id+' passed')}
  catch(error){absent.push(id);console.error(id,error.message.split('\n').slice(0,5).join('\n'))}
 };
 const key=async (locator,press='Enter')=>{
  await locator.focus();
  await page.keyboard.press(press);
 };
 const firstView=selector=>page.locator(selector).evaluate(element=>{
  const r=element.getBoundingClientRect(),nav=document.querySelector('#primary-nav'),bar=document.querySelector('#song-bar');
  // Page content has to end above the fixed player bar; the bar's own controls only have to fit the window.
  const barTop=bar&&bar.getBoundingClientRect().height&&getComputedStyle(bar).position==='fixed'&&!element.closest('#song-bar')?bar.getBoundingClientRect().top:innerHeight;
  const bottom=nav&&getComputedStyle(nav).position==='fixed'?nav.getBoundingClientRect().top:barTop;
  return r.width>0&&r.height>0&&r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=bottom+1;
 });
 const toggle=selector=>key(page.locator(selector));
 const fit=async (...selectors)=>{
  for(const selector of selectors)assert(await firstView(selector),selector+' is outside the first viewport');
 };

 await go('home','#welcome-skip');
 await check('D6 welcome defaults, handedness and name',async()=>{
  const welcome=page.getByRole('form',{name:/Welcome to FretSync/});
  assert(await welcome.isVisible(),'The welcome dialog has no accessible name');
  assert(await page.locator('#welcome-hand').isVisible(),'Handedness is hidden before opening Setup');
  assert.match(await page.locator('#welcome-defaults').textContent(),/Electric.*right-handed.*standard tuning/i);
 });
 await toggle('#welcome-skip');
 await check('D11 one home Metronome link and mobile saved-song priority',async()=>{
  assert.equal(await page.locator('#home-view [href="#metronome"]').count(),1,'Home has duplicate Metronome links');
  await page.setViewportSize(phone);
  assert(!await page.locator('#home-view .setup-card').isVisible(),'The setup illustration still pushes down the portrait home');
  await page.setViewportSize(desktop);
 });
 await page.setViewportSize(desktop);
 await go('learn','#testtrack');
 await check('D7 supported formats and filename during analysis',async()=>{
  const desktopHint=await page.locator('#song-empty').textContent();
  let waiting,release;
  const started=new Promise(resolve=>{waiting=resolve}),hold=new Promise(resolve=>{release=resolve});
  const route=async request=>{waiting();await hold;await request.continue()};
  await page.route('**/example-tune.wav',route);
  try{
   await toggle('#testtrack');
   await started;
   assert(await page.getByText('Example tune.wav',{exact:true}).isVisible(),'The waveform loading state has no filename');
  }finally{release()}
  assert.match(desktopHint,/drop.*MP3.*WAV.*FLAC.*OGG/i);
 });
 // The steps below count the eight plucked notes, so pick that recording.
 await page.locator('#file').setInputFiles('public/test-plucks.wav');
 await guessNotes(page);
 await page.getByText('8 NOTES MAPPED',{exact:true}).waitFor({timeout:60000});
 await check('D3 step boundaries and note-specific commands',async()=>{
  await page.setViewportSize(stand);
  await (await reveal(page,'#step')).click();
  const previous=page.locator('#prev'),next=page.locator('#next');
  try{
   assert(await previous.isDisabled(),'Previous is enabled at the first step');
   assert.equal(await page.locator('#step-counter').textContent(),'Note 1 of 8');
   await (await reveal(page,'#next')).click();
   await closeMore(page);
   assert.equal(await page.locator('#step-counter').textContent(),'Note 2 of 8');
   await page.getByRole('button',{name:/Try another string for [A-G]/}).first().waitFor();
   await page.locator('#song-fretboard').focus();
   for(let i=0;i<6;i++)await page.keyboard.press('ArrowRight');
   assert(await next.isDisabled(),'Next is enabled at the last step');
   assert.equal(await page.locator('#step-counter').textContent(),'Note 8 of 8');
   await fit('#fretboard');   // the new look keeps Previous and Next in the More sheet; they were used through it above
  }finally{await (await reveal(page,'#live')).click();await closeMore(page);await toggle('#restart')}
 });
 await check('D2 sideways bars, explicit modes and zoom follow',async()=>{
  await page.setViewportSize(stand);
  await (await reveal(page,'#practice-open')).click();           // Bars setup lives in Practice settings
  await toggle('#song-bars summary');
  await page.locator('#bars-tempo').fill('160');
  await toggle('#bars-anchor');
  await toggle('#practice-close');
  await toggle('#bars-loop-2');             // the loop buttons stay under the waveform
  // Waveform and bar buttons are used together: scroll them into one window above the player bar.
  await page.locator('#wave').evaluate(element=>{element.scrollIntoView({block:'start'});scrollBy(0,-8)});
  await fit('#play','#wave','#bars-count-tempo','#bars-loop-2','#bars-selected');
  await toggle('#bars-mode-anchor');
  assert.equal(await page.locator('#bars-mode-anchor').getAttribute('aria-pressed'),'true');
  await toggle('#bars-mode-select');
  assert.equal(await page.locator('#bars-mode-select').getAttribute('aria-pressed'),'true');
  await (await reveal(page,'#practice-open')).click();
  await toggle('.song-loop-options summary');
  await toggle('#zoomloop');
  await toggle('#practice-close');
  await toggle('#bars-next');
  assert.match(await page.locator('#loopreadout').textContent(),/Loop 0:03 to 0:06/);
  await page.waitForFunction(()=>Number(document.querySelector('#wave').dataset.viewEnd)>=6);
  await (await reveal(page,'#practice-open')).click();
  await toggle('#wholetrack');
  await toggle('#practice-close');
  await toggle('#bars-mode-anchor');
  await page.locator('#wave').evaluate(element=>element.scrollIntoView({block:'center'}));
  const wave=page.locator('#wave'),area=await wave.boundingBox();
  await wave.click({position:{x:Math.floor(area.width/3),y:45}});
  const anchor=await page.locator('#bars-position').textContent();
  assert(Math.abs(Number(anchor.match(/(\d+\.\d+) s/)?.[1])-2.5)<.03,'The waveform tap did not move bar 1');
  await toggle('#bars-mode-select');
 });
 await check('D4 reject action and phone settings Save',async()=>{
  await (await reveal(page,'#practice-open')).click();
  await toggle('#song-trainer summary');
  await toggle('#trainer');
  await toggle('#practice-close');
  await page.getByRole('button',{name:'Reject this pass'}).waitFor();
  await toggle('#play');
  await page.keyboard.press('r');
  assert.match(await page.locator('#trainstatus').textContent(),/rejected/i);
  await page.setViewportSize(phone);
  await page.locator('#menu-open').click();
  await page.locator('#drawer a[data-route=settings]').click();
  await page.locator('#settings-form').waitFor();
  assert.match(await page.locator('#settings-song').textContent(),/test-plucks/);
  await fit('#settings-save');
  await key(page.locator('#setting-tuning'),'Tab');
  assert(await page.evaluate(()=>!!document.activeElement.closest('#settings-form')),'Tab left the guitar form');
 });
 await check('D1 resume and backup song actions',async()=>{
  // Home lists songs kept on this device, so the example recording is picked as a file first.
  await page.setViewportSize(desktop);
  await page.goto(origin+'/#learn');
  await page.locator('#file').waitFor({state:'attached'});
  await page.locator('#file').setInputFiles('public/test-plucks.wav');
  await page.locator('#play').waitFor();
  await page.waitForTimeout(600);
  await page.setViewportSize(phone);
  await go('home','#home-songs .song-row');
  const name=await page.locator('#home-resume').getAttribute('aria-label');
  assert.match(name,/Carry on: test-plucks\.wav/);
  await fit('#home-resume');
  await toggle('#home-resume');
  await page.locator('#play').waitFor();
  await go('backup','#backup-download');
  const library=await page.locator('#backup-songs').boundingBox(),download=await page.locator('#backup-download').boundingBox();
  assert(library.y<download.y,'Backup controls precede the song list');
  await page.reload();
  await page.locator('#backup-songs [data-song]').waitFor();
  await key(page.getByRole('button',{name:/Open song.*test-plucks/}));
  await reveal(page,'#choose-next-recording');
  await page.getByRole('button',{name:'Reconnect the original recording'}).waitFor();
 });
 await check('D5 mobile position, whole neck and retained key',async()=>{
  await page.setViewportSize(phone);
  await go('theory','#theory-neck');
  const size=()=>page.locator('#theory-neck-scroll').evaluate(el=>[el.clientWidth,el.scrollWidth]);
  const position=await size();
  assert(position[1]<=position[0]+1,'The mobile scale opens on a clipped whole neck');
  await key(page.getByRole('button',{name:'Whole neck',exact:true}));
  const whole=await size();
  assert(whole[1]>whole[0],'Whole neck is not one action away');
  await key(page.getByRole('button',{name:'Key helper',exact:true}));
  await page.locator('#theory-root').selectOption('G');
  await page.locator('[data-key-chord="1"]').click();
  // Gemini look: a chord picked in Key helper is shown in place; "All shapes" opens it in Chords.
  assert.match(await page.locator('#key-voicing h3').textContent(),/A minor/);
  assert.match(await page.locator('#theory-name').textContent(),/G major/);
  await page.locator('#key-voicing [data-open-chord]').click();
  assert.match(await page.locator('#theory-name').textContent(),/^A minor/);
  await key(page.getByRole('button',{name:'Key helper',exact:true}));
  assert.match(await page.locator('#theory-name').textContent(),/G major/);
 });
 await check('D5 landscape chord fingers and string spacing',async()=>{
  await page.setViewportSize(stand);
  await go('theory','#exercise-play');
  await key(page.getByRole('button',{name:'Scales',exact:true}));
  const clearance=await page.locator('#theory-neck').evaluate(el=>Number(el.dataset.stringGap)-2*Number(el.dataset.markerRadius));
  assert(clearance>0,'Neighbouring string dots overlap');
  await key(page.getByRole('button',{name:'Chords',exact:true}));
  const card=page.locator('[data-chord-shape]').first(),dot=card.locator('.chord-grid b').first();
  assert(await dot.evaluate(el=>parseFloat(getComputedStyle(el).fontSize)>=12),'A landscape chord finger is smaller than 12 px');
  assert.match(await card.getAttribute('aria-label'),/finger \d/);
  await toggle('[data-root="D"]');
  await key(page.getByRole('button',{name:'Minor',exact:true}));
  assert.match(await page.locator('#theory-name').textContent(),/^D minor/);
  assert.match(await card.getAttribute('aria-label'),/string 1, fret 1/);
  await key(page.getByRole('button',{name:'Play chord',exact:true}));
 });
 await check('D5 an arpeggio starts on C rather than the lower E',async()=>{
  await key(page.getByRole('button',{name:'Arpeggios',exact:true}));
  await page.locator('#theory-root').selectOption('C');
  await page.locator('#theory-kind').selectOption('major');
  await page.locator('#theory-pattern').selectOption('all');
  await page.evaluate(()=>{
   const prototype=AudioBufferSourceNode.prototype,start=prototype.start;
   prototype.start=function(...args){
    prototype.start=start;
    const samples=this.buffer.getChannelData(0),rate=this.buffer.sampleRate;
    const score=hz=>{
     const offset=Math.round(rate/hz);
     let dot=0,p=0,q=0;
     for(let i=500;i<6000;i++){const a=samples[i],b=samples[i+offset];dot+=a*b;p+=a*a;q+=b*b}
     return dot/Math.sqrt(p*q);
    };
    window.qaArpeggio=[score(130.8128),score(82.4069)];
    return start.apply(this,args);
   };
  });
  await toggle('#exercise-play');
  await page.waitForFunction(()=>!!window.qaArpeggio);
  const [c,e]=await page.evaluate(()=>window.qaArpeggio);
  assert(c>.95&&c>e+.2,'The C arpeggio begins on a lower chord tone');
 });
 await check('D8 tuner idle, silence and announcement transitions',async()=>{
  await go('tuner','#tuner-toggle');
  assert.equal(await page.locator('#tuner-direction').textContent(),'Turn on the microphone');
  assert.equal(await page.locator('#tuner-frequency').textContent(),'');
  await page.addInitScript(()=>{
   Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>{
    const context=new AudioContext();
    return context.createMediaStreamDestination().stream;
   }});
   const WorkerBase=window.Worker;
   window.Worker=class {
    constructor(url,settings){
     if(!String(url).includes('pitch.worker'))return new WorkerBase(url,settings);
     window.qaPitch=this;
    }
    postMessage(){}
    terminate(){}
   };
  });
  await page.goto(origin+'/?reading-test#tuner');
  await page.locator('#tuner-toggle').waitFor();
  await page.evaluate(()=>new Promise(resolve=>setTimeout(resolve,250)));
  const defaults=page.getByRole('button',{name:'Get started'});
  if(await defaults.isVisible())await key(defaults);
  await toggle('#tuner-toggle');
  await page.waitForFunction(()=>!!window.qaPitch?.onmessage);
  const pitch=(frequency,count=1)=>page.evaluate(({frequency,count})=>{
   for(let i=0;i<count;i++)window.qaPitch.onmessage({data:{frequency,confidence:.99,rms:.2}});
  },{frequency,count});
  const announcement=page.locator('#tuner-announcement'),frequency=page.locator('#tuner-frequency');
  await pitch(84,6);
  const sharp=await announcement.textContent(),firstFrequency=await frequency.textContent();
  assert.match(sharp,/too high/i);
  await pitch(85,6);
  assert.notEqual(await frequency.textContent(),firstFrequency);
  assert.equal(await announcement.textContent(),sharp,'Cents wobble produced a new announcement');
  await pitch(82.4069,6);
  assert.match(await announcement.textContent(),/in tune/i);
  await pitch(null);
  assert.equal(await frequency.textContent(),'');
  await pitch(82.4069,6);
  await toggle('#tuner-toggle');
  assert.equal(await frequency.textContent(),'');
  assert.equal(await page.locator('#tuner-direction').textContent(),'Turn on the microphone');
 });
 await check('D9 seven and five beats on one row',async()=>{
  await page.setViewportSize(phone);
  await go('metronome','#metro-toggle');
  for(const meter of ['5/4','7/8']){
   await page.locator('[data-chips="metro-meter"] button',{hasText:meter}).first().click();
   await page.waitForFunction(m=>document.querySelector('#metro-beats').children.length===Number(m[0]),meter);
   const y=await page.locator('#metro-beats > i').evaluateAll(lights=>lights.map(light=>light.getBoundingClientRect().top));
   assert.equal(y.length,Number(meter[0]));
   assert(Math.max(...y)-Math.min(...y)<2,meter+' beat lights wrap');
  }
 });
 await check('D10 Privacy backup link and footer label',async()=>{
  await go('privacy','.privacy-promise');
  // The new look moved the help links into the menu drawer: it must keep a plain name.
  assert.match(await page.locator('#drawer').getAttribute('aria-label'),/menu/i);
  await key(page.getByRole('link',{name:'Back up now'}));
  await page.locator('#backup-download').waitFor();
 });
}finally{
 await browser?.close();
 await server.close();
}
assert.deepEqual(absent,[],'Cleanup regressions');
