import {back,closeTopPanel} from './app/back';
import './fresh.css';
import './screens.css';
import './explore.css';
import {styleAccidentals} from './ui/accidentals';
import {en} from './content/en';
import {learnMarkup} from './learn/view';
import {settingsStore} from './app/settingsStore';
import {TUNING_PRESETS,parseNote,midiFrequency,midiLabel,soundingTuning,type AppSettings} from './app/settings';
import * as views from './app/views';
import {audioRuntime} from './audio/runtime';
import {microphone} from './audio/microphone';
import {tunerTarget} from './tuner/target';
import {DEFAULT_METRONOME,METERS,normalizeMetronome,tappedBpm,type MetronomeConfig,type Tick} from './metronome/schedule';
import {entries,getRecord,putRecord,removeRecord,type SongRecord} from './storage/database';
import {listKept} from './storage/keptSongs';
import {keptHomeRows,songDisplayName,songLength} from './learn/library';
import {audioUsage,canUndoReplace,exportBackup,importBackup,previewBackup,readBackup,undoReplace,type Backup} from './storage/backup';
import {OfflineManager} from './app/offline';
import {followThemeWithSystemBars,isNativeApp} from './app/appMode';
const $=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const input=(id:string)=>$<HTMLInputElement>(id),select=(id:string)=>$<HTMLSelectElement>(id);
const app=$('app');app.innerHTML=views.shell();styleAccidentals(app);
let disposePractice:(()=>void)|undefined;
let currentRoute='',routeToken=0,learnModule:typeof import('./learn/main')|undefined;
let learnLoading:Promise<typeof import('./learn/main')>|undefined;
let tuner:import('./tuner/tuner').Tuner|undefined,metro:import('./metronome/metronome').Metronome|undefined;
let metroConfig=normalizeMetronome(DEFAULT_METRONOME),taps:number[]=[],lastTunerAnnouncement='';
if(isNativeApp()){document.documentElement.classList.add('app-mode');followThemeWithSystemBars()}
const offline=new OfflineManager();
document.querySelector<HTMLAnchorElement>('.skip-link')!.onclick=event=>{event.preventDefault();$('workspace').focus()};
function notice(message:string){$('global-message').textContent=message;$('global-message').hidden=!message}
function storageError(error:unknown){console.warn(error);if(!settingsStore.sessionOnly)notice(en.common.storageError)}
settingsStore.onStorageUnavailable=()=>{
 const banner=$('storage-session-notice');
 banner.hidden=false;
 banner.querySelector('[role=status]')!.textContent=en.common.sessionOnly;
};
$('dismiss-storage-session').onclick=()=>{$('storage-session-notice').hidden=true};
function header(){
 const s=settingsStore.value,link=$('guitar-summary'),show=currentRoute==='home'||currentRoute==='tuner';
 link.hidden=!show;
 const strings=soundingTuning({...s,capo:0}).map(m=>midiLabel(m).replace(/\d+$/,'')).join(' ');
 link.querySelector('.rail-sub')!.innerHTML=currentRoute==='tuner'?'<b>'+views.escape(s.tuningName)+'</b> · A = '+s.referenceA+' Hz':'<b>'+views.escape(s.tuningName)+'</b> · '+strings+' · '+en.settings.capo+' '+s.capo;
 link.title=en.nav.settings+': '+s.tuningName+', '+en.settings.capo+' '+s.capo;link.setAttribute('aria-label',en.nav.settings+': '+s.tuningName+', '+en.settings.capo+' '+s.capo);
 const reference=document.getElementById('tuner-ref-note');if(reference)reference.textContent='A = '+s.referenceA+' Hz';
}
offline.onStatus=(message,ready)=>{$('offline-status').textContent=message;$('offline-status').classList.toggle('offline-ready',ready);$('offline-retry').hidden=!(!ready&&message===en.offline.error);if(!$('update-app').hidden||!$('offline-retry').hidden)$('menu-attention').hidden=false};
offline.onUpdate=available=>{$('update-app').hidden=!available;$('menu-attention').hidden=!available};offline.onInstall=available=>{$('install-app').hidden=!available};
$('install-help').onclick=()=>notice(en.offline.manual);
const drawer=$('drawer'),drawerScrim=$('drawer-scrim'),menuButton=$<HTMLButtonElement>('menu-open');
function setDrawer(open:boolean,restoreFocus=true){
 if(drawer.hidden!==open)return;
 drawer.hidden=!open;drawerScrim.hidden=!open;menuButton.setAttribute('aria-expanded',String(open));document.body.classList.toggle('drawer-open',open);
 if(open)(drawer.querySelector<HTMLElement>('a[aria-current]')||drawer.querySelector<HTMLElement>('a'))!.focus();
 else if(restoreFocus)menuButton.focus({preventScroll:true});
}
menuButton.onclick=()=>setDrawer(drawer.hidden);
drawerScrim.onclick=()=>setDrawer(false);
drawer.addEventListener('click',event=>{if((event.target as Element).closest('a'))setDrawer(false,false)});
document.addEventListener('keydown',event=>{
 if(drawer.hidden)return;
 if(event.key==='Escape'){event.preventDefault();setDrawer(false);return}
 if(event.key!=='Tab')return;
 const items=Array.from(drawer.querySelectorAll<HTMLElement>('a[href],button')).filter(el=>!el.hidden&&el.offsetParent!==null);
 if(!items.length)return;
 const first=items[0],last=items[items.length-1];
 if(!drawer.contains(document.activeElement)){event.preventDefault();first.focus()}
 else if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus()}
 else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus()}
});
/** Chip groups: a hidden input holds the value; the chips are buttons that set it. */
function wireChips(root:HTMLElement){
 root.querySelectorAll<HTMLElement>('[data-chips]').forEach(group=>{
  const field=input(group.dataset.chips!);
  group.querySelectorAll<HTMLButtonElement>('button[data-value]').forEach(button=>button.onclick=()=>{
   if(field.value===button.dataset.value!)return;
   field.value=button.dataset.value!;
   group.querySelectorAll<HTMLButtonElement>('button[data-value]').forEach(b=>{const on=b===button;b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on))});
   field.dispatchEvent(new Event('change',{bubbles:true}));
  });
 });
}
function wireSteppers(root:HTMLElement){
 root.querySelectorAll<HTMLButtonElement>('[data-step]').forEach(button=>button.onclick=()=>{
  const field=input(button.dataset.step!),decimals=String(field.step).includes('.')?1:0;
  const next=Math.min(Number(field.max),Math.max(Number(field.min),Number((Number(field.value)+Number(button.dataset.delta)).toFixed(decimals))));
  field.value=String(next);
  field.dispatchEvent(new Event('change',{bubbles:true}));
 });
}
$('offline-retry').onclick=()=>void offline.retry();$('install-app').onclick=()=>void offline.install();$('update-app').onclick=()=>{audioRuntime.stop();offline.applyUpdate()};
function showWelcome(){const dialog=$<HTMLDialogElement>('welcome-dialog');dialog.innerHTML=views.welcome(settingsStore.value);const finish=(patch:Partial<AppSettings>)=>{void settingsStore.set({...patch,onboarded:true});dialog.close();if(currentRoute==='home')renderHome();$('workspace').focus({preventScroll:true})};$<HTMLFormElement>('welcome-form').onsubmit=e=>{e.preventDefault();void finish({instrument:select('welcome-instrument').value as AppSettings['instrument'],leftHanded:select('welcome-hand').value==='left',level:select('welcome-level').value as AppSettings['level']})};select('welcome-hand').onchange=()=>{
 const left=select('welcome-hand').value==='left';
 $('welcome-defaults').textContent='Electric, '+(left?'left-handed':'right-handed')+', standard tuning.';
 $('welcome-skip').textContent=left?'Get started, left-handed':'Get started';
 };$('welcome-skip').onclick=()=>void finish({leftHanded:select('welcome-hand').value==='left'});$('welcome-demo').onclick=()=>{void finish({leftHanded:select('welcome-hand').value==='left'});void openDemo()};dialog.oncancel=e=>{e.preventDefault();void finish({})};dialog.showModal()}
const sinceText=(t:number)=>{const days=Math.floor((Date.now()-t)/864e5);return days<=0?'today':days===1?'yesterday':days+' days ago'};
const lengthText=(sec:number)=>sec>0?Math.floor(sec/60)+':'+String(Math.floor(sec%60)).padStart(2,'0'):'';
const sizeText=(bytes:number)=>bytes>=1048576?(bytes/1048576).toFixed(bytes>=10485760?0:1)+' MB':Math.max(1,Math.round(bytes/1024))+' KB';
function paintResume(song?:Pick<SongRecord,'name'|'hash'|'lastOpened'|'speedReached'>,open?:()=>void){
 const resume=$<HTMLButtonElement>('home-resume'),demo=$<HTMLButtonElement>('home-demo'),block=$('home-resume-block'),actions=document.querySelector('.list-actions')!;
 resume.hidden=!song;
 demo.classList.toggle('pri',!song);demo.classList.toggle('resume-btn',!song);demo.classList.toggle('small-key',!!song);
 if(song)actions.append(demo);else block.append(demo);
 if(!song)return;
 $('home-resume-label').textContent='Carry on';
 $('home-resume-title').textContent=song.name||en.home.unnamed;
 $('home-resume-meta').textContent='Last played '+sinceText(song.lastOpened)+(song.speedReached?' · '+Math.round(song.speedReached)+'% speed reached':'');
 $('home-resume-prog').hidden=!song.speedReached;
 if(song.speedReached)($('home-resume-prog').firstElementChild as HTMLElement).style.width=Math.min(100,Math.round(song.speedReached))+'%';
 resume.setAttribute('aria-label','Carry on: '+(song.name||en.home.unnamed));
 resume.onclick=()=>{if(open)open();else void openSong(song.hash)};
}
/** Home lists the songs kept on this device (not the older record of opened songs) and opens them with no file picking. */
async function renderKeptHome(element:HTMLElement){
 const rows=keptHomeRows(await listKept());
 if(!element.isConnected)return;
 const openKept=(key:string)=>void goToLearn().then(module=>module.openKeptSong(key)).catch(storageError);
 const first=rows[0];
 paintResume(first&&{name:first.title,hash:first.key,lastOpened:first.lastOpened},first&&(()=>openKept(first.key)));
 if(!rows.length){element.innerHTML=`<div class="empty-state"><p>${en.home.empty}</p></div>`;return}
 element.innerHTML=rows.map(row=>`<article class="song-row"><h3 class="n">${views.escape(row.title)}</h3><p class="m">${row.hasTab?'Tab':'No tab yet'}<br><span class="stored">${en.home.stored}</span></p><span class="tm">${songLength(row.duration)}</span><button data-kept-song="${views.escape(row.key)}" class="key small-key" aria-label="${en.home.open}: ${views.escape(row.title)}">Open</button></article>`).join('');
 element.querySelectorAll<HTMLButtonElement>('[data-kept-song]').forEach(button=>button.onclick=()=>openKept(button.dataset.keptSong!));
}
async function renderSongs(target:string,manage=false){const element=$(target);if(!element)return;try{if(target==='home-songs'){await renderKeptHome(element);return}const kept=await listKept().catch(()=>[]),songs=(await entries<SongRecord>('songs')).map(([,s])=>({...s,name:songDisplayName(s.name,kept)||s.name})).sort((a,b)=>b.lastOpened-a.lastOpened);if(!element.isConnected)return;
 if(!songs.length){element.innerHTML=`<div class="empty-state"><p>${en.home.empty}</p></div>`;if(target==='backup-songs')$('backup-song-heading').textContent='On this device · 0 songs';return}
 if(target==='backup-songs')$('backup-song-heading').textContent='On this device · '+songs.length+(songs.length===1?' song':' songs');element.innerHTML=songs.map(song=>`<article class="song-row"><h3 class="n">${views.escape(song.name||en.home.unnamed)}</h3><p class="m">${views.escape(song.tuningName)}, ${en.settings.capo} ${song.capo}${song.speedReached?`, ${Math.round(song.speedReached)}% reached`:''}<br><span class="${song.audio?'stored':'muted'}">${song.audio?en.home.stored:''}</span></p><span class="tm">${manage?(song.audio?sizeText(song.size):''):lengthText(song.duration)}</span><button data-song="${views.escape(song.hash)}" class="key small-key" aria-label="${en.home.open}: ${views.escape(song.name||en.home.unnamed)}">Open</button>${manage&&song.audio?`<button data-remove-audio="${views.escape(song.hash)}" class="key small-key quiet-button">${en.backup.removeAudio}</button>`:''}</article>`).join('');element.querySelectorAll<HTMLButtonElement>('[data-song]').forEach(button=>button.onclick=()=>void openSong(button.dataset.song!));element.querySelectorAll<HTMLButtonElement>('[data-remove-audio]').forEach(button=>button.onclick=async()=>{if(!confirm(en.backup.removeConfirm))return;const song=await getRecord<SongRecord>('songs',button.dataset.removeAudio!);if(!song)return;delete song.audio;await putRecord('songs',song.hash,song);await renderSongs(target,true);await renderUsage();$('backup-status').textContent=en.backup.removed})}catch(error){storageError(error)}}
function renderHome(){$('home-view').innerHTML=views.home(settingsStore.value);$('home-demo').onclick=()=>void openDemo();$('home-add').onclick=()=>void goToLearn().then(module=>module.addOrChoose()).catch(storageError);void renderSongs('home-songs');
 if(!settingsStore.sessionOnly)void getRecord<Partial<MetronomeConfig>>('meta','metronome').then(saved=>{const c=normalizeMetronome(saved||metroConfig),hint=document.getElementById('home-metro-hint');if(hint&&saved)hint.textContent=Math.round(c.bpm)+' BPM · '+c.meter}).catch(()=>{})}
async function ensureLearn(){
 if(!learnLoading){
  $('song').innerHTML=learnMarkup;
  learnLoading=import('./learn/main').then(module=>learnModule=module).catch(error=>{learnLoading=undefined;throw error});
 }
 return learnLoading;
}
async function goToLearn(){
 if(location.hash!=='#learn')location.hash='#learn';
 return ensureLearn();
}
async function openDemo(){try{await (await goToLearn()).loadDemo()}catch(error){storageError(error)}}
async function openSong(hash:string){try{await (await goToLearn()).openSavedSong(hash)}catch(error){storageError(error)}}
let settingsSongHash='';
const settingsChanged='The active song changed. Review the new song’s tuning and capo before saving.';
function renderSettings(message=''){const song=learnModule?.activeSong();settingsSongHash=song?.hash??'';$('settings-view').innerHTML=views.settings(settingsStore.value,song?song.name||en.home.unnamed:undefined);const form=$<HTMLFormElement>('settings-form');wireChips($('settings-view'));wireSteppers($('settings-view'));$('settings-status').textContent=message;select('setting-tuning').onchange=()=>{$('custom-tuning-field').hidden=select('setting-tuning').value!=='Custom'};form.addEventListener('change',event=>{if(select('setting-tuning').value!=='Custom'){const m=TUNING_PRESETS[select('setting-tuning').value];if(m)$('settings-view').querySelectorAll('.tuning span').forEach((el,i)=>el.textContent=midiLabel(m[i]).replace(/\d+$/,''))}if((event.target as HTMLElement).id==='setting-custom')return;form.requestSubmit()});input('setting-custom').onchange=()=>form.requestSubmit();form.onsubmit=async e=>{e.preventDefault();const tokens=input('setting-custom').value.trim().split(/\s+/),custom=tokens.map(parseNote);if(select('setting-tuning').value==='Custom'&&(custom.length!==6||custom.some(v=>v===null))){$('settings-status').textContent=en.settings.invalid;return}try{const patch:Partial<AppSettings>={instrument:select('setting-instrument').value as AppSettings['instrument'],level:select('setting-level').value as AppSettings['level'],leftHanded:input('setting-left').checked,tuningName:select('setting-tuning').value,customTuning:custom.every(v=>v!==null)?custom as number[]:settingsStore.value.customTuning,capo:Number(input('setting-capo').value),referenceA:Number(input('setting-reference').value),absoluteFrets:input('setting-absolute').checked,keepAudio:input('setting-audio').checked};
 if(learnModule){if(!await learnModule.editSongSettings(patch,song?.hash??'')){renderSettings(settingsChanged);return}}else await settingsStore.set(patch);
 if(form.isConnected)$('settings-status').textContent=settingsStore.sessionOnly?en.common.sessionSettings:en.settings.saved}catch(error){storageError(error)}}}
const setNote=(name:string)=>{const m=/^([A-G][♯♭]?)(\d+)$/.exec(name);$('tuner-note').innerHTML=m?views.escape(m[1])+'<sub>'+m[2]+'</sub>':views.escape(name)};
const setNeedle=(cents:number)=>$('tuner-needle').setAttribute('transform','rotate('+(Math.max(-50,Math.min(50,cents))/50*70).toFixed(1)+' 400 430)');
async function renderTuner(){const token=routeToken;$('tuner-view').innerHTML=views.tuner(settingsStore.value);if(!tuner){const module=await import('./tuner/tuner');if(token!==routeToken)return;tuner=new module.Tuner()}
 const showIdle=(text:string)=>{
  setNote('—');document.querySelectorAll('[data-reference]').forEach(b=>b.classList.remove('on'));
  $('tuner-string').textContent='Waiting for a note';
  $('tuner-offset').textContent='';
  $('tuner-frequency').textContent='';
  lastTunerAnnouncement='';
  $('tuner-direction').textContent=text;
  setNeedle(0);
  $('tuner-view').classList.remove('in-tune');
 };
 microphone.onState=state=>{
  if(currentRoute!=='tuner')return;
  $('microphone-status').textContent=en.tuner.permission[state];
  $('tuner-toggle').textContent=state==='listening'?en.tuner.stop:state==='denied'?en.tuner.again:en.tuner.start;
  $('tuner-toggle').toggleAttribute('disabled',state==='asking');
  if(state==='off'){showIdle('Turn on the microphone');$('tuner-announcement').textContent=''}
  else if(state==='listening')showIdle(en.tuner.listen);
 };
 tuner.onFailure=()=>{
  if(currentRoute==='tuner')$('microphone-status').textContent='Listening stopped because pitch detection failed. Try the microphone again.';
 };
 tuner.onPitch=result=>{
  if(currentRoute!=='tuner')return;
  const hz=result.frequency;
  if(!hz){
   showIdle(en.tuner.uncertain);
   if($('tuner-announcement').textContent!==en.tuner.uncertain)$('tuner-announcement').textContent=en.tuner.uncertain;
   return;
  }
  const {target,string,cents,matched}=tunerTarget(hz,settingsStore.value,select('tuner-mode').value);
  const name=midiLabel(target);
  const label=string===null?'Any note':en.tuner.string+' '+(6-string);
  const direction=matched?en.tuner.matched:cents<0?en.tuner.flat:en.tuner.sharp;
  setNote(name);document.querySelectorAll<HTMLElement>('[data-reference]').forEach(b=>b.classList.toggle('on',string!==null&&Number(b.dataset.reference)===string));
  $('tuner-string').textContent=label;
  $('tuner-offset').textContent=en.tuner.offset(cents);
  setNeedle(cents);
  $('tuner-direction').textContent=direction;
  $('tuner-view').classList.toggle('in-tune',matched);
  $('tuner-frequency').textContent=en.tuner.frequency(hz,result.confidence);
  const announcementKey=label+'|'+name+'|'+matched;
  if(lastTunerAnnouncement!==announcementKey){
   const reading=label+', '+name+'. '+direction.replace('✓ ','').replace(' · loosen','. Loosen').replace(' · tighten','. Tighten')+'. '+en.tuner.offset(cents)+'.';
   if($('tuner-announcement').textContent!==reading)$('tuner-announcement').textContent=reading;
   lastTunerAnnouncement=announcementKey;
  }
 };
 input('tuner-auto').onchange=()=>{select('tuner-mode').value=input('tuner-auto').checked?'auto':'chromatic'};select('tuner-mode').onchange=()=>{input('tuner-auto').checked=select('tuner-mode').value==='auto'};
 $('tuner-toggle').onclick=()=>{if(microphone.state==='listening'){tuner!.stop();return}audioRuntime.stop();void tuner!.start().catch(error=>{console.warn(error);if(token===routeToken&&microphone.state==='off')$('microphone-status').textContent=en.tuner.permission.error})};
 if(new URLSearchParams(location.search).has('diagnostics')){$('tuner-diagnostics').insertAdjacentHTML('beforeend',` <button id="tuner-generated">${en.tuner.test}</button>`);$('tuner-generated').onclick=()=>{audioRuntime.stop();void tuner!.test(midiFrequency(soundingTuning(settingsStore.value)[0]+1,settingsStore.value.referenceA)).then(started=>{if(started&&token===routeToken)$('microphone-status').textContent=en.tuner.testStatus}).catch(error=>{console.warn(error);notice(en.common.error)})}}
 document.querySelectorAll<HTMLButtonElement>('[data-reference]').forEach(button=>button.onclick=()=>{tuner!.stop();const s=settingsStore.value;audioRuntime.tone(midiFrequency(soundingTuning(s)[Number(button.dataset.reference)],s.referenceA))});
}
async function renderMetro(){const token=routeToken;const saved=settingsStore.sessionOnly?undefined:await getRecord<Partial<MetronomeConfig>>('meta','metronome').catch(error=>{storageError(error);return undefined});if(token!==routeToken)return;metroConfig=normalizeMetronome(saved||metroConfig);$('metro-view').innerHTML=views.metro(metroConfig);if(!metro){const module=await import('./metronome/metronome');if(token!==routeToken)return;metro=new module.Metronome()}
 const write=()=>{if(!settingsStore.sessionOnly)void putRecord('meta','metronome',metroConfig).catch(storageError)};
 const beatLights=$('metro-beats');wireChips($('metro-view'));
 const setToggle=(playing:boolean)=>{$('metro-toggle').dataset.state=playing?'playing':'stopped';$('metro-toggle-text').textContent=playing?en.metro.stop:en.metro.start};
 $('metro-accents-toggle').onclick=()=>{const panel=$('metro-accent-panel');panel.hidden=!panel.hidden;$('metro-accents-toggle').setAttribute('aria-expanded',String(!panel.hidden))};
 const updateTempoUnit=()=>{
  const compound=metroConfig.meter==='6/8'||metroConfig.meter==='12/8';
  $('metro-beat-unit').textContent=compound?'♩. =':'BPM';
  input('metro-bpm').setAttribute('aria-label',compound?'Dotted quarters per minute':en.metro.bpm);
 };
 updateTempoUnit();
 const configure=()=>{metroConfig=normalizeMetronome({...metroConfig,bpm:Number(input('metro-bpm').value),meter:select('metro-meter').value as MetronomeConfig['meter'],subdivision:Number(select('metro-subdivision').value),sound:select('metro-sound').value as MetronomeConfig['sound'],volume:Number(input('metro-volume').value)/100,trainer:input('metro-trainer').checked,increment:Number(input('metro-increment').value),barsPerStep:Number(input('metro-bars').value),target:Number(input('metro-target').value)});input('metro-bpm').value=String(metroConfig.bpm);input('metro-target').value=String(metroConfig.target);$('metro-tempo-explanation').textContent=metroConfig.meter==='6/8'||metroConfig.meter==='12/8'?en.metro.compound(metroConfig.bpm):metroConfig.meter==='7/8'?en.metro.seven:en.metro.simple;write();if(metro!.playing)void metro!.start(metroConfig).catch(storageError)};
 metro.onTick=(tick:Tick)=>{if(currentRoute!=='metronome')return;beatLights.querySelectorAll('[data-beat-light]').forEach((element,i)=>element.classList.toggle('lit',i===tick.beat));if(tick.part===0){const current=en.metro.bar(tick.bar+1,tick.bpm);if($('metro-current').textContent!==current)$('metro-current').textContent=current;if(document.activeElement!==input('metro-bpm'))input('metro-bpm').value=String(tick.bpm);metroConfig.bpm=tick.bpm}};
 $('metro-toggle').onclick=()=>{if(metro!.playing){metro!.stop();beatLights.querySelector('.lit')?.classList.remove('lit');setToggle(false);$('metro-current').textContent=en.metro.stopped;write()}else{audioRuntime.stop();void metro!.start(metroConfig).then(started=>{if(started&&token===routeToken)setToggle(true)}).catch(error=>{console.warn(error);notice(en.common.error)})}};
 $('metro-tap').onclick=()=>{const now=performance.now();if(now-(taps.at(-1)||0)>2200)taps=[];taps.push(now);taps=taps.slice(-7);const bpm=tappedBpm(taps);if(bpm){input('metro-bpm').value=String(bpm);configure()}};
 for(const id of ['metro-bpm','metro-subdivision','metro-sound','metro-trainer','metro-increment','metro-bars','metro-target'])$(id).onchange=configure;
 const changeTempo=(bpm:number)=>{
  input('metro-bpm').value=String(Math.max(30,Math.min(260,bpm)));
  configure();
  if(!metro!.playing)$('metro-current').textContent=input('metro-bpm').value+' BPM · ready';
 };
 $('metro-view').querySelectorAll<HTMLButtonElement>('[data-tempo]').forEach(button=>{
  button.onclick=()=>changeTempo(Number(button.dataset.tempo));
 });
 for(const [id,delta] of [['metro-slower',-1],['metro-faster',1]] as const){
  const button=$<HTMLButtonElement>(id);
  let hold:ReturnType<typeof setTimeout>|undefined;
  let repeated=false;
  const nudge=()=>changeTempo(Number(input('metro-bpm').value)+delta);
  const release=()=>{clearTimeout(hold);hold=undefined};
  const repeat=()=>{
   if(token!==routeToken)return;
   repeated=true;
   nudge();
   hold=setTimeout(repeat,110);
  };
  button.onpointerdown=event=>{
   if(event.button!==0)return;
   repeated=false;
   button.setPointerCapture(event.pointerId);
   hold=setTimeout(repeat,360);
  };
  button.onpointerup=release;
  button.onpointercancel=release;
  button.onlostpointercapture=release;
  button.onclick=event=>{if(!repeated||event.detail===0)nudge();repeated=false};
 }
 select('metro-meter').onchange=()=>{
  metroConfig=normalizeMetronome({...metroConfig,meter:select('metro-meter').value as MetronomeConfig['meter'],subdivision:undefined,accents:undefined});
  select('metro-subdivision').value=String(metroConfig.subdivision);
  beatLights.innerHTML=views.metroLights(metroConfig);
  beatLights.style.setProperty('--beats',String(METERS[metroConfig.meter]));
  updateTempoUnit();
  $('metro-accents').innerHTML=views.metroAccents(metroConfig);
  configure();
 };
 input('metro-volume').oninput=()=>{metroConfig.volume=Number(input('metro-volume').value)/100;metro!.volume(metroConfig.volume);write()};
 $('metro-accents').onclick=event=>{
  const button=(event.target as Element).closest<HTMLButtonElement>('[data-accent]');
  if(!button)return;
  const index=Number(button.dataset.accent);
  const accented=metroConfig.accents[index]=!metroConfig.accents[index];
  button.setAttribute('aria-pressed',String(accented));
  button.classList.toggle('active',accented);
  button.textContent=String(index+1)+(accented?' ●':'');
  beatLights.children[index]?.classList.toggle('accented',accented);
  configure();
 };
}
async function renderUsage(){try{const audio=await audioUsage(),estimate=await navigator.storage?.estimate?.();$('storage-estimate').textContent=estimate?en.backup.space((estimate.usage||0)/1048576,estimate.quota?estimate.quota/1048576:null,audio/1048576):en.backup.unavailable;$('storage-warning').hidden=!estimate?.quota||(estimate.usage||0)/estimate.quota<.8;const bar=document.getElementById('storage-bar');if(bar&&estimate?.quota)bar.style.width=Math.max(1,Math.min(100,(estimate.usage||0)/estimate.quota*100))+'%'}catch{$('storage-estimate').textContent=en.backup.unavailable}}
async function renderBackup(){$('backup-view').innerHTML=views.backup();await renderSongs('backup-songs',true);await renderUsage();let pending:Backup|undefined;
 const undo=$<HTMLButtonElement>('backup-undo');
 const recovery=$('backup-recovery');
 recovery.hidden=!(await canUndoReplace().catch(()=>false));
 let fileRevision=0;
 let restoring=false;
 const mode=()=>document.querySelector<HTMLInputElement>('input[name="import-mode"]:checked')?.value==='replace'?'replace':'merge';
 const updatePreview=async(backup:Backup)=>{
  const selectedMode=mode();
  const counts=await previewBackup(backup,selectedMode);
  if(pending===backup&&mode()===selectedMode)$('import-summary').textContent=en.backup.restorePreview(counts.current,counts.incoming,counts.audio,selectedMode==='replace');
  return counts;
 };
 const applyRestoredLibrary=async(clearSong:boolean)=>{
  if(clearSong){
   learnModule?.clearLoadedSong();
   metroConfig=normalizeMetronome(DEFAULT_METRONOME);
  }
  if(clearSong||!learnModule?.hasLoadedSong())await settingsStore.init();
  await renderSongs('backup-songs',true);
  await renderUsage();
  recovery.hidden=!(await canUndoReplace());
 };
 $('backup-download').onclick=async()=>{try{$('backup-status').textContent=en.backup.working;const data=await exportBackup(input('backup-audio').checked);const blob=new Blob([JSON.stringify(data)],{type:'application/json'});if(blob.size>200*1048576)throw new Error(en.backup.tooLarge);const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=`${en.brand.name}-backup-${new Date().toISOString().slice(0,10)}.json`;link.click();setTimeout(()=>URL.revokeObjectURL(url),10000);$('backup-status').textContent=en.backup.ready}catch(error){$('backup-status').textContent=error instanceof Error?error.message:en.common.error}};
 input('backup-file').onchange=async()=>{
  const revision=++fileRevision;
  pending=undefined;
  $('import-preview').hidden=true;
  const file=input('backup-file').files?.[0];
  if(!file)return;
  try{
   if(file.size>200*1048576)throw new Error(en.backup.tooLarge);
   const backup=await readBackup(file);
   if(revision!==fileRevision)return;
   pending=backup;
   await updatePreview(backup);
   if(revision!==fileRevision)return;
   $('import-preview').hidden=false;
   $('backup-status').textContent='';
  }catch{
   if(revision!==fileRevision)return;
   pending=undefined;
   $('backup-status').textContent=en.backup.invalid;
  }
 };
 document.querySelectorAll<HTMLInputElement>('input[name="import-mode"]').forEach(radio=>{
  radio.onchange=()=>{if(pending)void updatePreview(pending).catch(storageError)};
 });
 $('backup-cancel').onclick=()=>{fileRevision++;pending=undefined;$('import-preview').hidden=true;input('backup-file').value=''};
 $('backup-confirm').onclick=async()=>{
  const backup=pending;
  const selectedMode=mode();
  if(!backup||restoring)return;
  restoring=true;
  try{
   const counts=await updatePreview(backup);
   if(pending!==backup||mode()!==selectedMode)return;
   if(selectedMode==='replace'&&!confirm(en.backup.replaceConfirm(counts.current,counts.incoming)))return;
   audioRuntime.stop();
   await learnModule?.prepareForImport();
   await settingsStore.flush();
   $('backup-status').textContent=en.backup.working;
   await importBackup(backup,selectedMode,counts);
   if(pending===backup){pending=undefined;$('import-preview').hidden=true;input('backup-file').value=''}
   await applyRestoredLibrary(selectedMode==='replace');
   $('backup-status').textContent=en.backup.restored;
  }catch(error){$('backup-status').textContent=error instanceof Error?error.message:en.common.error}
  finally{restoring=false}
 };
 undo.onclick=async()=>{
  if(restoring)return;
  restoring=true;
  try{
   audioRuntime.stop();
   await learnModule?.prepareForImport();
   await settingsStore.flush();
   if(await undoReplace()){
    await applyRestoredLibrary(true);
    if(pending)await updatePreview(pending);
    $('backup-status').textContent=en.backup.undone;
   }else recovery.hidden=true;
  }catch(error){storageError(error)}
  finally{restoring=false}
 };
 $('storage-persist').onclick=async()=>{try{$('backup-status').textContent=await navigator.storage?.persist?.()?en.backup.persistYes:en.backup.persistNo}catch{$('backup-status').textContent=en.backup.persistNo}};
}
let routeDepth=0;
async function route(){const token=++routeToken;back.clear();
 // Number each screen visited, so the back arrow knows whether there is a screen to go back to.
 const state=history.state as {fretsyncDepth?:number}|null;
 if(typeof state?.fretsyncDepth==='number')routeDepth=state.fretsyncDepth;else{routeDepth=routeToken>1?routeDepth+1:0;history.replaceState({...(state??{}),fretsyncDepth:routeDepth},'')}
const wanted=location.hash.slice(1);currentRoute=['home','learn','tuner','metronome','settings','backup','privacy','theory','memory','jam'].includes(wanted)?wanted:'home';app.firstElementChild!.setAttribute('data-route',currentRoute);$('header-title').textContent=views.routeTitle[currentRoute];setDrawer(false,false);audioRuntime.stop();disposePractice?.();disposePractice=undefined;window.dispatchEvent(new Event('fretsync:leave-song'));const ids:Record<string,string>={home:'home-view',learn:'song',tuner:'tuner-view',metronome:'metro-view',settings:'settings-view',backup:'backup-view',privacy:'privacy-view',theory:'theory-view',memory:'memory-view',jam:'jam-view'};for(const [key,id] of Object.entries(ids))$(id).hidden=key!==currentRoute;document.querySelectorAll<HTMLAnchorElement>('a[data-route]').forEach(a=>{if(a.dataset.route===currentRoute)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});document.title=`${en.brand.name} · ${en.nav[currentRoute as keyof typeof en.nav]}`;notice('');
 try{if(currentRoute==='home')renderHome();else if(currentRoute==='learn')await ensureLearn();else if(currentRoute==='settings')renderSettings();else if(currentRoute==='tuner')await renderTuner();else if(currentRoute==='metronome')await renderMetro();else if(currentRoute==='backup')await renderBackup();else if(currentRoute==='theory'){const module=await import('./theory/explorer');if(token===routeToken)disposePractice=module.mountTheory($('theory-view'))}else if(currentRoute==='memory'){const module=await import('./memory/view');if(token===routeToken)disposePractice=module.mountMemory($('memory-view'))}else if(currentRoute==='jam'){const module=await import('./jam/view');if(token===routeToken)disposePractice=module.mountJam($('jam-view'))}else $('privacy-view').innerHTML=views.privacy();if(token===routeToken){header();$('workspace').focus({preventScroll:true});window.scrollTo(0,0)}}catch(error){storageError(error)}
}
window.addEventListener('fretsync:active-song',()=>{
 if(currentRoute==='settings'&&settingsSongHash!==(learnModule?.activeSong()?.hash??''))renderSettings(settingsChanged);
});
window.addEventListener('fretsync:notice',event=>notice((event as CustomEvent<string>).detail));
window.addEventListener('hashchange',()=>void route());
/** The tablet's back arrow (asked by MainActivity): true when the app went back a step, false on Home to leave the app. */
(window as unknown as {fretsyncBack:()=>boolean}).fretsyncBack=()=>{
 if(!drawer.hidden){setDrawer(false);return true}
 if(closeTopPanel())return true;
 if(back.runHook())return true;
 if(back.depth){audioRuntime.stop();back.pop();return true}
 if(routeDepth>0){history.back();return true}
 if(currentRoute!=='home'){history.replaceState({fretsyncDepth:0},'','#home');void route();return true}
 return false;
};
window.addEventListener('fretsync:library',()=>{if(currentRoute==='home')void renderSongs('home-songs')});settingsStore.subscribe(header);window.addEventListener('pagehide',()=>audioRuntime.stop());
await settingsStore.init();
await route();if(!settingsStore.value.onboarded)showWelcome();void offline.start();
if(new URLSearchParams(location.search).has('diagnostics')){const output=document.createElement('output');output.id='app-diagnostics';output.className='diagnostics';output.textContent=`${en.common.boot(performance.now())} · ${navigator.userAgent}`;document.querySelector('.studio-footer')?.append(output)}


// Night / Day: the choice is applied before first paint by index.html; this keeps the switch in step and saves it.
{
 const root=document.documentElement,btn=document.getElementById('theme-toggle');
 if(root.dataset.theme!=='day'&&root.dataset.theme!=='night'){
  try{root.dataset.theme=localStorage.getItem('fretsync-theme')==='day'?'day':'night'}catch{root.dataset.theme='night'}
 }
 const sync=()=>{const day=root.dataset.theme==='day';btn?.setAttribute('aria-pressed',String(day));btn?.setAttribute('aria-label',day?'Night mode':'Day mode');
  document.querySelector('meta[name=theme-color]')?.setAttribute('content',day?'#F0F5FC':'#050816')};
 sync();
 btn?.addEventListener('click',()=>{root.dataset.theme=root.dataset.theme==='day'?'night':'day';try{localStorage.setItem('fretsync-theme',root.dataset.theme)}catch{}
  sync();window.dispatchEvent(new CustomEvent('fretsync-theme'));window.dispatchEvent(new Event('resize'))});
}
