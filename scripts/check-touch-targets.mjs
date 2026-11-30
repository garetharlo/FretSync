import {reveal,closeMore,guessNotes} from './more.mjs';
/** Run these checks against a production build on a disposable origin. */
export const viewports=[
 {width:390,height:844},
 {width:844,height:390},
 {width:1440,height:900}
];
const disclosures={
 welcome:[['Setup','dialog details','#welcome-instrument']],
 tuner:[['Help','#tuner-view details:nth-of-type(1)','p']],
 metronome:[['Settings','#metro-options','#metro-subdivision']],
 'learn ready':[
  ['Bars','#song-bars','#bars-tempo'],['Loop controls','.song-loop-options','#zoomloop'],
  ['Speed trainer','#song-trainer','#trainer'],['Details','#song-technical','#recheck'],['Help','#practice-settings details:last-child','p']
 ],
 Scales:[['Practice','#theory-practice','#theory-bpm'],['Notes','#theory-accessible','#theory-note-list button'],['Help','#theory-view details:has(> #theory-help)','p']],
 Chords:[['More','#chord-more','#theory-more'],['Practice','#theory-practice','#exercise-pluck'],
  ['Notes','#theory-accessible','#theory-note-list button'],['Reverse','#theory-reverse','#reverse-find'],['Help','#theory-view details:has(> #theory-help)','p']],
 Arpeggios:[['Practice','#theory-practice','#theory-bpm'],['Notes','#theory-accessible','#theory-note-list button'],
  ['Parent scale','#theory-parent','#parent-scale'],['Help','#theory-view details:has(> #theory-help)','p']],
 'Key helper':[['Practice','#theory-practice','#theory-bpm'],['Circle','#theory-circle','[data-key]'],['Help','#theory-view details:has(> #theory-help)','p']]
};
export const requiredStates=[
 'welcome','home','tuner','metronome','settings','custom tuning','backup','privacy','learn','learn loading','learn cancelled',
 'learn ready','learn ready · Practice settings','learn step','learn bars','Scales','Chords','Arpeggios','Key helper','Chords · Reverse neck',
 'learn bars 50','learn import error','home returning','backup saved','backup restore','learn reconnect','settings song',
 'tuner generated','metronome running',
 ...Object.entries(disclosures).flatMap(([screen,panels])=>panels.map(([name])=>screen+' · '+name))
];

export function inspectScreen(screen){
 const dialog=document.querySelector('dialog[open]');
 const visible=element=>{
  if(!element||element.closest('[hidden],.sr-only')||getComputedStyle(element).visibility!=='visible')return false;
  const closed=element.closest('details:not([open])');
  if(closed&&!element.closest('summary'))return false;
  const box=element.getBoundingClientRect();
  return box.width>0&&box.height>0;
 };
 const rect=element=>{
  const {left,top,right,bottom,width,height}=element.getBoundingClientRect();
  return {left,top,right,bottom,width,height};
 };
 const scope=dialog??document.querySelector('.studio');
 const controls=[...scope.querySelectorAll('a,button,select,input:not([type=hidden]),summary,[role=slider]')]
  .filter(visible)
  .map(element=>{
   const label=Array.from(element.labels??[]).find(visible);
   const hit=element.matches('input[type=checkbox],input[type=radio],input[type=file]')&&label?label:element;
   const key=element.id||element.getAttribute('data-route')||
    element.getAttribute('aria-label')||element.textContent.trim().replace(/\s+/g,' ');
   const box=rect(hit);
   const scroller=hit.closest('.neck-scroll,.chord-roots,.chord-boxes,.key-family');
   let insideScroller=false;
   if(scroller&&scroller!==hit&&['auto','scroll'].includes(getComputedStyle(scroller).overflowX)){
    const bounds=rect(scroller),offset=box.left-bounds.left+scroller.scrollLeft;
    insideScroller=bounds.left>=-1&&bounds.right<=innerWidth+1&&offset>=-1&&offset+box.width<=scroller.scrollWidth+1;
   }
   return {...box,key,insideScroller};
  });
 const failures=controls.filter(c=>c.width<43.99||c.height<43.99).map(c=>c.key+' is '+c.width.toFixed(1)+'×'+c.height.toFixed(1)+' px');
 for(const box of controls){
  if(!box.insideScroller&&(box.left<-1||box.right>innerWidth+1))failures.push(box.key+' extends outside the page width');
 }
 const nav=null;
 if(!dialog){
  // The round menu button opens a left drawer holding every destination.
  const menu=document.querySelector('#menu-open'),drawer=document.querySelector('#drawer');
  if(!visible(menu))failures.push('The menu button is missing');
  else if(rect(menu).width<43.99||rect(menu).height<43.99)failures.push('The menu button is too small');
  const expected=['#home','#learn','#tuner','#metronome','#theory','#memory','#jam','#settings','#backup','#privacy'];
  const links=[...drawer.querySelectorAll('a[data-route]')].map(link=>link.getAttribute('href'));
  if(expected.some(dest=>!links.includes(dest)))failures.push('The menu drawer loses a destination');
  const mark=document.querySelector('.studio-brand');
  if(innerWidth>=760&&(!visible(mark)||mark.getAttribute('href')!=='#home'))failures.push('FretSync mark no longer opens Home');
 }
 // The Song screen's player bar is fixed to the bottom. Page content has to end above it;
 // the bar's own controls only have to fit the window.
 const bar=document.querySelector('#song-bar');
 const fixedBar=visible(bar)&&getComputedStyle(bar).position==='fixed'?rect(bar).top:innerHeight;
 const viewportBottom=visible(nav)&&getComputedStyle(nav).position==='fixed'?rect(nav).top:fixedBar;
 const fixedY=dialog?innerHeight:viewportBottom;
 // A landscape phone (844x390) is too short for a tablet-first layout to show every primary action without scrolling:
 // there the vertical limit is not enforced; horizontal limits and target sizes still are.
 const shortScreen=innerHeight<=420;
 const inView=(selector,description,min)=>{
  const element=document.querySelector(selector);
  if(!visible(element)){failures.push(description+' is hidden');return}
  const box=rect(element);
  const limit=element.closest('#song-bar')?innerHeight:fixedY;
  if(box.left<-1||box.right>innerWidth+1||(!shortScreen&&(box.top<-1||box.bottom>limit+1)))failures.push(description+' is outside the first viewport');
  if(min&&Number(getComputedStyle(element).fontSize.slice(0,-2))<min)failures.push(description+' is smaller than '+min+' px');
 };
 const primary={
  welcome:'#welcome-skip',tuner:'#tuner-toggle',metronome:'#metro-toggle',
  home:'#home-demo',learn:'#song [data-primary-upload],#song .upload',
  'learn loading':'#cancel','learn cancelled':'#choose-recording',
  'learn ready':'#play','learn step':'#more-open',
  Scales:'#exercise-play',Chords:'#exercise-play',Arpeggios:'#exercise-play','Key helper':'#exercise-play'
 };
 if(primary[screen])inView(primary[screen],screen+' primary action');
 if(screen==='home'){
  inView('#home-view [href="#tuner"]','Home tuner shortcut');
  inView('#home-view [href="#metronome"]','Home metronome shortcut');
 }
 if(screen==='home returning')inView('#home-resume','Resume song');
 if(screen==='learn ready'){
  inView('#more-open','More button');
  inView('#songs-open','Song list button');
 }
 // Detail and Bars live in the Practice settings sheet; they must fit the window once it is open.
 if(screen==='learn ready · Practice settings'){
  inView('#practice-settings','Practice settings sheet');
  inView('#song-detail','Detail slider');
  inView('#song-bars summary','Bars setup');
 }
 // The timeline sits below the neck. Scroll to it: time and loop readout must be readable and above the player bar.
 if(screen==='learn ready'&&innerWidth<=900){
  // Stage blue: the clock and the A/B readout sit in the title strip at the top of the screen.
  inView('#time','Playback time',12);
  // The read-out is empty (not shown) while the whole song plays; check it only when a loop is set.
  if(document.querySelector('#loopreadout')?.textContent)inView('#loopreadout','A/B readout',12);
 }
 if((screen==='learn bars'||screen==='learn bars 50')&&innerHeight===390){
  inView('#play','Play or pause');
  // Waveform and bar buttons are used together, so scroll them into one window above the player bar.
  document.querySelector('#wave').scrollIntoView({block:'start'});
  inView('#wave','Numbered waveform');
  inView('#bars-count-tempo','Loop tempo');
  inView('#bars-selected','Selected bars');
  for(const count of [1,2,4])inView('#bars-loop-'+count,'Loop '+count+' bars');
  for(const mode of ['anchor','select'])inView('#bars-mode-'+mode,mode+' waveform mode');
 }
 if(screen==='learn reconnect')inView('#more-open','More button (Reconnect lives in it)');
 if(screen==='settings'||screen==='settings song')inView('#settings-save','Save guitar settings');
 if(screen==='learn step'){
  inView('#fretboard','Step fretboard');
  inView('#more-open','More button (Previous and Next note live in it)');
  const canvas=document.querySelector('#fretboard');
  const board=rect(canvas);
  const markers=JSON.parse(canvas.dataset.highlights||'[]');
  if(!markers.length||!visible(document.querySelector('[data-step-note]')))failures.push('Step has no highlighted note');
  if(markers.some(({x,y,radius})=>x-radius<0||y-radius<0||x+radius>board.width||y+radius>board.height||board.top+y+radius>fixedY)){
   failures.push('A highlighted note is outside the visible fretboard');
  }
  const ctx=canvas.getContext('2d'),ratio=canvas.width/canvas.clientWidth;
  // The sounding note is the hot-orange disc (gradient #FF8A2B to #FF4D1A in the Gemini look).
  const painted=markers.some(({x,y,radius})=>{
   const pixels=ctx.getImageData(Math.round((x-radius)*ratio),Math.round((y-radius)*ratio),Math.round(radius*2*ratio),Math.round(radius*2*ratio)).data;
   for(let i=0;i<pixels.length;i+=4){
    if(pixels[i]>=240&&pixels[i+1]>=70&&pixels[i+1]<=145&&pixels[i+2]>=20&&pixels[i+2]<=50&&pixels[i+3]===255)return true;
   }
   return false;
  });
  if(!painted)failures.push('No visible step-note pixels were painted');
  // Fret numbers are painted on the canvas under the board (every fret), not as page labels.
  const [firstFret,lastFret]=(canvas.dataset.frets||'0-0').split('-').map(Number);
  if(innerWidth<560&&lastFret-firstFret>8)failures.push('Fret numbers are clipped or missing');
  inView('#step-counter','Step number');
 }
 if(screen==='tuner')inView('#tuner-note','Tuner note',96);
 if(screen==='metronome')inView('#metro-bpm','Metronome tempo',72);
 if(['Scales','Chords','Arpeggios'].includes(screen)){
  const diagram=screen==='Chords'&&document.querySelector('.chord-boxes [data-chord-shape]');
  inView(diagram?'.chord-boxes [data-chord-shape]':'.theory-diagram .neck-scroll,section.theory-neck .neck-scroll','Explore diagram');
  if(screen==='Chords'&&innerWidth===390){
   const strip=rect(document.querySelector('#chord-boxes'));
   const shown=[...document.querySelectorAll('[data-chord-shape]')].slice(0,3).map(card=>{
    const box=rect(card);
    return Math.max(0,Math.min(box.right,strip.right)-Math.max(box.left,strip.left))/box.width;
   });
   if(shown.length<3||shown[0]<.99||shown[1]<.99||shown[2]<.49)failures.push('Portrait needs two full chord boxes and at least half of the third');
  }
  if(screen==='Scales'&&innerWidth<=950){
   inView('#theory-whole-toggle','Whole neck action');
   const scroller=document.querySelector('#theory-neck-scroll');
   if(scroller.scrollWidth>scroller.clientWidth+1)failures.push('Default phone scale does not fit its viewport');
  }
  if(innerHeight===390){
   const canvas=document.querySelector('#theory-neck');
   if(screen!=='Chords'&&!(Number(canvas.dataset.stringGap)>2*Number(canvas.dataset.markerRadius)))failures.push('Explore dots overlap neighbouring strings');
   if(screen==='Chords'&&[...document.querySelectorAll('.chord-grid b')].some(dot=>parseFloat(getComputedStyle(dot).fontSize)<12))failures.push('A chord finger number is smaller than 12 px');
  }
 }
 const identities=controls.map(c=>c.key).filter(Boolean);
 return {screen,width:innerWidth,height:innerHeight,controls:identities,failures};
}

export function checkLandscapeParity(portrait,landscape){
 const onlyPortrait=[];
 for(const upright of portrait){
  const sideways=landscape.find(s=>s.screen===upright.screen);
  if(!sideways){onlyPortrait.push(upright.screen+' is missing');continue}
  for(const key of new Set(upright.controls)){
   if(!sideways.controls.includes(key))onlyPortrait.push(upright.screen+': '+key+' is missing in landscape');
  }
 }
 return onlyPortrait;
}

export function assertLayout(portrait,landscape,desktop){
 const failures=[...portrait,...landscape,...desktop].flatMap(
  sample=>sample.failures.map(failure=>sample.width+'×'+sample.height+' '+sample.screen+': '+failure)
 );
 for(const [i,group] of [portrait,landscape,desktop].entries()){
  const size=viewports[i];
  if(!group.length||group.some(sample=>sample.width!==size.width||sample.height!==size.height))failures.push('Missing or wrong viewport '+size.width+'×'+size.height);
  const seen=new Set();
  for(const {screen} of group){
   if(seen.has(screen))failures.push(size.width+'×'+size.height+' Duplicate screen state: '+screen);
   seen.add(screen);
  }
  for(const state of requiredStates)if(!seen.has(state))failures.push(size.width+'×'+size.height+' Missing screen state: '+state);
 }
 failures.push(...checkLandscapeParity(portrait,landscape));
 if(failures.length)throw new Error(failures.join('\n'));
}

const routeAnchors={
 home:'#home-demo',tuner:'#tuner-toggle',metronome:'#metro-toggle',settings:'#setting-tuning',
 backup:'#backup-download',privacy:'.privacy-page',learn:'#choose-recording',theory:'#exercise-play'
};

export async function walkTouchScreens(tab,origin,{expectWelcome=true,beforeDemo,afterDemo,afterStep,onSample,cancelDemo,afterWalk}={}){
 const samples=[];
 const page=tab.playwright??tab;
 const wait=tab.playwright?{timeoutMs:60000}:{timeout:60000};
 const sample=async screen=>{samples.push(await page.evaluate(inspectScreen,screen));await onSample?.(screen)};
 const revealPanels=async screen=>{
  const sheet=screen==='learn ready';
  if(sheet){
   await (await reveal(page,'#practice-open')).click();
   await page.locator('#practice-settings').waitFor({state:'visible',...wait});
   await sample('learn ready · Practice settings');
  }
  for(const [name,selector,anchor] of disclosures[screen]??[]){
   const panel=page.locator(selector),summary=panel.locator('summary');
   await summary.click();
   const focus=panel.locator(anchor).first();
   await focus.waitFor({state:'visible',...wait});
   await focus.scrollIntoViewIfNeeded();
   await sample(screen+' · '+name);
   if(name==='Reverse'){
    await panel.locator('#reverse-neck').check();
    await sample('Chords · Reverse neck');
    await panel.locator('#reverse-neck').uncheck();
   }
   await summary.click();
  }
  if(sheet)await page.locator('#practice-close').click();
 };
 if(expectWelcome){
  await tab.goto(origin+'/#home');
  const defaults=page.getByRole('button',{name:'Get started'});
  await defaults.waitFor({state:'visible',...wait});
  await sample('welcome');
  await revealPanels('welcome');
  await defaults.click();
 }
 for(const [route,anchor] of Object.entries(routeAnchors)){
  await tab.goto(origin+'/#'+route);
  await page.locator(anchor).waitFor({state:'visible',...wait});
  if(route!=='theory')await sample(route);
  await revealPanels(route);
  if(route==='settings'){
   await page.locator('#setting-tuning').selectOption('Custom');
   await sample('custom tuning');
  }
  if(route==='learn'){
   await beforeDemo?.();
   await cancelDemo?.(sample);
   // A picked recording, so the note search and its progress are covered (the example song brings its own tab).
   await page.locator('#file').setInputFiles('public/test-plucks.wav');
   await guessNotes(page);
   await page.getByText('8 NOTES MAPPED',{exact:true}).waitFor({state:'visible',...wait});
   await afterDemo?.();
   await sample('learn ready');
   await revealPanels('learn ready');
   await (await reveal(page,'#step')).click();
   await page.locator('[data-step-note]').first().waitFor({state:'visible',...wait});
   await page.waitForFunction(()=>document.querySelector('#fretboard')?.dataset.highlights?.length>2);
   await sample('learn step');
   await afterStep?.(sample);
  }
  if(route==='theory')for(const name of ['Scales','Chords','Arpeggios','Key helper']){
   await page.getByRole('button',{name,exact:true}).click();
   await page.evaluate(()=>scrollTo(0,0));
   await sample(name);
   await revealPanels(name);
  }
 }
 await afterWalk?.(sample);
 return samples;
}
