import {barAt,barRange,barTempo,loopBars,pulseTempo,validBarBpm,validBarGrid,type BarGrid,type BarSelection,type Meter} from '../audio/barGrid';

export type WaveformMode='seek'|'anchor'|'select';
interface BarControls {
 time:()=>number;
 duration:()=>number;
 playing:()=>boolean;
 rate:()=>number;
 setGrid:(grid:BarGrid|null)=>void;
 applyLoop:(range:[number,number],seek:boolean)=>void;
 setMode:(mode:WaveformMode)=>void;
 save:()=>void;
}

export class SongBars{
 private readonly panel=document.querySelector<HTMLDetailsElement>('#song-bars')!;
 private readonly tempo=this.element<HTMLInputElement>('tempo');
 private readonly meter=this.element<HTMLSelectElement>('meter');
 private grid:BarGrid|null=null;
 private selection:BarSelection|null=null;
 private mode:WaveformMode='seek';
 private taps:number[]=[];
 private tapRate=1;
 get value(){return this.grid}

 constructor(private controls:BarControls){
  const compact=()=>window.matchMedia('(min-width:760px) and (max-width:950px) and (max-height:460px) and (orientation:landscape)').matches;
  this.panel.addEventListener('toggle',()=>{
   if(this.panel.open&&compact())this.panel.scrollIntoView({block:'start'});
  });
  this.element('mode-anchor').onclick=()=>this.setMode('anchor');
  this.element('mode-select').onclick=()=>this.setMode('select');
  this.tempo.addEventListener('change',()=>this.commitTempo());
  this.tempo.addEventListener('keydown',event=>{
   if(event.key==='Enter'){event.preventDefault();this.commitTempo()}
  });
  this.meter.addEventListener('change',()=>{
   const beats=this.beats;
   this.paintTempoUnit();
   if(this.grid){
    const tempo=this.tempo.valueAsNumber;
    this.update({...this.grid,beats,bpm:pulseTempo(validBarBpm(tempo,beats)?tempo:20,beats)});
    this.showTempo();
   }
  });
  this.element('tap').onclick=()=>this.tap();
  this.element('slower').onclick=()=>this.nudgeTempo(-1);
  this.element('faster').onclick=()=>this.nudgeTempo(1);
  this.element('anchor').onclick=()=>{
   const bpm=this.tempo.valueAsNumber;
   if(!validBarBpm(bpm,this.beats)){this.message('Enter a tempo or tap along first.');this.tempo.focus();return}
   const first=!this.grid;
   this.anchorAt(controls.time());
   if(first&&compact())window.scrollTo(0,0);
  };
  this.element('earlier').onclick=()=>this.nudge(-.01);
  this.element('later').onclick=()=>this.nudge(.01);
  this.element('clear').onclick=()=>{
   this.restore();
   this.panel.open=true;
   controls.save();
   this.tempo.focus();
  };
  for(const count of [1,2,4])this.element('loop-'+count).onclick=()=>{
   if(!this.grid)return;
   const first=barAt(this.grid,controls.time(),controls.duration());
   if(first===null){this.message('Move the playhead to a numbered bar to make a loop.');return}
   this.select(first,count);
  };
  this.element('previous').onclick=()=>this.shift(-1);
  this.element('next').onclick=()=>this.shift(1);
  this.restore();
 }

 private element<T extends HTMLElement=HTMLElement>(id:string){return document.getElementById('bars-'+id) as T}
 private get beats(){return Number(this.meter.value) as Meter}
 private message(text:string){this.element('status').textContent=text}
 private showTempo(){this.tempo.value=this.grid?String(Number(barTempo(this.grid).toFixed(2))):''}
 private paintTempoUnit(){
  const compound=this.beats===6;
  this.element('unit').textContent=compound?'♩. =':'BPM';
  this.element('meter-hint').hidden=!compound;
  this.tempo.min=compound?'6.6':'20';
  this.tempo.setAttribute('aria-label',compound?'Song tempo (dotted quarters per minute)':'Song tempo (BPM)');
 }
 private setMode(mode:WaveformMode){
  this.mode=mode;
  this.controls.setMode(mode);
  this.element('mode-anchor').setAttribute('aria-pressed',String(mode==='anchor'));
  this.element('mode-select').setAttribute('aria-pressed',String(mode==='select'));
 }
 anchorAt(anchor:number){
  const bpm=this.tempo.valueAsNumber;
  if(!validBarBpm(bpm,this.beats)){
   this.message('Enter a tempo or tap along first.');
   this.panel.open=true;
   this.tempo.focus();
   return;
  }
  this.update({bpm:pulseTempo(bpm,this.beats),beats:this.beats,anchor});
 }

 restore(grid?:BarGrid,start=0,end=0){
  this.grid=validBarGrid(grid)&&grid.anchor<=this.controls.duration()?grid:null;
  this.selection=this.grid?loopBars(this.grid,start,end):null;
  this.taps=[];
  this.meter.value=String(this.grid?.beats??4);
  this.showTempo();
  this.paintTempoUnit();
  this.controls.setGrid(this.grid);
  this.setMode(this.grid?(this.mode==='seek'?'select':this.mode):'seek');
  this.paint();
 }

 private paint(){
  const grid=this.grid,selection=this.selection;
  this.element('ready').hidden=this.element('tempo-nudge').hidden=this.element('adjust').hidden=!grid;
  if(!grid){this.message('Set the tempo, then place bar 1 at the playhead.');return}
  this.element('position').textContent='Bar 1 · '+grid.anchor.toFixed(2)+' s';
  this.element<HTMLButtonElement>('previous').disabled=!selection||selection.first<=selection.count;
  this.element<HTMLButtonElement>('next').disabled=!selection||
   !barRange(grid,{first:selection.first+selection.count,count:selection.count},this.controls.duration());
  const last=selection?selection.first+selection.count-1:0;
  const label=selection?selection.count===1?'Bar '+selection.first:'Bars '+selection.first+'–'+last:'Manual A/B';
  this.element('selected').textContent=label;
  this.message(selection?label+' selected.':'Use Select bars to choose a range, or loop from the playhead.');
 }

 private tap(){
  const rate=this.controls.playing()?this.controls.rate():1,now=performance.now();
  if(rate!==this.tapRate||now-(this.taps.at(-1)??0)>60_000/(20*rate)+200)this.taps=[];
  this.tapRate=rate;
  this.taps.push(now);
  this.taps=this.taps.slice(-5);
  if(this.taps.length<2){this.message('Keep tapping with the beat.');return}
  const bpm=Math.round(600_000*(this.taps.length-1)/((now-this.taps[0])*rate))/10;
  if(!validBarBpm(bpm,this.beats)){this.message('Keep tapping at a steady tempo.');return}
  this.tempo.value=String(bpm);
  this.commitTempo();
  if(!this.grid)this.message('Tempo set to '+bpm+' BPM. Place bar 1 at the playhead.');
 }

 private commitTempo(){
  const bpm=this.tempo.valueAsNumber;
  if(!validBarBpm(bpm,this.beats)){
   if(!this.tempo.value&&!this.grid)return;
   this.showTempo();
   this.message('Enter a tempo within the field’s range.');
   return;
  }
  const pulses=pulseTempo(bpm,this.beats);
  if(this.grid&&pulses!==this.grid.bpm)this.update({...this.grid,bpm:pulses});
 }

 private nudgeTempo(step:number){
  if(!this.grid)return;
  const bpm=(Math.round(barTempo(this.grid)*10)+step)/10;
  if(!validBarBpm(bpm,this.beats))return;
  this.tempo.value=String(bpm);
  this.update({...this.grid,bpm:pulseTempo(bpm,this.beats)});
 }

 private nudge(delta:number){
  if(!this.grid)return;
  const anchor=Math.max(0,Math.min(this.controls.duration(),this.grid.anchor+delta));
  if(anchor!==this.grid.anchor)this.update({...this.grid,anchor});
 }

 private update(grid:BarGrid){
  this.grid=grid;
  this.controls.setGrid(grid);
  if(this.mode==='seek')this.setMode('select');
  const range=this.selection&&barRange(grid,this.selection,this.controls.duration());
  if(range)this.controls.applyLoop(range,false);
  const lost=!!this.selection&&!range;
  this.paint();
  if(lost)this.message('The selected bars no longer fit at this tempo. Adjust the grid to restore that selection, or move A/B by hand.');
  this.controls.save();
 }

 manualLoop(){
  if(!this.selection)return;
  this.selection=null;
  this.paint();
  this.message('A/B points adjusted. Select bars again to use Previous or Next bars.');
 }

 select(first:number,count:number){
  if(!this.grid)return;
  const selection={first,count};
  const range=barRange(this.grid,selection,this.controls.duration());
  if(!range){this.message('There are not enough complete bars at that position.');return}
  this.selection=selection;
  this.controls.applyLoop(range,true);
  this.paint();
 }

 private shift(direction:number){
  if(this.selection)this.select(this.selection.first+direction*this.selection.count,this.selection.count);
 }
}
