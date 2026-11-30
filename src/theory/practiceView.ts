import './practice-workbench.css';
import {escape as esc} from '../app/views';
import {settingsStore} from '../app/settingsStore';
import {soundingTuning, type AppSettings} from '../app/settings';
import {selectableRoots} from './music';
import {ExplorerNeck, SWEEP_FADE, SWEEP_SECONDS, type PracticeNeckMarks} from './neck';
import {ExercisePlayer} from './player';
import {leadGroups, leadItems, lickPattern, positionPattern, runPattern, type LeadGroup} from './leadPatterns';
import {leadScales, type LeadScale} from './leadData';
import {beginnerChords, sharedFingers, suggestedPairs, techniqueChord, techniqueGroups, techniqueItems, techniquePattern,
 type BeginnerChord, type ChordShape, type TechniqueGroup, type TechniqueOptions} from './technique';
import {barBeats, clampTempo, repeatTempo, type Pattern, type Step, type Voice} from './practiceModel';
import {practiceSound, stepSound, voiceSound} from './practiceSound';
import {addChangeResult, pairKey, practiceDay, togglePracticeDay} from './practiceProgress';
import {microphone} from '../audio/microphone';
import {audioRuntime} from '../audio/runtime';
import {renderExerciseAudio} from '../audio/guitarSynth';
import {ChangeCounter} from '../strum/changes';
import {StrumListener} from '../strum/listener';
import {calibrate, formatError, StrumScorer, summarise, type Calibration, type StrumResult} from '../strum/timing';

type Section='lead'|'technique';
const strings=['6','5','4','3','2','1'];
const boxes=['Box 1','Box 2','Box 3','Box 4','Box 5'];
const slotNames=['1','&amp;','2','&amp;','3','&amp;','4','&amp;'];
const options=(values:readonly string[])=>values.map(value=>'<option>'+esc(value)+'</option>').join('');
const field=(id:string,label:string,items:string)=>'<label id="'+id+'-field"><span>'+label+'</span><select id="'+id+'">'+items+'</select></label>';
const check=(id:string,label:string,on=false)=>'<label class="check-row" id="'+id+'-field"><input id="'+id+'" type="checkbox"'+(on?' checked':'')+'>'+label+'</label>';
const numeric=(id:string,label:string,min:number,max:number,value:number)=>'<label id="'+id+'-field"><span>'+label+'</span><input id="'+id+'" type="number" min="'+min+'" max="'+max+'" value="'+value+'"></label>';
const mark=(voice:Voice)=>{
 const {move,bend,vibrato}=voice;
 if(move==='bend')return '↑ '+(bend===2?'full':'½')+(vibrato?' ~':'');
 if(move==='release')return '↓ full';
 return move?({slide:'/',hammer:'h',pull:'p',vibrato:'~',palm:'PM',dead:'x'})[move]:'';
};
const stroke=(step:Step)=>step.stroke==='down'?'⊓':step.stroke==='up'?'V':
 step.voices.some(v=>v.pluck)?step.voices.flatMap(v=>v.pluck?[v.pluck]:[]).join('+'):'';

function chordDiagram(shape:ChordShape,settings:AppSettings,shared:number[]) {
 const voicing=shape.voicing;
 if(!voicing)return '<div class="lead-chord"><strong>'+shape.name+'</strong><p>No fingering fits this tuning.</p></div>';
 const pressed=voicing.frets.filter(fret=>fret>0);
 const low=pressed.some(fret=>fret>4)?Math.min(...pressed):1;
 const shown=low+(settings.absoluteFrets?settings.capo:0);
 const rows=[5,4,3,2,1,0];
 const colPos=(fret:number)=>{const c=fret-low+.5;return settings.leftHanded?4-c:c};
 const isRoot=(string:number)=>shape.notes.some(n=>n.string===string&&n.root);
 const symbols=rows.map(string=>{
  const fret=voicing.frets[string];
  const cls=fret<0?'is-mute':fret===0?(isRoot(string)?'is-open is-root':'is-open'):'';
  return '<i'+(cls?' class="'+cls+'"':'')+'>'+(fret<0?'×':fret===0?'O':'')+'</i>';
 }).join('');
 const dots=rows.map(string=>{
  const fret=voicing.frets[string];
  if(fret<=0)return '<i></i>';
  const cls=[shared.includes(string)?'lead-shared':'',isRoot(string)?'is-root':''].filter(Boolean).join(' ');
  return '<i><b'+(cls?' class="'+cls+'"':'')+' style="--col:'+colPos(fret)+'">'+voicing.fingers[string]+'</b></i>';
 }).join('');
 const barres=voicing.barres.map(barre=>{
  const top=5-barre.to+.5;
  const span=barre.to-barre.from;
  return '<em class="chord-barre" style="--col:'+colPos(barre.fret)+';--top:'+top+';--span:'+span+'"></em>';
 }).join('');
 const spoken=voicing.frets.map((fret,string)=>'String '+(6-string)+' '+(fret<0?'muted':fret===0?'open':'fret '+(fret+shown-low))).join(', ');
 return '<div class="lead-chord chord-card'+(settings.leftHanded?' left-handed':'')+'" role="img" aria-label="'+shape.name+'. '+spoken+'">'+
  '<div class="lead-chord-head"><strong>'+shape.name+'</strong>'+(shown>1?'<small>Fr '+shown+'</small>':'')+'</div>'+
  '<span class="chord-neck" aria-hidden="true"><span class="chord-nut">'+symbols+'</span><span class="chord-grid'+(low===1?' at-nut':'')+
  '">'+barres+dots+'</span></span></div>';
}

export function mountExplorePractice(host:HTMLElement,switchTo:(section:Section)=>void,beforeMove:()=>void=()=>{}) {
 host.innerHTML=
  '<nav class="lead-groups" aria-label="Exercise groups"></nav><div class="lead-layout">'+
  '<section class="surface lead-workbench" aria-labelledby="lead-title">'+
  '<div class="lead-top"><div class="lead-selectors">'+field('lead-item','Exercise','')+
  field('lead-key','Key',options(selectableRoots('A')))+
  field('lead-scale','Scale',Object.entries(leadScales).map(([id,name])=>'<option value="'+id+'">'+name+'</option>').join(''))+
  field('lead-box','Position',boxes.map((name,i)=>'<option value="'+i+'">'+name+'</option>').join(''))+
  field('lead-pair','Suggested pair','<option value="">Choose a pair</option>'+suggestedPairs.map(([a,b],i)=>
   '<option value="'+i+'">'+a+' and '+b+(a==='F'?' · Stretch':'')+'</option>').join(''))+
  field('lead-chord','Chord',options(beginnerChords))+field('lead-other','Second chord',options(beginnerChords))+
  numeric('lead-warm-fret','Start fret',1,19,5)+
  field('lead-timing-note','Open string','<option value="0">6 · thickest</option>'+strings.slice(1).map((s,i)=>
   '<option value="'+(i+1)+'">'+s+'</option>').join(''))+
  field('lead-silent','Silent bars',options(['1','2','4']))+'</div>'+
  '<header class="lead-heading"><h2 id="lead-title"></h2><p id="lead-description"></p></header></div>'+
  '<div id="lead-chords" class="lead-chords" hidden></div>'+
  '<div id="lead-neck-scroll" class="neck-scroll"><canvas id="lead-neck" role="img" aria-label="Exercise notes on the guitar neck"></canvas></div>'+
  '<div id="lead-legend" class="lead-legend" hidden aria-label="Box colours">'+boxes.map((name,i)=>
   '<span class="lead-box-'+i+'">'+name+'</span>').join('')+'</div>'+
  '<div id="lead-tab" class="lead-tab" role="region" aria-label="Exercise tablature" tabindex="0"></div>'+
  '<p id="lead-timing" class="lead-timing" aria-live="polite" hidden></p>'+
  '<div class="lead-bar"><div class="lead-actions"><button id="lead-play" class="primary">Play</button>'+
  '<button id="lead-prev" aria-label="Previous note">‹</button><button id="lead-next" aria-label="Next note">›</button>'+
  '<button id="lead-target" hidden>Hear the target</button><button id="lead-link" hidden>Practise the move</button>'+
  '<output id="lead-status" aria-live="polite"></output></div>'+
  '<div class="lead-controls">'+numeric('lead-tempo','Tempo',40,200,70)+
  check('lead-repeat','Repeat')+check('lead-count','Count-in',true)+check('lead-fingers','Finger numbers')+
  check('lead-half','50% speed')+check('lead-mic','Mic timing')+check('lead-step','Step')+
  check('lead-ramp','Start slow, speed up')+numeric('lead-top','Top tempo',40,200,120)+'</div></div>'+
  '<div id="lead-result" hidden></div>'+
  '<div class="lead-footer"><p id="lead-help"></p><button id="lead-done" aria-pressed="false">Done today</button></div>'+
  '</section><aside class="surface lead-items" aria-label="Exercises"></aside></div>';
 const get=<T extends HTMLElement=HTMLElement>(id:string)=>host.querySelector<T>('#lead-'+id)!;
 const input=(id:string)=>get<HTMLInputElement>(id);
 const select=(id:string)=>get<HTMLSelectElement>(id);
 const button=(id:string)=>get<HTMLButtonElement>(id);
 const hide=(id:string,hidden:boolean)=>{get(id).hidden=hidden};
 const groups=host.querySelector<HTMLElement>('.lead-groups')!;
 const items=host.querySelector<HTMLElement>('.lead-items')!;
 const tab=get('tab');
 const playButton=button('play');
 const status=get('status');
 const player=new ExercisePlayer();
 const neck=new ExplorerNeck(get<HTMLCanvasElement>('neck'),note=>{
  if(running)return;
  void player.play([{midi:note.midi,at:0,duration:.45}],.48,settingsStore.value.referenceA,false).catch(audioError);
 });
 let section:Section='lead',leadGroup:LeadGroup='Positions',techGroup:TechniqueGroup='Warm-up';
 const selected=new Map<string,string>();
 const fingersBySection:Record<Section,boolean>={lead:false,technique:true};
 let key='A',scale:LeadScale='minorPentatonic',box=0,chord:BeginnerChord='A',otherChord:BeginnerChord='D';
 let bpm=70,top=120,repeat=false,countIn=true,fingers=fingersBySection.lead,half=false,stepMode=false,ramp=false;
 let pattern:Pattern,chords:[ChordShape,ChordShape]|undefined;
 let start=-1,active=-1,next=-1,animation=0,runId=0,running=false,currentTempo=70,completedMinute=false;
 let plan:ReturnType<typeof practiceSound>|undefined;
 let fretWindow:[number,number];
 let activePanel=false,lastDay=practiceDay(),lastSettings=settingsStore.value;
 const testMode=new URLSearchParams(location.search).has('diagnostics')&&new URLSearchParams(location.search).has('practice-test');
 // Testing only: listen to a generated take (strum 3 played 80 ms late, strum 5 missed) instead of the microphone.
 const strumTake=testMode&&new URLSearchParams(location.search).has('strum-take');
 const listener=new StrumListener();
 let micOn=false,calibration:Calibration|undefined,timingResults:StrumResult[]=[];
 type Scoring={scorer:StrumScorer;began:number;block:ReturnType<typeof practiceSound>;loop:boolean;passes:number;countIn:number[]};
 // retiring: the previous block of a speed-up run, still hearing its last strums for a moment.
 let scoring:Scoring|undefined,retiring:Scoring|undefined;
 // One-minute changes with the mic: counts a strum each time the new chord is down.
 let counter:{changes:ChangeCounter;began:number}|undefined,micHeard:number|undefined;
 const minute=()=>section==='technique'&&techGroup==='Chord changes'&&pattern.id==='minute';
 const group=()=>section==='lead'?leadGroup:techGroup;
 const groupItems=()=>section==='lead'?leadItems[leadGroup]:techniqueItems[techGroup];
 const itemId=()=>selected.get(group())??groupItems()[0].id;
 const progressKey=(id:string)=>section+':'+id;
 const progress=()=>settingsStore.value.practiceProgress;
 const dayDone=(id:string)=>progress().days[progressKey(id)]?.includes(lastDay)??false;
 const isChordPair=()=>section==='technique'&&techGroup==='Chord changes';
 const listening=()=>micOn&&section==='technique'&&techGroup==='Strumming'&&!!pattern?.slots;
 const counting=()=>micOn&&!!pattern&&minute();
 const setText=(element:HTMLElement,value:string)=>{if(element.textContent!==value)element.textContent=value};
 const audioError=()=>{stop();status.textContent='Sound could not start. Try Play again.'};

 function updateList(){
  const list=groupItems();
  items.innerHTML=list.map(item=>'<button type="button" data-practice-item="'+item.id+'" aria-pressed="'+(item.id===itemId())+
   '"><span>'+esc(item.title)+(dayDone(item.id)?'<span class="lead-tick" aria-label="Done today"> ✓</span>':'')+'</span>'+
   (item.level?'<small>'+item.level+'</small>':'')+'</button>').join('');
  select('item').innerHTML=list.map(item=>'<option value="'+item.id+'">'+esc(item.title)+(dayDone(item.id)?' ✓':'')+
   (item.level?' · '+item.level:'')+'</option>').join('');
  select('item').value=itemId();
  const done=dayDone(itemId()),days=progress().days[progressKey(itemId())]?.length??0;
  button('done').setAttribute('aria-pressed',String(done));
  button('done').textContent=(done?'✓ Done today':'Done today')+(days?' · '+days+(days===1?' day':' days'):'');
 }

 function renderResult(){
  if(!minute()){hide('result',true);return}
  const results=progress().changes[pairKey(chord,otherChord)]??[];
  const best=results.reduce((max,{count})=>Math.max(count,max),0);
  const old=get('change-count') as HTMLInputElement|null;
  const prior=old?.value??'0';
  hide('result',!results.length&&!completedMinute);
  get('result').innerHTML=(completedMinute?
   (micHeard!==undefined?'<p class="lead-heard">The mic heard <strong>'+micHeard+'</strong> '+(micHeard===1?'change':'changes')+
    '. Fix the number if some did not ring clearly, then save.</p>':'')+
   '<form id="lead-change-form">'+numeric('lead-change-count','How many clean changes did you make?',0,999,completedMinute&&micHeard!==undefined&&!old?micHeard:Number(prior))+
   '<button type="submit">Save result</button></form>':'')+
   (results.length?'<p><strong>Best '+best+'</strong> <span>Last five</span> <span class="lead-scores">'+
    results.slice(-5).reverse().map(({count,day})=>'<b title="'+day+'">'+count+'</b>').join('')+'</span></p>':'');
  const form=get<HTMLFormElement>('change-form');
  if(form)form.onsubmit=event=>{
   event.preventDefault();
   completedMinute=false;micHeard=undefined;
   void settingsStore.set({practiceProgress:addChangeResult(progress(),pairKey(chord,otherChord),input('change-count').valueAsNumber)});
   renderResult();
   status.textContent='Result saved';
  };
 }

 function renderTab(){
  hide('tab',!pattern.steps.length);
  const timed=listening();
  tab.toggleAttribute('data-mic',timed);
  tab.innerHTML='<div class="lead-tab-line"><div class="lead-tab-labels"><span>Tab</span><span></span>'+
   strings.slice().reverse().map(string=>'<span>'+string+'</span>').join('')+(timed?'<span title="Your timing">ms</span>':'')+'</div>'+
   pattern.steps.map((step,i)=>{
    const marks=[...new Set(step.voices.map(mark).filter(Boolean))].join(' ');
    const top=(pattern.slots?slotNames[i]+' ':'')+stroke(step);
    return '<div class="lead-tab-step" data-lead-step="'+i+'"'+(step.accent?' data-accent="true"':'')+'>'+
     '<span>'+(top||'&nbsp;')+'</span><span>'+(marks||'&nbsp;')+'</span>'+
     strings.slice().reverse().map((_,row)=>{
      const voice=step.voices.find(({note})=>note.string===5-row);
      const fret=voice?.note.fret;
      const text=voice?.move==='dead'?'x':fret===undefined?'':String(fret+(lastSettings.absoluteFrets?lastSettings.capo:0));
      return '<span class="lead-tab-string">'+(text?'<b>'+text+'</b>':'')+'</span>';
     }).join('')+(timed?'<span class="lead-timing-cell"></span>':'')+'</div>';
   }).join('')+'</div>';
  tab.scrollLeft=0;
 }

 /** Put one heard strum in the timing row under the tab. */
 function showTiming(result:StrumResult){
  const cell=tab.querySelector<HTMLElement>('[data-lead-step="'+result.index+'"] .lead-timing-cell');
  if(!cell)return;
  cell.dataset.timing=result.verdict;
  cell.textContent=result.verdict==='on'?'✓':result.error===null?'–':formatError(result.error);
  cell.title=result.verdict==='on'?'On time':result.verdict==='missed'?'Not heard':formatError(result.error!)+' ms ('+result.verdict+')';
 }

 function showSummary(){
  const box=get('timing');
  if(!timingResults.length){box.hidden=true;return}
  const {played,onTime,early,late,missed,average}=summarise(timingResults);
  const parts=[onTime+' of '+played+' on time'];
  if(early)parts.push(early+' early');
  if(late)parts.push(late+' late');
  if(missed)parts.push(missed+' not heard');
  if(average!==undefined&&Math.abs(average)>=.005)parts.push('on average '+Math.abs(Math.round(average*1000))+' ms '+(average>0?'late':'early'));
  box.textContent=parts.join(' · ')+(calibration&&!calibration.heardClicks?'. The mic did not hear the click, so the device’s own delay figure is used.':'');
  box.hidden=false;
 }

 function clearTiming(){
  timingResults=[];
  tab.querySelectorAll<HTMLElement>('.lead-timing-cell').forEach(cell=>{delete cell.dataset.timing;cell.textContent='';cell.removeAttribute('title')});
  get('timing').hidden=true;
 }

 const micMessage=()=>({denied:'The microphone is blocked. Allow it for FretSync to hear your timing.',missing:'No microphone found.',
  busy:'Another app is using the microphone.',unsupported:'This browser cannot use the microphone.'} as Record<string,string>)[microphone.state]??
  'The microphone could not start.';

 /** Begin scoring a block of playback that has just started. */
 function beginScoring(block:ReturnType<typeof practiceSound>,loop:boolean,first:boolean){
  const began=player.startedAt;
  if(began<0)return;
  const scorer=new StrumScorer();
  scorer.calibration=calibration;
  const countIn=block.events.filter(e=>e.tone==='tick'&&e.at<block.intro-1e-6).map(e=>e.at);
  scoring={scorer,began,block,loop,passes:-1,countIn};
  addPass();
  listener.onOnset=onset=>{
   for(const target of [scoring,retiring])if(target)target.scorer.hear({time:onset.time-target.began,strength:onset.strength});
  };
  if(strumTake&&first)void listener.startTest(testTake(block),began).catch(()=>{});
 }

 function addPass(){
  if(!scoring)return;
  const {block,scorer}=scoring,pass=++scoring.passes,offset=block.intro+pass*block.length;
  scorer.addStrums(pattern.steps.flatMap((step,index)=>step.strum?[{index,time:offset+block.starts[index]}]:[]));
  scorer.addClicks(block.events.filter(e=>e.tone==='tick'&&e.at>=block.intro-1e-6).map(e=>e.at+pass*block.length));
 }

 /** Score the strums whose listening window has closed. */
 function settleTiming(now:number,target=scoring){
  if(!target)return;
  const {scorer,block,countIn}=target;
  if(!scorer.calibration&&now>block.intro+.36){
   calibration=scorer.calibration=calibrate(countIn,scorer.heard,listener.reportedDelay);
  }
  const results=scorer.settle(now);
  if(!results.length)return;
  results.forEach(showTiming);
  timingResults.push(...results);
  showSummary();
 }

 /** Testing only: what a player would sound like through the mic, mistakes included, with the click heard too. */
 function testTake(block:ReturnType<typeof practiceSound>){
  const rate=audioRuntime.context.sampleRate,secondsPerBeat=60/currentTempo,samples=new Float32Array(Math.ceil((block.intro+block.length+1)*rate));
  const strums=pattern.steps.flatMap((step,index)=>step.strum?[index]:[]);
  const events=[...block.events.filter(e=>e.tone==='tick'),...pattern.steps.flatMap((step,index)=>{
   const order=strums.indexOf(index);
   if(order<0||order===4)return [];
   return stepSound(step,block.intro+block.starts[index]+(order===2?.08:0),step.beats*secondsPerBeat);
  })];
  renderExerciseAudio(samples,rate,events,lastSettings.referenceA);
  return samples;
 }

 function draw(step=-1,following=-1){
  if(active===step&&next===following)return;
  const current=pattern.steps[step],upNext=pattern.steps[following];
  for(const [attribute,previous,index] of [['aria-current',active,step],['data-next',next,following]] as const){
   tab.querySelector('[data-lead-step="'+previous+'"]')?.removeAttribute(attribute);
   if(index>=0)tab.querySelector('[data-lead-step="'+index+'"]')?.setAttribute(attribute,'true');
  }
  active=step;next=following;
  host.dataset.activeStep=String(step);
  host.dataset.nextStep=String(following);
  const el=tab.querySelector<HTMLElement>('[aria-current="true"]');
  if(el&&el.offsetLeft+el.offsetWidth>tab.scrollLeft+tab.clientWidth-18)tab.scrollLeft=el.offsetLeft-88;
  if(el&&el.offsetLeft<tab.scrollLeft+42)tab.scrollLeft=Math.max(0,el.offsetLeft-88);
  const annotated=current?.voices??pattern.steps.find(s=>s.voices.some(v=>v.move==='bend'||v.move==='release'||v.move==='slide'))?.voices??[];
  const arrows:PracticeNeckMarks['arrows']=annotated.flatMap(voice=>{
   if(voice.move==='slide'&&voice.from)return [{from:voice.from,toFret:voice.note.fret,label:'/'}];
   if(voice.move==='bend')return [{from:voice.note,toFret:voice.note.fret+voice.bend!,label:mark(voice)}];
   if(voice.move==='release')return [{from:{...voice.note,fret:voice.note.fret+voice.bend!},toFret:voice.note.fret,label:mark(voice)}];
   return [];
  });
  const switchChords=isChordPair()&&!minute();
  const byBeat=switchChords&&current?current.voices.map(v=>v.note):undefined;
  const outlineNext=switchChords&&step>=0&&step%4!==3?[]:upNext?.voices.map(v=>v.note)??[];
  neck.set(byBeat??(switchChords?chords?.[0].notes??pattern.notes:pattern.notes),lastSettings,false,[],fretWindow,{
   active:current?.voices.map(v=>v.note)??[],next:outlineNext,fingers,
   groups:pattern.id==='connect'||(isChordPair()&&pattern.id==='shared'),stroke:current?.strum?undefined:current?.stroke,arrows,
   strumZone:!!pattern.slots
  });
  get('chords').querySelectorAll<HTMLElement>('.lead-chord').forEach((card,i)=>{
   card.toggleAttribute('data-current',switchChords&&step>=0&&i===Math.floor(step/4));
   card.toggleAttribute('data-next',switchChords&&step>=0&&step%4===3&&following>=0&&i===Math.floor(following/4));
  });
 }

 function updateHelp(){
  const help=pattern.help??'';
  const fingersHelp='1 index, 2 middle, 3 ring, 4 little finger. Use 3 for two-fret gaps. 0 means open.';
  const micHelp=listening()?'Mic timing: FretSync plays only the click and listens to your strums. ✓ is on time; numbers are ms early (−) or late (+).':
   counting()?'Count with mic: after the count-in, strum once each time the new chord is down. FretSync counts the strums; check the number before you save it.':'';
  get('help').textContent=micHelp||(fingers?[help,fingersHelp].filter(Boolean).join(help.endsWith('.')?' ':'. '):help);
 }

 function stop(){
  runId++;
  running=false;
  plan=undefined;
  player.stop();
  cancelAnimationFrame(animation);
  animation=0;
  neck.sweep();
  listener.stop();
  scoring=retiring=counter=undefined;
  if(!pattern)return;
  playButton.textContent=pattern.id==='connect'?'Play through all five':minute()?'Start 1 minute':'Play';
  status.textContent='';
 }

 function render(){
  stop();
  const id=itemId(),lead=section==='lead',leadMoves=!lead&&techGroup==='Lead moves',pair=isChordPair();
  const strumming=!lead&&techGroup==='Strumming',warm=!lead&&techGroup==='Warm-up',fingerstyle=!lead&&techGroup==='Fingerstyle';
  const muting=!lead&&techGroup==='Muting',timing=!lead&&techGroup==='Timing',palm=muting&&id==='palm';
  host.dataset.practiceSection=section;
  groups.innerHTML=(lead?leadGroups:techniqueGroups).map(name=>'<button type="button" data-practice-group="'+name+
   '" aria-pressed="'+(name===group())+'">'+name+'</button>').join('');
  updateList();
  select('key').value=key;select('scale').value=scale;select('box').value=String(box);
  select('chord').value=chord;select('other').value=otherChord;
  select('pair').value=String(suggestedPairs.findIndex(([a,b])=>a===chord&&b===otherChord));
  hide('key-field',!(lead||leadMoves||palm));
  hide('scale-field',!(lead||leadMoves));
  hide('box-field',!(leadGroup==='Runs'&&lead||leadMoves));
  hide('pair-field',!pair);
  hide('chord-field',!(pair||strumming||fingerstyle||muting&&id==='dead'));
  hide('other-field',!pair);
  hide('warm-fret-field',!(warm&&id!=='wide'));
  hide('timing-note-field',!timing);
  hide('silent-field',!(timing&&id==='hold'));
  hide('half-field',!strumming);
  hide('mic-field',!(strumming||pair&&id==='minute'));
  get('mic-field').lastChild!.textContent=pair?'Count with mic':'Mic timing';
  timingResults=[];get('timing').hidden=true;
  const settings=lastSettings=settingsStore.value;
  const config:TechniqueOptions={key,scale,box,tuning:soundingTuning(settings),capo:settings.capo,chord,otherChord,
   warmFret:Number(input('warm-fret').value),timingString:Number(select('timing-note').value),silentBars:Number(select('silent').value)||2};
  input('warm-fret').max=String(19-settings.capo);
  chords=pair?[techniqueChord(chord,config),techniqueChord(otherChord,config)]:
   strumming||fingerstyle||muting&&id==='dead'?[techniqueChord(chord,config),{name:otherChord,notes:[]}]:undefined;
  pattern=lead?(leadGroup==='Positions'?positionPattern(id,config):leadGroup==='Runs'?runPattern(id,box,config):lickPattern(id,config)):
   techniquePattern(techGroup,id,config,chords);
  pattern.metronome??='all';
  const isMinute=minute();
  hide('chords',!pair);
  hide('neck-scroll',isMinute);
  if(pair&&chords){
   const shared=id==='shared'?sharedFingers(...chords).map(pair=>pair.from.string):[];
   get('chords').innerHTML=chords.map(chord=>chordDiagram(chord,settings,shared)).join('');
  }
  get('title').textContent=pattern.title;
  get('description').textContent=pattern.description;
  hide('link',!pattern.move);
  hide('target',!(leadMoves&&id==='full'&&pattern.steps.length));
  hide('legend',id!=='connect');
  for(const control of ['prev','next','step-field','repeat-field','ramp-field'])hide(control,isMinute);
  hide('top-field',isMinute||!ramp);
  const frets=pattern.notes.map(n=>n.fret);
  const high=frets.length?Math.max(...frets):4,low=frets.length?Math.min(...frets):0;
  // Leave enough space to draw the pitch targets without squeezing a single-note exercise.
  const arrows=pattern.steps.flatMap(step=>step.voices.filter(v=>v.bend).map(v=>v.note.fret+v.bend!));
  const right=Math.min(22-settings.capo,Math.max(high,low+3,...arrows));
  fretWindow=[Math.max(0,Math.min(low,right-3)),right];
  get('neck-scroll').classList.toggle('lead-wide-neck',right-fretWindow[0]>10);
  renderTab();
  renderResult();
  updateHelp();
  stop();
  playButton.disabled=isMinute?!(chords?.every(c=>c.voicing)&&chord!==otherChord):!pattern.steps.some(step=>step.voices.length);
  if(playButton.disabled)status.textContent=isMinute&&chord===otherChord?'Choose two different chords.':pattern.help&&techGroup==='Fingerstyle'&&section==='technique'?pattern.help:'This exercise needs a different tuning or position.';
  start=-1;active=-2;next=-2;
  draw();
 }

 function stepBy(direction:number){
  if(minute()||!pattern.steps.length)return;
  stop();
  stepMode=true;input('step').checked=true;
  start=Math.max(0,Math.min(pattern.steps.length-1,start+direction));
  draw(start,start+1<pattern.steps.length?start+1:-1);
  const duration=Math.max(.25,(pattern.steps[start].ring??pattern.steps[start].beats)*60/bpm);
  void player.play(stepSound(pattern.steps[start],0,duration),duration,lastSettings.referenceA,false).catch(audioError);
  status.textContent='Step '+(start+1)+' of '+pattern.steps.length;
 }

 function animate(){
  animation=0;
  if(!running||!plan)return;
  const elapsed=Math.max(0,player.elapsed);
  const {intro,length,starts}=plan;
  if(scoring){
   // Mic timing: add the next pass of strums before it starts, then score what has been heard.
   if(scoring.loop)while(scoring.passes<Math.floor((elapsed-intro)/length)+1)addPass();
   settleTiming(elapsed);
  }
  if(elapsed<intro){
   setText(status,'Count-in · '+Math.max(1,Math.ceil((intro-elapsed)/(intro/barBeats))));
   draw(-1,0);
  }else if(minute()){
   const left=Math.max(0,Math.ceil(length-elapsed+intro))+' seconds left';
   if(counter){const n=counter.changes.count(audioRuntime.time-counter.began);setText(status,left+' · '+n+(n===1?' change':' changes'))}
   else setText(status,left);
  }else{
   const elapsedInPattern=(elapsed-intro)%length;
   const index=starts.findLastIndex(at=>at<=elapsedInPattern+.00003);
   const following=index+1<starts.length?index+1:repeat||ramp?0:-1;
   setText(status,'Playing · '+currentTempo+' BPM');
   // Strumming: sweep the strings in time with the latest strum, letting it fade through rests.
   let last=index;
   while(last>=0&&!pattern.steps[last]?.strum)last--;
   const step=pattern.slots&&last>=0?pattern.steps[last]:undefined;
   const since=elapsedInPattern-(starts[last]??0);
   const strum=step?.stroke&&since<SWEEP_SECONDS+SWEEP_FADE?{direction:step.stroke,t:since,accent:step.accent}:undefined;
   neck.sweep(strum,false);
   if(pattern.steps[index]?.silentGuide)draw();
   else draw(index,following);
   neck.sweep(strum);
  }
  cancelAnimationFrame(animation);
  animation=requestAnimationFrame(animate);
 }

 function startPlayback(){
  stop();
  if(stepMode&&!minute()){stepBy(1);return}
  draw();
  const id=runId;
  running=true;
  completedMinute=false;micHeard=undefined;
  playButton.textContent='Stop';
  setText(status,'Starting sound');
  const isMinute=minute();
  const scoreTime=testMode?1.4:60;
  const mic=listening()||counting();
  // Measure the delay afresh each run: headphones may have been plugged in or out.
  if(mic){clearTiming();calibration=undefined}
  const startBlock=(repeats:number)=>{
   if(id!==runId)return;
   const tempo=ramp&&!isMinute?repeatTempo(bpm,top,repeats):bpm;
   currentTempo=half&&section==='technique'&&techGroup==='Strumming'?tempo/2:tempo;
   // With the mic on, the count-in measures the delay to the mic, and only the click plays so the mic hears just you.
   const block=practiceSound(pattern,currentTempo,(countIn||mic)&&repeats===0,isMinute?scoreTime:undefined);
   const accelerating=!isMinute&&ramp&&tempo<top;
   const loop=!isMinute&&(repeat||ramp);
   plan=block;
   cancelAnimationFrame(animation);
  animation=0;
   // Counting changes: only the count-in clicks, then quiet, so the mic hears nothing but you.
   const heardEvents=block.events.filter(e=>e.tone==='tick'&&(!isMinute||e.at<block.intro-1e-6));
   void player.play(mic?heardEvents:block.events,block.intro+block.length,lastSettings.referenceA,loop,{
    from:block.intro,repetitions:accelerating?2:undefined,complete:()=>{
     if(id!==runId)return;
     if(scoring)settleTiming(audioRuntime.time-scoring.began);
     if(accelerating){
      // Keep hearing the old block's last strums briefly while the faster block starts.
      const old=retiring=scoring;
      if(old)window.setTimeout(()=>{if(id===runId&&retiring===old){settleTiming(Infinity,old);retiring=undefined}},450);
      startBlock(repeats+2);return;
     }
     if(mic){
      // Keep listening a moment so the last strum is heard, then finish.
      running=false;cancelAnimationFrame(animation);animation=0;
      window.setTimeout(()=>{
       if(id!==runId)return;
       const heard=counter?.changes.count(Infinity);
       settleTiming(Infinity);stop();start=-1;draw();
       if(isMinute){
        finishMinute(heard);
        if(heard===undefined)status.textContent='Time’s up. The mic could not count this time, so enter your own number.';
       }
      },450);
      return;
     }
     stop();start=-1;draw();
     if(isMinute)finishMinute();
    }
   }).then(()=>{if(id===runId){if(mic){if(isMinute)beginCounting(block);else beginScoring(block,loop,repeats===0)}cancelAnimationFrame(animation);animation=0;animate()}})
    .catch(()=>{if(id===runId)audioError()});
  };
  renderResult();
  if(!mic){startBlock(0);return}
  if(strumTake){listener.prepare().then(()=>startBlock(0),audioError);return}
  setText(status,'Asking for the microphone');
  listener.start().then(ok=>{if(ok&&id===runId)startBlock(0)}).catch(()=>{
   if(id!==runId)return;
   stop();draw();status.textContent=micMessage();
  });
 }

 function finishMinute(heard?:number){
  completedMinute=true;micHeard=heard;renderResult();input('change-count').focus({preventScroll:true});
  status.textContent='Time’s up';
 }

 /** One-minute changes with the mic: count strums from the end of the count-in to the end of the minute. */
 function beginCounting(block:ReturnType<typeof practiceSound>){
  const began=player.startedAt;
  if(began<0)return;
  const countIn=block.events.filter(e=>e.tone==='tick'&&e.at<block.intro-1e-6).map(e=>e.at);
  const changes=new ChangeCounter(countIn,block.intro,block.intro+block.length,listener.reportedDelay);
  counter={changes,began};
  listener.onOnset=onset=>changes.hear({time:onset.time-began,strength:onset.strength});
  if(strumTake)void listener.startTest(testChanges(block),began).catch(()=>{});
 }

 /** Testing only: four changes in the short test minute, one of them strummed twice, and one strum after time is up. */
 function testChanges(block:ReturnType<typeof practiceSound>){
  const rate=audioRuntime.context.sampleRate,samples=new Float32Array(Math.ceil((block.intro+block.length+1.5)*rate));
  const shapes=chords!.map(c=>c.notes),at=[.1,.45,.57,.85,1.25,block.length+.6];
  renderExerciseAudio(samples,rate,[...block.events.filter(e=>e.tone==='tick'&&e.at<block.intro-1e-6),
   ...at.flatMap((t,i)=>stepSound({beats:1,voices:shapes[[0,1,1,0,1,0][i]].map(note=>({note}))},block.intro+t,.9))],lastSettings.referenceA);
  return samples;
 }

 function chooseItem(id:string,restoreFocus=false){
  selected.set(group(),id);completedMinute=false;render();
  if(restoreFocus)items.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus({preventScroll:true});
 }
 groups.onclick=event=>{
  const name=(event.target as Element).closest<HTMLButtonElement>('[data-practice-group]')?.dataset.practiceGroup;
  if(!name)return;
  if(name!==group())beforeMove();
  if(section==='lead')leadGroup=name as LeadGroup;else techGroup=name as TechniqueGroup;
  completedMinute=false;render();
  groups.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus({preventScroll:true});
 };
 items.onclick=event=>{
  const id=(event.target as Element).closest<HTMLButtonElement>('[data-practice-item]')?.dataset.practiceItem;
  if(id&&id!==itemId())beforeMove();
  if(id)chooseItem(id,true);
 };
 select('item').onchange=()=>chooseItem(select('item').value);
 select('key').onchange=()=>{key=select('key').value;render()};
 select('scale').onchange=()=>{scale=select('scale').value as LeadScale;render()};
 select('box').onchange=()=>{box=Number(select('box').value);render()};
 select('chord').onchange=()=>{chord=select('chord').value as BeginnerChord;completedMinute=false;render()};
 select('other').onchange=()=>{otherChord=select('other').value as BeginnerChord;completedMinute=false;render()};
 select('pair').onchange=()=>{
  const pair=suggestedPairs[Number(select('pair').value)];
  if(select('pair').value&&pair){[chord,otherChord]=pair;completedMinute=false;render()}
 };
 select('silent').value='2';
 select('silent').onchange=render;
 select('timing-note').onchange=render;
 input('warm-fret').onchange=()=>{
  const el=input('warm-fret');el.value=String(Math.round(Math.max(1,Math.min(Number(el.max),Number(el.value)||5))));
  render();
 };
 input('tempo').onchange=()=>{
  bpm=clampTempo(Number(input('tempo').value));
  input('tempo').value=String(bpm);input('top').min=String(bpm);
  top=Math.max(top,bpm);input('top').value=String(top);stop();draw();
 };
 input('top').onchange=()=>{
  top=Math.max(bpm,clampTempo(Number(input('top').value),120));input('top').value=String(top);stop();draw();
 };
 input('count').onchange=()=>{countIn=input('count').checked;stop();draw()};
 input('repeat').onchange=()=>{
  repeat=input('repeat').checked;
  if(!repeat){ramp=false;input('ramp').checked=false;hide('top-field',true)}
  stop();draw();
 };
 input('half').onchange=()=>{half=input('half').checked;stop();draw()};
 input('mic').onchange=()=>{micOn=input('mic').checked;stop();renderTab();timingResults=[];get('timing').hidden=true;updateHelp();active=-2;draw()};
 input('step').onchange=()=>{stepMode=input('step').checked;stop();draw()};
 input('ramp').onchange=()=>{
  ramp=input('ramp').checked;
  if(ramp){repeat=true;input('repeat').checked=true}
  hide('top-field',!ramp);stop();draw();
 };
 input('fingers').onchange=()=>{fingers=input('fingers').checked;fingersBySection[section]=fingers;const previous=active,following=next;active=-2;draw(previous,following);updateHelp()};
 button('done').onclick=()=>{
  lastDay=practiceDay();
  void settingsStore.set({practiceProgress:togglePracticeDay(progress(),progressKey(itemId()),lastDay)});
 };
 button('link').onclick=()=>{
  if(!pattern.move)return;
  beforeMove();
  techGroup='Lead moves';selected.set(techGroup,pattern.move);box=0;switchTo('technique');
  get('title').tabIndex=-1;get('title').focus({preventScroll:true});
 };
 button('target').onclick=()=>{
  const targetStep=Math.max(0,active);
  stop();
  const bend=pattern.steps[targetStep].voices.find(voice=>voice.bend);
  if(!bend)return;
  draw(targetStep,targetStep+1<pattern.steps.length?targetStep+1:-1);
  void player.play([{midi:bend.note.midi+bend.bend!,at:0,duration:.6},
   voiceSound(bend,.73,1.15)],1.9,lastSettings.referenceA,false).catch(audioError);
  status.textContent='Target, then bend';
 };
 button('prev').onclick=()=>stepBy(-1);
 button('next').onclick=()=>stepBy(1);
 playButton.onclick=()=>{if(running){stop();draw()}else startPlayback()};
 const keyboard=(event:KeyboardEvent)=>{
  if(!activePanel||event.altKey||event.metaKey||event.ctrlKey||minute()||!(event.target instanceof HTMLElement)||
   event.target.closest('input,select,textarea,[contenteditable]')||!['ArrowLeft','ArrowRight'].includes(event.key))return;
  if(!host.contains(event.target)&&event.target!==document.body)return;
  event.preventDefault();stepBy(event.key==='ArrowRight'?1:-1);
 };
 window.addEventListener('keydown',keyboard);
 // When all sound is stopped (leaving the page, updating the app, the tuner starting), stop here too.
 const offStop=audioRuntime.onStop(()=>{if(running||scoring||counter)stop()});
 const dayTimer=window.setInterval(()=>{
  const day=practiceDay();
  if(day!==lastDay){lastDay=day;if(activePanel)updateList()}
 },1000);
 return {
  show(mode:Section){
   if(!activePanel||mode!==section){section=mode;activePanel=true;completedMinute=false;fingers=fingersBySection[mode];input('fingers').checked=fingers;render()}
   else{
    const settings=settingsStore.value;
    const {practiceProgress:oldProgress,...oldGuitar}=lastSettings;
    const {practiceProgress:newProgress,...newGuitar}=settings;
    if(JSON.stringify(oldGuitar)!==JSON.stringify(newGuitar))render();
    else if(oldProgress!==newProgress){lastSettings=settings;updateList()}
   }
  },
  /** Open One-minute changes with this chord first (from the Chords page). */
  changes(first:BeginnerChord){
   const partner=suggestedPairs.find(pair=>pair.includes(first));
   chord=first;
   if(otherChord===first)otherChord=partner?partner[0]===first?partner[1]:partner[0]:first==='A'?'D':'A';
   section='technique';techGroup='Chord changes';selected.set(techGroup,'minute');completedMinute=false;activePanel=false;
   switchTo('technique');
  },
  hide(){if(activePanel){activePanel=false;stop()}},
  /** Where the practice view is now, so the back arrow can return to it. */
  snapshot(){return {section,leadGroup,techGroup,selected:[...selected],chord,otherChord}},
  restore(saved:{section:Section;leadGroup:LeadGroup;techGroup:TechniqueGroup;selected:[string,string][];chord:BeginnerChord;otherChord:BeginnerChord}){
   stop();
   ({section,leadGroup,techGroup,chord,otherChord}=saved);
   selected.clear();for(const [key,value] of saved.selected)selected.set(key,value);
   completedMinute=false;fingers=fingersBySection[section];input('fingers').checked=fingers;
   if(activePanel)render();
  },
  destroy(){stop();offStop();listener.destroy();player.destroy();neck.destroy();window.clearInterval(dayTimer);window.removeEventListener('keydown',keyboard)}
 };
}
