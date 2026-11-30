import './jam.css';
import {escape as esc} from '../app/views';
import {settingsStore} from '../app/settingsStore';
import {soundingTuning} from '../app/settings';
import {KEYS, mod, neckNotes, pitchClass, SCALES, CHORDS} from '../theory/music';
import {ExplorerNeck} from '../theory/neck';
import {arrange, barAt, parseChords, progressionChords, progressions, spelledKey, styles, type Arrangement, type JamChord} from './arrange';
import {audioRuntime} from '../audio/runtime';
import {JamPlayer} from './player';
import {ExercisePlayer} from '../theory/player';
import {JAM_PARTS, type JamPart} from './synth';

const scaleNames:Record<string,string>={blues:'blues scale',majorPentatonic:'major pentatonic',minorPentatonic:'minor pentatonic',
 major:'major scale',harmonicMinor:'harmonic minor',mixolydian:'mixolydian'};
const partNames:Record<JamPart,string>={drums:'Drums',bass:'Bass',chords:'Chords'};
const STORE='fretsync-jam';
interface Choice {style:string;key:string;progression:string;tempo:number;own:string;follow:boolean}
const defaults:Choice={style:'shuffle',key:'A',progression:'blues',tempo:100,own:'A D E A',follow:false};
/** A saved choice, with anything missing or damaged replaced by the default. */
export function cleanChoice(saved:unknown):Choice{
 const s=(saved&&typeof saved==='object'?saved:{}) as Record<string,unknown>;
 const tempo=Number(s.tempo);
 return {
  style:styles.some(x=>x.id===s.style)?s.style as string:defaults.style,
  key:KEYS.slice(0,12).includes(s.key as string)?s.key as string:defaults.key,
  progression:s.progression==='own'||progressions.some(p=>p.id===s.progression)?s.progression as string:defaults.progression,
  tempo:Number.isFinite(tempo)&&tempo>=40&&tempo<=220?Math.round(tempo):defaults.tempo,
  own:typeof s.own==='string'?s.own.slice(0,400):defaults.own,
  follow:s.follow===true
 };
}
const field=(id:string,label:string,control:string)=>'<label class="jam-field" id="'+id+'-field"><span>'+label+'</span>'+control+'</label>';

export function mountJam(host:HTMLElement){
 let choice=defaults;
 try{choice=cleanChoice(JSON.parse(localStorage.getItem(STORE)??'{}'))}catch{}
 host.innerHTML='<div class="page jam-page"><h1 class="sr-only">Jam tracks</h1>'+
  '<section class="surface jam-setup" aria-label="Choose a jam track">'+
  field('jam-style','Style','<select id="jam-style">'+styles.map(s=>'<option value="'+s.id+'">'+esc(s.name)+'</option>').join('')+'</select>')+
  field('jam-key','Key','<select id="jam-key">'+KEYS.slice(0,12).map(k=>'<option>'+k+'</option>').join('')+'</select>')+
  field('jam-progression','Chords','<select id="jam-progression">'+progressions.map(p=>'<option value="'+p.id+'">'+esc(p.name)+'</option>').join('')+
   '<option value="own">My own chords…</option></select>')+
  field('jam-own','One chord per bar','<input id="jam-own" type="text" autocomplete="off" spellcheck="false" placeholder="A D E A">')+
  field('jam-tempo','Tempo','<input id="jam-tempo" type="number" min="40" max="220" inputmode="numeric">')+
  '<p id="jam-blurb" class="jam-blurb"></p></section>'+
  '<section class="surface jam-stage" aria-label="Play along">'+
  '<div class="jam-now"><div><p class="jam-label">Now</p><p id="jam-chord" class="jam-chord" aria-live="polite"></p></div>'+
  '<div><p class="jam-label">Next</p><p id="jam-next" class="jam-next"></p></div>'+
  '<div class="jam-count"><p class="jam-label">Bar</p><p id="jam-bar" class="jam-bar-number"></p></div></div>'+
  '<ol id="jam-bars" class="jam-bars" aria-label="The chords, bar by bar"></ol>'+
  '<div class="jam-scale"><p id="jam-scale-name"></p><label class="check-row"><input id="jam-follow" type="checkbox">Follow the chords</label></div>'+
  '<div class="neck-scroll jam-neck"><canvas id="jam-neck" role="img" aria-label="Notes to play on the guitar neck"></canvas></div>'+
  '<div class="jam-bar-controls"><button id="jam-play" class="primary">Play</button>'+
  '<div class="jam-mutes" role="group" aria-label="Instruments">'+JAM_PARTS.map(part=>'<button type="button" data-jam-part="'+part+'" aria-pressed="true">'+partNames[part]+'</button>').join('')+'</div>'+
  '<output id="jam-status" aria-live="polite"></output></div>'+
  '<p class="jam-help">Bright dots are the notes of the chord playing now; the others are the scale that fits. Tap a note to hear it.</p>'+
  '</section></div>';
 const $=<T extends HTMLElement=HTMLElement>(id:string)=>host.querySelector<T>('#jam-'+id)!;
 const select=(id:string)=>$<HTMLSelectElement>(id),input=(id:string)=>$<HTMLInputElement>(id);
 const player=new JamPlayer();
 const notePlayer=new ExercisePlayer();
 const neck=new ExplorerNeck($<HTMLCanvasElement>('neck'),note=>{if(!player.playing)void notePlayer.play([{midi:note.midi,at:0,duration:1.2}],1.8,settingsStore.value.referenceA,false).catch(()=>{})});
 let chords:JamChord[]=[],arrangement:Arrangement|undefined,shown=-2,frame=0,error='';

 const save=()=>{try{localStorage.setItem(STORE,JSON.stringify(choice))}catch{}};
 const progression=()=>progressions.find(p=>p.id===choice.progression);
 /** The key note and scale for the whole track, or for the chord playing now when following the chords. */
 function scaleFor(chord:JamChord|undefined):{root:string;scale:string;name:string}{
  if(choice.follow&&chord){
   const scale=chord.quality==='dominant7'?'mixolydian':chord.quality.startsWith('minor')?'minorPentatonic':'majorPentatonic';
   return {root:chord.root,scale,name:chord.root+' '+scaleNames[scale]};
  }
  const p=progression();
  if(p){const key=spelledKey(choice.key,p);return {root:key,scale:p.scale,name:key+(p.minor&&!scaleNames[p.scale].includes('minor')?' minor':'')+' '+scaleNames[p.scale]}}
  const first=chords[0];
  const scale=first?.quality.startsWith('minor')?'minorPentatonic':'majorPentatonic';
  return {root:first?.root??'A',scale,name:(first?.root??'A')+' '+scaleNames[scale]};
 }

 function rebuild(){
  player.stop();cancelAnimationFrame(frame);
  const p=progression();
  error='';
  if(p)chords=progressionChords(choice.key,p);
  else{const parsed=parseChords(choice.own);if('error' in parsed){error=parsed.error;chords=[]}else chords=parsed.chords}
  const style=styles.find(s=>s.id===choice.style)??styles[0];
  arrangement=chords.length?arrange(style,chords,choice.tempo):undefined;
  select('style').value=style.id;select('key').value=choice.key;select('progression').value=p?p.id:'own';
  input('own').value=choice.own;input('tempo').value=String(choice.tempo);input('follow').checked=choice.follow;
  $('own-field').hidden=!!p;$('key-field').hidden=!p;
  $('blurb').textContent=error||style.blurb;$('blurb').classList.toggle('jam-error',!!error);
  $('bars').innerHTML=chords.map((c,i)=>'<li data-bar="'+i+'"><small>'+(i+1)+'</small>'+esc(c.name)+'</li>').join('');
  $<HTMLButtonElement>('play').disabled=!arrangement;
  $('play').textContent='Play';$('status').textContent='';
  shown=-2;show(-1);
 }

 /** Show the bar playing now (-1 before the start). */
 function show(bar:number){
  if(bar===shown)return;
  shown=bar;
  const current=chords[Math.max(0,bar)],upcoming=chords[(Math.max(0,bar)+(bar<0?0:1))%Math.max(1,chords.length)];
  $('chord').textContent=current?.name??'–';
  $('next').textContent=upcoming?.name??'';
  $('bar').textContent=bar<0?'–':(bar+1)+' / '+chords.length;
  $('bars').querySelectorAll('li').forEach((li,i)=>li.toggleAttribute('data-current',i===bar));
  const {root,scale,name}=scaleFor(current);
  $('scale-name').innerHTML='Play the <strong>'+esc(name)+'</strong>'+(current?' · chord notes of '+esc(current.name)+' are bright':'');
  // Only the chord's notes are coloured, so they stand out from the rest of the scale.
  const settings=settingsStore.value,tuning=soundingTuning(settings);
  const scaleNotes=neckNotes(tuning,settings.capo,root,SCALES[scale]).map(n=>({...n,root:false}));
  const tones=current?new Set(CHORDS[current.quality].intervals.map(i=>mod(pitchClass(current.root)+i))):new Set<number>();
  // Chord notes outside the scale (the F of an F chord over C major pentatonic) are added so every chord note shows.
  const extra=current?neckNotes(tuning,settings.capo,current.root,CHORDS[current.quality]).filter(n=>!scaleNotes.some(s=>s.string===n.string&&s.fret===n.fret)).map(n=>({...n,root:false})):[];
  const notes=[...scaleNotes,...extra];
  neck.set(notes,settings,false,notes.filter(n=>tones.has(mod(n.midi))).map(n=>n.midi),[0,Math.min(12,22-settings.capo)]);
 }

 function animate(){
  frame=0;
  if(!player.playing||!arrangement)return;
  const elapsed=player.elapsed,bar=barAt(arrangement,elapsed);
  if(elapsed>=0){
   show(bar);
   const status=bar<0?'Count-in · '+Math.min(4,Math.floor(elapsed/arrangement.beat)+1):'Playing · '+choice.tempo+' BPM';
   if($('status').textContent!==status)$('status').textContent=status;
  }
  frame=requestAnimationFrame(animate);
 }

 async function play(){
  if(player.playing||$('play').textContent==='Stop'){player.stop();rebuild();return}
  if(!arrangement)return;
  $('play').textContent='Stop';$('status').textContent='Preparing the band…';
  try{
   if(!await player.play(arrangement,settingsStore.value.referenceA))return;
   frame=requestAnimationFrame(animate);
  }catch{rebuild();$('status').textContent='The band could not start. Try Play again.'}
 }

 select('style').onchange=()=>{const style=styles.find(s=>s.id===select('style').value)!;choice={...choice,style:style.id,tempo:style.tempo};save();rebuild()};
 select('key').onchange=()=>{choice.key=select('key').value;save();rebuild()};
 select('progression').onchange=()=>{choice.progression=select('progression').value;save();rebuild();if(choice.progression==='own')input('own').focus()};
 input('own').onchange=()=>{choice.own=input('own').value;save();rebuild()};
 input('tempo').onchange=()=>{choice.tempo=Math.round(Math.max(40,Math.min(220,Number(input('tempo').value)||choice.tempo)));save();rebuild()};
 input('follow').onchange=()=>{choice.follow=input('follow').checked;save();const bar=shown;shown=-2;show(bar)};
 $('play').onclick=()=>void play();
 host.querySelectorAll<HTMLButtonElement>('[data-jam-part]').forEach(button=>{
  const part=button.dataset.jamPart as JamPart;
  button.setAttribute('aria-pressed',String(!player.muted.has(part)));
  button.onclick=()=>{const on=player.muted.has(part);player.setMuted(part,!on);button.setAttribute('aria-pressed',String(on))};
 });
 const offSettings=settingsStore.subscribe(()=>{const bar=shown;shown=-2;show(bar)});
 // When all sound is stopped elsewhere (the tuner, an update), put the screen back to stopped.
 let disposed=false;
 const offStop=audioRuntime.onStop(()=>{if($('play').textContent==='Stop')queueMicrotask(()=>{if(!disposed)rebuild()})});
 rebuild();
 return ()=>{disposed=true;cancelAnimationFrame(frame);offStop();player.destroy();notePlayer.destroy();neck.destroy();offSettings?.()};
}
