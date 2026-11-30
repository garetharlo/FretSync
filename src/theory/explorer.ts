import {back} from '../app/back';
import {theoryCopy as t} from '../content/theory-en';
import {selectableRoots,SCALES,CHORDS,notes,neckNotes,threePerString,cagedZone,keyChords,reverseChords,pitchClass,mod,type NeckNote} from './music';
import {voicings,isChordRoot,type Voicing} from './voicings';
import {ExplorerNeck} from './neck';
import {ExercisePlayer,type SoundEvent} from './player';
import {settingsStore} from '../app/settingsStore';
import {soundingTuning,openTuning,type AppSettings} from '../app/settings';
import {escape as esc} from '../app/views';
import {mountExplorePractice} from './practiceView';
import {beginnerChords,type BeginnerChord} from './technique';

type Mode=keyof typeof t.tabs;
type ChordKind=keyof typeof t.chords;
const roots=['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'];
const popular={major:'Major',minor:'Minor',dominant7:'7',minor7:'m7',major7:'maj7',sus2:'sus2',sus4:'sus4',add9:'add9'};
const ordinal=(n:string)=>n+(n==='1'?'st':n==='2'||n==='9'?(n==='2'?'nd':'th'):n==='3'?'rd':'th');
const degreeWord=(label:string,kind:string)=>{
 const acc=label.match(/^[♭♯b#]*/)![0],num=label.slice(acc.length);
 if(num==='1')return 'root';
 if(num==='3')return (acc?'minor':kind.startsWith('minor')||kind.includes('iminished')?'minor':'major')+' 3rd';
 return (acc.startsWith('♭')||acc.startsWith('b')?'flat ':acc?'sharp ':'')+ordinal(num);
};
function shortCaption(shape:Voicing,capo:number){
 const pressed=shape.frets.filter(f=>f>0),low=pressed.length?Math.min(...pressed)+capo:0;
 if(shape.group==='small')return 'Small';
 if(shape.barres.length&&low>1)return 'Barre '+low;
 return shape.frets.includes(0)&&low<=4?'Open':'Fret '+low;
}
const patterns=['C','A','G','E','D'];
const PROGRESSIONS=[[0,3,4,0],[0,4,5,3],[1,4,0],[0,0,0,0,3,3,0,0,4,3,0,4]];
const chordSymbol=(root:string,quality:string)=>root+(quality==='minor'?'m':quality==='diminished'?'°':'');
const shortQuality=(quality:string)=>quality==='major'?'Major':quality==='minor'?'Minor':'Dim';
const options=(values:Record<string,string>)=>Object.entries(values).map(([key,label])=>'<option value="'+esc(key)+'">'+esc(label)+'</option>').join('');
const rootButtons=roots.map(root=>'<button type="button" data-root="'+root+'">'+root+'</button>').join('');
const kindButtons=Object.entries(popular).map(([kind,label])=>'<button type="button" data-kind="'+kind+'" aria-label="'+t.chords[kind as ChordKind]+'">'+label+'</button>').join('');

function chordCard(shape:Voicing,index:number,active:boolean,settings:AppSettings,tuning:number[],root:string,kind:ChordKind,hero=false){
 const pressed=shape.frets.filter(f=>f>0);
 const low=pressed.some(f=>f>4)?Math.min(...pressed):1;
 const capo=settings.absoluteFrets?settings.capo:0;
 const rows=[5,4,3,2,1,0].map(string=>({fret:shape.frets[string],string,finger:shape.fingers[string]}));
 const bass=shape.rootPosition?'':notes(root,CHORDS[kind]).find(n=>n.pc===mod(shape.bassMidi))?.name;
 const played=shape.frets.flatMap((f,string)=>f>=0?[6-string]:[]);
 const label=shape.group==='small'?(played.join(',')==='3,2,1'?t.smallTop:t.smallStrings(played)):t.voicingGroups[shape.group];
 const name=label+(bass?' · '+bass+' in the bass':'');
 const fingering=shape.frets.map((fret,string)=>'string '+(6-string)+', '+
  (fret<0?'muted':fret===0?'open':'fret '+(fret+capo)+', finger '+shape.fingers[string])).join('; ');
 const barreSpeech=shape.barres.map(b=>'Barre with finger '+b.finger+' at fret '+(b.fret+capo)+' across strings '+(6-b.from)+' to '+(6-b.to)).join('; ');
 const colPos=(fret:number)=>{const c=fret-low+.5;return settings.leftHanded?4-c:c};
 const barres=shape.barres.map(barre=>{
  const top=5-barre.to+.5;
  const span=barre.to-barre.from;
  return '<em class="chord-barre" style="--col:'+colPos(barre.fret)+';--top:'+top+';--span:'+span+'"></em>';
 }).join('');
 const fretNums=Array.from({length:4},(_,i)=>low+capo+i);
 if(settings.leftHanded)fretNums.reverse();
 const caption=hero?'':shortCaption(shape,capo);
 const nutHtml=rows.map(({fret,string})=>{
  const isRoot=fret===0&&isChordRoot(tuning[string],0,root);
  const cls=fret<0?'is-mute':fret===0?(isRoot?'is-open is-root':'is-open'):'';
  const midi=fret===0?' data-midi="'+(tuning[string])+'"':'';
  return '<i'+(cls?' class="'+cls+'"':'')+midi+'>'+(fret<0?'×':fret===0?'O':'')+'</i>';
 }).join('');
 const gridHtml=rows.map(({fret,finger,string})=>{
  if(fret<=0)return '<i></i>';
  const isRoot=isChordRoot(tuning[string],fret,root);
  return '<i><b'+(isRoot?' class="is-root"':'')+' style="--col:'+colPos(fret)+'" data-midi="'+(tuning[string]+fret)+'">'+finger+'</b></i>';
 }).join('');
 const fretsHtml=hero
  ?'<span class="chord-frets" aria-hidden="true">'+fretNums.map(n=>'<span>'+n+'</span>').join('')+'</span>'
  :(low+capo>1?'<span class="chord-fret-badge" aria-hidden="true">Fr '+(low+capo)+'</span>':'');
 return `<${hero?'div class="chord-card chord-hero'+(settings.leftHanded?' left-handed':'')+'" aria-hidden="true"':'button class="chord-card'+(settings.leftHanded?' left-handed':'')+'" data-chord-shape="'+index+'" aria-pressed="'+active+'" aria-label="'+esc([name,fingering,barreSpeech].filter(Boolean).join('. '))+'"'}>
  <span class="chord-neck" aria-hidden="true">
   <span class="chord-nut">${nutHtml}</span>
   <span class="chord-grid ${low===1?'at-nut':''}">${barres}${gridHtml}</span>
  </span>${fretsHtml}${hero?'':'<span class="chord-caption">'+esc(caption)+'</span>'}
 </${hero?'div':'button'}>`;
}

export function mountTheory(host:HTMLElement){
 const defaultPattern=()=>matchMedia('(max-width:950px)').matches?'position':'all';
 let mode:Mode='scales',root='C',keyRoot='C',scale='major',chord:ChordKind='major',pattern=defaultPattern(),choice=0;
 let bpm=90,loop=false,degrees=false,minor=false,progression=0,startFret=3,selectedKeyChord=0;
 let destroyed=false,frame=0,wasPlaying=false;
 let current:NeckNote[]=[],reversePitches:NeckNote[]=[],selected:NeckNote[]=[],shapes:Voicing[]=[];
 let fretWindow:[number,number]|undefined;
 let progPlay:{indices:number[];stepSec:number;loop:boolean}|undefined;
 let lastProgStep=-1;
 const player=new ExercisePlayer();
 host.innerHTML=`
 <h1 class="sr-only">Explore</h1>
 <nav class="theory-tabs" aria-label="Explore modes">${Object.entries(t.tabs).map(([key,label])=>'<button data-theory-tab="'+key+'">'+label+'</button>').join('')}</nav>
 <section id="explore-workbench" class="surface theory-workbench">
  <div id="theory-selectors" class="theory-selectors">
   <label><span>Root</span><select id="theory-root" aria-label="${t.root}"></select></label>
   <label id="theory-kind-field"><span id="theory-kind-label"></span><select id="theory-kind" aria-labelledby="theory-kind-label"></select></label>
   <label id="theory-pattern-field"><span>Pattern</span><select id="theory-pattern" aria-label="${t.pattern}"></select></label>
   <label id="theory-key-field" class="check-row"><input id="theory-minor" type="checkbox">${t.minor}</label>
   <button id="theory-whole-toggle" hidden>Whole neck</button>
  </div>
  <div id="chord-controls" hidden>
   <div id="chord-roots" aria-label="Chord roots" class="chord-roots">${rootButtons}</div>
   <div class="chord-types" aria-label="Chord types"><div id="chord-types">${kindButtons}</div>
    <details id="chord-more"><summary>More</summary><label>${t.chord}<select id="theory-more">${options(t.chords)}</select></label></details>
   </div>
   <div class="chord-notes" aria-label="Notes in this chord"><span id="chord-note-names"></span><small id="chord-note-words"></small></div>
  </div>
  <h2 id="theory-name"></h2>
  <div class="theory-instrument">
   <div class="theory-diagram">
    <div id="chord-boxes" class="chord-boxes" aria-label="Chord shapes" hidden></div>
    <div id="theory-neck-scroll" class="neck-scroll"><canvas id="theory-neck" aria-label="${t.notes}"></canvas></div>
    <div id="theory-keys" hidden>
     <div id="key-family" class="key-family"></div>
     <div class="key-progression-box">
      <label class="key-prog-select"><span>Progression</span><select id="theory-progression"></select></label>
      <div id="key-progression-strip" class="key-progression-strip" aria-label="Selected progression chords"></div>
     </div>
     <div id="key-voicing" class="key-voicing" aria-live="polite"></div>
    </div>
   </div>
   <div class="theory-play">
    <button id="exercise-play" class="primary"></button><button id="chord-changes" hidden>Practise changes</button><output id="exercise-status" role="status">${t.ready}</output>
   </div>
  </div>
 </section>
 <details id="theory-practice" class="surface tool-details"><summary>Practice settings</summary>
  <label>${t.bpm}<input id="theory-bpm" type="number" min="30" max="260" value="90"></label>
  <label class="check-row"><input type="checkbox" id="theory-loop">${t.loop}</label>
  <label id="theory-degree-field" class="check-row"><input type="checkbox" id="theory-degrees">${t.labels}</label>
  <label id="theory-three-field">${t.startFret}<input id="three-start" type="number" min="0" max="22" value="3"></label>
  <button id="exercise-pluck">${t.pluck}</button>
 </details>
 <details id="theory-accessible" class="surface tool-details"><summary>${t.notes}</summary><p id="theory-tone-list"></p><div id="theory-note-list" class="note-buttons"></div></details>
 <details id="theory-reverse" class="surface tool-details"><summary>${t.reverse}</summary>
  <p>${t.reverseHelp}</p><label class="check-row"><input id="reverse-neck" type="checkbox">${t.reverseNeck}</label>
  <div id="reverse-canvas-scroll" class="neck-scroll" hidden><canvas id="reverse-canvas" aria-label="Select notes on the neck"></canvas></div>
  <p id="reverse-selection" role="status">${t.selected}</p><div id="reverse-buttons" class="note-buttons"></div>
  <div class="theory-inline-actions"><button id="reverse-find">${t.find}</button><button id="reverse-clear">${t.clear}</button></div>
  <div id="reverse-results" role="status"></div>
 </details>
 <details id="theory-parent" class="surface tool-details"><summary>${t.parent}</summary>
  <p>${t.parentHelp}</p><label>${t.parent}<select id="parent-scale">${options(t.scales)}</select></label><p id="parent-result"></p>
  <div class="theory-inline-actions"><button id="show-parent">${t.tabs.scales}</button><button id="show-chord">${t.showChord}</button></div>
 </details>
 <details id="theory-circle" class="surface tool-details"><summary>${t.circle}</summary><p>${t.circleHelp}</p>
  <div class="fifths-circle">${['C','G','D','A','E','B','F♯','D♭','A♭','E♭','B♭','F'].map((key,i)=>'<button data-key="'+key+'" style="--i:'+i+'">'+key+'</button>').join('')}</div>
 </details>
 <details id="explore-help" class="surface tool-details"><summary>How this works</summary><p id="theory-help"></p></details>
 <div id="explore-practice" class="lead-practice" hidden></div>`;
 const $=<T extends HTMLElement=HTMLElement>(id:string)=>host.querySelector<T>('#'+id)!;
 const select=(id:string)=>$<HTMLSelectElement>(id);
 const input=(id:string)=>$<HTMLInputElement>(id);
 const toggle=(id:string,show:boolean)=>{$(id).hidden=!show};
 const neck=new ExplorerNeck($<HTMLCanvasElement>('theory-neck'),note=>playNote(note));
 const reverseNeck=new ExplorerNeck($<HTMLCanvasElement>('reverse-canvas'),note=>chooseReverse(note));
 const playButton=$<HTMLButtonElement>('exercise-play');
 const shapeStrip=$('chord-boxes');
 const family=$('key-family');
 const practice=mountExplorePractice($('explore-practice'),next=>{mode=next;render()},()=>remember());
 /** Remember the page being left, for the tablet's back arrow. */
 function remember(){
  const was={mode,pattern,choice,scale,practice:practice.snapshot()};
  back.push(()=>{practice.restore(was.practice);mode=was.mode;pattern=was.pattern;choice=was.choice;scale=was.scale;render()});
 }
 const formula=()=>mode==='scales'?SCALES[scale]:CHORDS[chord];
 const playLabel=()=>mode==='keys'?'Play progression':mode==='chords'?'Play chord':mode==='scales'?'Play scale':'Play arpeggio';
 const orderedNotes=()=>{
  if(mode==='chords')return current;
  const ordered=[...current].sort((a,b)=>a.midi-b.midi).filter((n,i,a)=>i===0||n.midi!==a[i-1].midi);
  if(mode!=='arpeggios'||pattern.startsWith('caged'))return ordered;
  const firstRoot=ordered.findIndex(note=>note.root);
  return firstRoot<0?[]:ordered.slice(firstRoot);
 };
 const idle=()=>mode==='keys'||orderedNotes().length?t.ready:mode==='chords'?t.empty:t.windowEmpty;
 function updatePlaying(){
  playButton.textContent=player.playing?'Stop':playLabel();playButton.dataset.state=player.playing?'stop':'play';
  if(player.playing!==wasPlaying){
   $('exercise-status').textContent=player.playing?mode==='keys'?'Playing progression':t.status:idle();
   wasPlaying=player.playing;
  }
 }
 function clearProgressionHighlight(){
  progPlay=undefined;
  lastProgStep=-1;
  $('key-progression-strip').querySelectorAll<HTMLElement>('[data-prog-step]').forEach(el=>el.classList.remove('is-active'));
  family.querySelectorAll<HTMLElement>('[data-key-chord]').forEach(el=>el.classList.remove('is-playing'));
 }
 function stop(){clearProgressionHighlight();player.stop();updatePlaying()}
 async function sound(events:SoundEvent[],duration:number,repeat=loop){
  stop();
  try{await player.play(events,duration,settingsStore.value.referenceA,repeat);if(!destroyed)updatePlaying()}
  catch{if(!destroyed)$('exercise-status').textContent=t.audioError}
 }
 function keyChordVoicing(c:{root:string;quality:string}){
  const settings=settingsStore.value,tuning=soundingTuning(settings);
  const shape=voicings(tuning,settings.capo,c.root,CHORDS[c.quality],1)[0];
  return {settings,tuning,shape};
 }
 function keyChordEvents(c:{root:string;quality:string},startAt:number,duration:number){
  const {tuning,shape}=keyChordVoicing(c);
  if(shape){
   const midis=shape.frets.flatMap((f,s)=>f>=0?[tuning[s]+f]:[]);
   return midis.map((midi,k)=>({midi,at:startAt+k*.035,duration}));
  }
  return notes(c.root,CHORDS[c.quality]).map((n,k)=>({midi:48+n.pc,at:startAt+k*.035,duration}));
 }
 function renderKeyVoicing(degreeIndex:number){
  const accords=keyChords(keyRoot,minor);
  const c=accords[degreeIndex]??accords[0];
  const {settings,tuning,shape}=keyChordVoicing(c);
  const capo=settings.absoluteFrets?settings.capo:0;
  const hostBox=$('key-voicing');
  if(!shape){
   hostBox.innerHTML=`<div class="key-voicing-head"><h3><span>${esc(c.roman)}</span> · ${esc(c.root)} ${esc(t.chords[c.quality as ChordKind].toLowerCase())}</h3></div><p>${t.empty}</p>`;
   return;
  }
  const fretsLabel=shape.frets.map(f=>f<0?'x':String(f)).join(' ');
  hostBox.innerHTML=`<div class="key-voicing-head">
   <h3><span class="key-voicing-roman">${esc(c.roman)}</span> ${esc(c.root)} ${esc(t.chords[c.quality as ChordKind].toLowerCase())} <small>${esc(shortCaption(shape,capo))} · ${fretsLabel}</small></h3>
   <button type="button" class="key-open-chords" data-open-chord="${degreeIndex}">All shapes</button>
  </div>${chordCard(shape,0,true,settings,tuning,c.root,c.quality as ChordKind,true)}`;
 }
 function renderProgressionStrip(){
  const accords=keyChords(keyRoot,minor);
  const indices=PROGRESSIONS[progression]??PROGRESSIONS[0];
  const compact=indices.length>6;
  const strip=$('key-progression-strip');
  strip.classList.toggle('is-compact',compact);
  strip.innerHTML=indices.map((deg,i)=>{
   const c=accords[deg];
   const sym=chordSymbol(c.root,c.quality);
   return (i>0?'<span class="prog-arrow" aria-hidden="true">→</span>':'')+
    `<button type="button" class="prog-step" data-prog-step="${i}" data-degree="${deg}" aria-label="${esc(c.roman+' '+c.root+' '+t.chords[c.quality as ChordKind])}"><strong>${esc(sym)}</strong><small>${esc(c.roman)}</small></button>`;
  }).join('');
 }
 function selectKeyChord(degreeIndex:number,playChord=true){
  selectedKeyChord=degreeIndex;
  stop();
  togglePress('[data-key-chord]',button=>Number(button.dataset.keyChord)===selectedKeyChord);
  renderKeyVoicing(selectedKeyChord);
  if(playChord){
   const c=keyChords(keyRoot,minor)[selectedKeyChord];
   if(c){
    const evs=keyChordEvents(c,0,1.6);
    void sound(evs,1.8,false);
   }
  }
 }
 function playNote(n:NeckNote){void sound([{midi:n.midi,at:0,duration:1}],1.1,false)}
 function chooseReverse(n:NeckNote){
  const same=(other:NeckNote)=>other.string===n.string&&other.fret===n.fret;
  selected=selected.some(same)?selected.filter(p=>!same(p)):[...selected,n];
  $('reverse-selection').textContent=selected.length?selected.map(p=>p.name).join(' · '):t.selected;
  playNote(n);
 }
 function updateParent(){
  const scale=notes(root,SCALES[select('parent-scale').value]).map(n=>n.pc);
  const tones=notes(root,CHORDS[chord]);
  $('parent-result').textContent=t.connection+' · '+tones.filter(n=>scale.includes(n.pc)).map(n=>n.name).join(', ')+
   ' · '+t.outside+' · '+tones.filter(n=>!scale.includes(n.pc)).map(n=>n.name).join(', ');
 }
 function togglePress(selector:string,active:(btn:HTMLButtonElement)=>boolean){
  host.querySelectorAll<HTMLButtonElement>(selector).forEach(button=>button.setAttribute('aria-pressed',String(active(button))));
 }
 function populate(id:string,values:Record<string,string>,chosen:string){
  const element=select(id),markup=options(values);
  if(element.dataset.options!==markup){element.innerHTML=markup;element.dataset.options=markup}
  element.value=chosen;
 }
 function draw(){
  frame=0;
  if(destroyed)return;
  const active=player.active();
  if(mode==='scales'||mode==='arpeggios')neck.set(current,settingsStore.value,degrees,active,fretWindow);
  if(mode==='chords'){
   shapeStrip.querySelectorAll<HTMLElement>('[data-midi]').forEach(dot=>dot.classList.toggle('sounding',active.includes(Number(dot.dataset.midi))));
   if(input('reverse-neck').checked&&!$('theory-reverse').hidden&&$<HTMLDetailsElement>('theory-reverse').open){
    reverseNeck.set(reversePitches,settingsStore.value,false,[...active,...selected.map(n=>n.midi)]);
   }
  }
  if(mode==='keys'){
   if(player.playing&&progPlay){
    const elapsed=player.elapsed;
    if(elapsed>=0){
     const total=progPlay.indices.length*progPlay.stepSec;
     const pos=progPlay.loop?elapsed%total:Math.min(total-.001,elapsed);
     const step=Math.max(0,Math.min(progPlay.indices.length-1,Math.floor(pos/progPlay.stepSec)));
     if(step!==lastProgStep){
      lastProgStep=step;
      const deg=progPlay.indices[step];
      $('key-progression-strip').querySelectorAll<HTMLElement>('[data-prog-step]').forEach(el=>el.classList.toggle('is-active',Number(el.dataset.progStep)===step));
      family.querySelectorAll<HTMLElement>('[data-key-chord]').forEach(el=>el.classList.toggle('is-playing',Number(el.dataset.keyChord)===deg));
      renderKeyVoicing(deg);
     }
    }
   }else if(lastProgStep!==-1){
    clearProgressionHighlight();
    renderKeyVoicing(selectedKeyChord);
   }
   $('key-voicing').querySelectorAll<HTMLElement>('[data-midi]').forEach(dot=>dot.classList.toggle('sounding',active.includes(Number(dot.dataset.midi))));
  }
  if(wasPlaying!==player.playing)updatePlaying();
  cancelAnimationFrame(frame);
  frame=requestAnimationFrame(draw);
 }
 function updateNotes(){
  const settings=settingsStore.value,tuning=soundingTuning(settings),maxFret=22-settings.capo;
  const all=neckNotes(tuning,settings.capo,root,formula());
  const cropWindow=(list:NeckNote[],fallback:[number,number]):[number,number]=>{
   const lo=list.length?Math.min(...list.map(n=>n.fret)):fallback[0];
   const hi=list.length?Math.max(...list.map(n=>n.fret)):fallback[1];
   return [Math.max(0,lo-1),Math.min(maxFret,hi+1)];
  };
  fretWindow=undefined;
  if(pattern==='position'&&(mode==='scales'||mode==='arpeggios')){
   const width=4;
   const windows=Array.from({length:maxFret-width+1},(_,min)=>{
    const window:[number,number]=[min,min+width];
    const positions=all.filter(note=>note.fret>=window[0]&&note.fret<=window[1]);
    return {window,positions,tones:new Set(positions.map(n=>mod(n.midi))).size,root:positions.some(note=>note.root)};
   });
   windows.sort((a,b)=>Number(b.root)-Number(a.root)||b.tones-a.tones);
   current=windows[0].positions;
   fretWindow=cropWindow(current,windows[0].window);
  }else if(mode==='chords'){
   const activeShape=shapes[choice];
   current=activeShape?activeShape.frets.flatMap((fret,string)=>all.filter(n=>n.string===string&&n.fret===fret)):[];
  }else if(pattern==='three'){
   current=threePerString(all,startFret);
   if(current.length)fretWindow=cropWindow(current,[startFret,Math.min(maxFret,startFret+4)]);
  }else if(pattern.startsWith('caged')){
   const bounds=cagedZone(root,Number(pattern.slice(-1)),tuning[0]-40);
   current=all.filter(n=>n.fret>=bounds.min&&n.fret<=bounds.max);
   fretWindow=cropWindow(current,[bounds.min,bounds.max]);
  }else current=all;
  $('theory-tone-list').textContent=notes(root,formula()).map(n=>degrees?n.name+' '+n.degreeLabel:n.name).join(' · ');
  $('theory-note-list').innerHTML=current.map((n,i)=>`<button type="button" data-neck="${i}" aria-label="${t.string} ${6-n.string}, ${t.fret} ${n.fret+(settings.absoluteFrets?settings.capo:0)}, ${n.name}${degrees?', degree '+n.degreeLabel:''}">${n.name} <small>${6-n.string}:${n.fret+(settings.absoluteFrets?settings.capo:0)}</small></button>`).join('');
  if(mode==='arpeggios')updateParent();
  const positional=!!fretWindow;
  $('theory-neck-scroll').classList.toggle('position-window',positional);
 }
 function render(changesShapes=true){
  stop();
  togglePress('[data-theory-tab]',button=>button.dataset.theoryTab===mode);
  if(mode==='lead'||mode==='technique'){
   for(const id of ['explore-workbench','theory-practice','theory-accessible','theory-reverse','theory-parent','theory-circle','explore-help'])toggle(id,false);
   toggle('explore-practice',true);
   practice.show(mode);
   return;
  }
  practice.hide();
  toggle('explore-practice',false);
  toggle('explore-workbench',true);
  $('explore-workbench').dataset.theoryMode=mode;
  toggle('theory-practice',true);
  toggle('explore-help',true);
  const settings=settingsStore.value,tuning=soundingTuning(settings),open=openTuning(settings);
  const standard=open.every((n,i)=>n-[40,45,50,55,59,64][i]===open[0]-40);
  if(!standard&&pattern.startsWith('caged'))pattern='all';
  toggle('theory-selectors',mode!=='chords');
  toggle('chord-controls',mode==='chords');
  toggle('theory-kind-field',mode!=='keys');
  toggle('theory-pattern-field',mode==='scales'||mode==='arpeggios');
  toggle('theory-whole-toggle',mode==='scales'||mode==='arpeggios');
  $('theory-whole-toggle').textContent=pattern==='all'?'Fret position':t.whole;
  toggle('theory-key-field',mode==='keys');
  toggle('theory-neck-scroll',mode==='scales'||mode==='arpeggios');
  toggle('chord-boxes',mode==='chords');
  toggle('theory-keys',mode==='keys');
  toggle('theory-degree-field',mode==='scales'||mode==='arpeggios');
  toggle('theory-three-field',mode==='scales'&&pattern==='three');
  toggle('exercise-pluck',mode==='chords');
  toggle('chord-changes',!!changeChord());
  toggle('theory-accessible',mode!=='keys');
  toggle('theory-reverse',mode==='chords');
  toggle('theory-parent',mode==='arpeggios');
  toggle('theory-circle',mode==='keys');
  input('three-start').max=String(22-settings.capo);
  const displayedRoot=mode==='keys'?keyRoot:root;
  populate('theory-root',Object.fromEntries(selectableRoots(displayedRoot).map(n=>[n,n])),displayedRoot);
  if(mode==='keys'){
   $('theory-name').textContent=keyRoot+(minor?' minor':' major');
   const accords=keyChords(keyRoot,minor);
   selectedKeyChord=Math.max(0,Math.min(accords.length-1,selectedKeyChord));
   family.innerHTML=accords.map((c,i)=>`<button type="button" data-key-chord="${i}" aria-pressed="${i===selectedKeyChord}" aria-label="${esc(c.roman+' '+c.root+' '+t.chords[c.quality as ChordKind])}"><small class="key-roman">${esc(c.roman)}</small><strong class="key-chord-sym">${esc(chordSymbol(c.root,c.quality))}</strong><span class="key-chord-qual">${shortQuality(c.quality)}</span></button>`).join('');
   populate('theory-progression',Object.fromEntries((minor?t.minorProgresses:t.progresses).map((p,i)=>[i,p])),String(progression));
   renderProgressionStrip();
   renderKeyVoicing(selectedKeyChord);
   togglePress('[data-key]',button=>button.dataset.key===keyRoot);
   $('theory-help').textContent=t.keyHelp;
   playButton.disabled=false;
   $('exercise-status').textContent=idle();
   return;
  }
  const kinds=mode==='scales'?t.scales:t.chords;
  const chosen=mode==='scales'?scale:chord;
  $('theory-name').textContent=root+' · '+kinds[chosen as keyof typeof kinds];
  $('theory-kind-label').textContent=mode==='scales'?t.scale:t.chord;
  populate('theory-kind',kinds,chosen);
  populate('theory-pattern',{position:'Fret position',all:t.whole,...(mode==='scales'?{three:t.three}:{}),
   ...(standard?Object.fromEntries(patterns.map((p,i)=>['caged'+i,t.caged+' · '+p])):{})},pattern);
  if(mode==='chords'){
   togglePress('[data-root]',button=>{
    const active=pitchClass(button.dataset.root!)===pitchClass(root);
    button.textContent=active?root:button.dataset.root!;
    return active;
   });
   togglePress('[data-kind]',button=>button.dataset.kind===chord);
   select('theory-more').value=chord;
   if(changesShapes){
    shapes=voicings(tuning,settings.capo,root,CHORDS[chord]);
    choice=Math.min(choice,Math.max(0,shapes.length-1));
    shapeStrip.scrollLeft=0;
    reversePitches=neckNotes(tuning,settings.capo,'C',SCALES.chromatic);
    $('reverse-buttons').innerHTML=Array.from({length:12},(_,pc)=>reversePitches.find(n=>mod(n.midi)===pc))
     .filter(n=>n!==undefined).map(n=>'<button data-reverse-midi="'+n.midi+'">'+n.name+'</button>').join('');
   }
   shapeStrip.innerHTML=shapes.length?chordCard(shapes[choice]!,choice,true,settings,tuning,root,chord,true)+
    shapes.map((shape,i)=>({shape,i,c:shortCaption(shape,settings.absoluteFrets?settings.capo:0)}))
     .filter((x,k,all)=>x.i===choice||!all.some((y,j)=>j<k&&y.c===x.c&&y.i!==choice)&&!(all[choice]?.c===x.c&&x.i!==choice))
     .map(({shape,i})=>chordCard(shape,i,i===choice,settings,tuning,root,chord)).join(''):'<p>'+t.empty+'</p>';
   const tones=notes(root,CHORDS[chord]);
   $('chord-note-names').innerHTML=tones.map((n,i)=>'<b'+(i?'':' class="root"')+'>'+esc(n.name)+'</b>').join('');
   $('chord-note-words').textContent=tones.map(n=>degreeWord(n.degreeLabel,chord)).join(' · ');
   const active=shapes[choice];
   if(active){
    const sub=document.createElement('small');
    sub.textContent=shortCaption(active,settings.absoluteFrets?settings.capo:0)+' shape · '+active.frets.map(f=>f<0?'x':String(f)).join(' ');
    $('theory-name').textContent=root+' '+t.chords[chord].toLowerCase();
    $('theory-name').append(' ',sub);
   }
   $('theory-help').textContent=t.fingers+' '+t.extended;
  }else $('theory-help').textContent=t.degreeHelp+' '+(standard?t.cagedHelp:t.alternateCaged);
  updateNotes();
  playButton.disabled=!orderedNotes().length;
  $('exercise-status').textContent=idle();
 }
 /** The chord as named in One-minute changes, when it is one of the beginner chords there. */
 const changeChord=()=>{
  if(mode!=='chords'||(chord!=='major'&&chord!=='minor'))return undefined;
  const name=root+(chord==='minor'?'m':'');
  return (beginnerChords as readonly string[]).includes(name)?name as BeginnerChord:undefined;
 };
 function selectRoot(value:string){if(mode==='keys'){keyRoot=value;selectedKeyChord=0}else root=value;choice=0;render()}
 function selectChord(value:ChordKind){chord=value;choice=0;render()}
 host.querySelectorAll<HTMLButtonElement>('[data-theory-tab]').forEach(button=>button.onclick=()=>{
  if(button.dataset.theoryTab!==mode)remember();
  mode=button.dataset.theoryTab as Mode;pattern=defaultPattern();choice=0;render();
 });
 $('theory-whole-toggle').onclick=()=>{pattern=pattern==='all'?'position':'all';render(false)};
 select('theory-root').onchange=()=>selectRoot(select('theory-root').value);
 select('theory-kind').onchange=()=>{if(mode==='scales'){scale=select('theory-kind').value;render()}else selectChord(select('theory-kind').value as ChordKind)};
 select('theory-more').onchange=()=>selectChord(select('theory-more').value as ChordKind);
 select('theory-pattern').onchange=()=>{pattern=select('theory-pattern').value;render(false)};
 input('theory-minor').onchange=()=>{minor=input('theory-minor').checked;selectedKeyChord=0;render()};
 input('theory-bpm').onchange=()=>{bpm=Math.max(30,Math.min(260,Number(input('theory-bpm').value)||90));input('theory-bpm').value=String(bpm);stop()};
 input('theory-loop').onchange=()=>{loop=input('theory-loop').checked;stop()};
 input('theory-degrees').onchange=()=>{degrees=input('theory-degrees').checked;updateNotes()};
 input('three-start').onchange=()=>{startFret=Math.max(0,Math.min(Number(input('three-start').max),Number(input('three-start').value)||0));stop();updateNotes()};
 host.querySelectorAll<HTMLButtonElement>('[data-root]').forEach(button=>button.onclick=()=>selectRoot(button.textContent!));
 host.querySelectorAll<HTMLButtonElement>('[data-kind]').forEach(button=>button.onclick=()=>selectChord(button.dataset.kind as ChordKind));
 shapeStrip.onclick=event=>{
  const button=(event.target as Element).closest<HTMLButtonElement>('[data-chord-shape]');
  if(!button)return;
  choice=Number(button.dataset.chordShape);
  togglePress('[data-chord-shape]',b=>b===button);
  render(false);
 };
 $('theory-note-list').onclick=event=>{
  const button=(event.target as Element).closest<HTMLButtonElement>('[data-neck]');
  if(button)playNote(current[Number(button.dataset.neck)]);
 };
 family.onclick=event=>{
  const button=(event.target as Element).closest<HTMLButtonElement>('[data-key-chord]');
  if(!button)return;
  selectKeyChord(Number(button.dataset.keyChord),true);
 };
 $('key-progression-strip').onclick=event=>{
  const button=(event.target as Element).closest<HTMLButtonElement>('[data-prog-step]');
  if(!button)return;
  selectKeyChord(Number(button.dataset.degree),true);
 };
 $('key-voicing').onclick=event=>{
  const button=(event.target as Element).closest<HTMLButtonElement>('[data-open-chord]');
  if(!button)return;
  const chosen=keyChords(keyRoot,minor)[Number(button.dataset.openChord)];
  if(!chosen)return;
  mode='chords';root=chosen.root;chord=chosen.quality as ChordKind;choice=0;
  render();
  playButton.focus({preventScroll:true});
 };
 select('theory-progression').onchange=()=>{progression=Number(select('theory-progression').value);stop();renderProgressionStrip()};
 host.querySelectorAll<HTMLButtonElement>('[data-key]').forEach(button=>button.onclick=()=>{
  selectRoot(button.dataset.key!);
  const c=keyChords(keyRoot,minor)[0];
  if(c)void sound(keyChordEvents(c,0,1.4),1.6,false);
 });
 input('reverse-neck').onchange=()=>toggle('reverse-canvas-scroll',input('reverse-neck').checked);
 $('reverse-buttons').onclick=event=>{
  const button=(event.target as Element).closest<HTMLButtonElement>('[data-reverse-midi]');
  const note=button&&reversePitches.find(n=>n.midi===Number(button.dataset.reverseMidi));
  if(note)chooseReverse(note);
 };
 $('reverse-clear').onclick=()=>{selected=[];$('reverse-selection').textContent=t.selected;$('reverse-results').textContent=''};
 $('reverse-find').onclick=()=>{
  const matches=reverseChords(selected.map(n=>n.midi));
  const results=$('reverse-results');
  results.innerHTML=matches.length?matches.map((m,i)=>`<button data-match="${i}">${esc(m.root)} ${t.chords[m.quality as ChordKind]}</button>`).join(''):t.noMatch;
  results.querySelectorAll<HTMLButtonElement>('[data-match]').forEach(button=>button.onclick=()=>{
   const match=matches[Number(button.dataset.match)];
   root=match.root;selectChord(match.quality as ChordKind);playButton.focus({preventScroll:true});
  });
 };
 select('parent-scale').onchange=updateParent;
 $('show-chord').onclick=()=>{remember();mode='chords';choice=0;render();playButton.focus({preventScroll:true})};
 $('show-parent').onclick=()=>{remember();scale=select('parent-scale').value;mode='scales';pattern='all';render();playButton.focus({preventScroll:true})};
 $('exercise-pluck').onclick=()=>play(true);
 $('chord-changes').onclick=()=>{const first=changeChord();if(first){remember();stop();practice.changes(first)}};
 playButton.onclick=()=>{if(player.playing)stop();else play()};
 function play(separate=false){
  const beat=60/bpm;
  if(mode==='keys'){
   const accords=keyChords(keyRoot,minor);
   const indices=PROGRESSIONS[progression]??PROGRESSIONS[0];
   const stepSec=4*beat;
   const melody=indices.flatMap((index,i)=>keyChordEvents(accords[index],i*stepSec,3.5*beat));
   const activeProg={indices,stepSec,loop};
   void sound(melody,indices.length*stepSec).then(()=>{if(!destroyed&&player.playing)progPlay=activeProg});
   progPlay=activeProg;
   return;
  }
  const ordered=orderedNotes();
  if(!ordered.length){$('exercise-status').textContent=mode==='chords'?t.empty:t.windowEmpty;return}
  const path=mode==='chords'?ordered:[...ordered,...ordered.slice(0,-1).reverse()];
  const strum=mode==='chords'&&!separate;
  const events=path.map((n,i)=>({midi:n.midi,at:i*(strum?.045:beat),duration:strum?1.8:beat*.9}));
  void sound(events,events[events.length-1].at+events[events.length-1].duration+beat*.1);
 }
 render();
 draw();
 const unsubscribe=settingsStore.subscribe(()=>{if(!destroyed)render()});
 return ()=>{destroyed=true;unsubscribe();practice.destroy();player.destroy();neck.destroy();reverseNeck.destroy();cancelAnimationFrame(frame)};
}
