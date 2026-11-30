import {bendWord} from '../guitar/technique';
import {laneTicks,layoutLane,loopEdges,markExtent,noteNear,prepareLane,timeAtX,ZOOM_STEPS,type Lane,type LaneItem,type LaneNote,type LaneView} from '../learn/tabLane';

import {alpha,isDay,onTheme,tok} from './theme';
let PAPER='#050816',INK='#F4F7FF',SOFT='#8EA2C8',HOT='#FF6B2B',ON_HOT='#090C18',SYNC='#00E5FF',LINE='rgba(96,165,250,0.16)',STRING='rgba(96,165,250,0.16)',LABEL='#8EA2C8',WAVE='rgba(0,229,255,0.18)';
onTheme(()=>{
 if(typeof document==='undefined')return;
 PAPER=tok('--bg-canvas')||'#050816';
 INK=tok('--text-primary')||'#F4F7FF';
 SOFT=LABEL=tok('--text-muted')||'#8EA2C8';
 HOT=tok('--accent-hot')||'#FF6B2B';
 ON_HOT=tok('--accent-hot-text')||'#090C18';
 SYNC=tok('--accent-sync')||'#00E5FF';
 LINE=STRING=tok('--border-subtle')||'rgba(96,165,250,0.16)';
 WAVE=tok('--wave-color')||'rgba(0,229,255,0.18)';
});
const UI='"Inter","Segoe UI",system-ui,sans-serif';
const NUM='"JetBrains Mono",ui-monospace,monospace';
const DISPLAY='"JetBrains Mono",ui-monospace,monospace';
const STRINGS=['e','B','G','D','A','E'];

/** Draws the tab lane and turns clicks and drags on it into seeks. All layout comes from learn/tabLane. */
export class TabLaneCanvas{
 zoom=1;
 loopOn=true;
 /** Faint waveform drawn behind the tab when the waveform switch is on. */
 wave:AudioBuffer|null=null;
 private peakOf:AudioBuffer|null=null;private peakValue=1;
 /** Loudest sample of the song, so quiet and loud songs both draw a full, soft waveform as in the drawing. */
 private wavePeak(){if(this.wave&&this.peakOf!==this.wave){this.peakOf=this.wave;const d=this.wave.getChannelData(0);let m=0;for(let i=0;i<d.length;i+=64)m=Math.max(m,Math.abs(d[i]));this.peakValue=m||1}return this.peakValue}
 onSeek=(_time:number)=>{};
 /** A click on a note picks it for tap-to-sync. */
 onSelect=(_note:LaneNote)=>{};
 /** The note picked for tap-to-sync, by its time in the notes file and its string row. */
 selected:{tab:number;row:number}|null=null;
 /** Sync points as times in the recording, drawn as small markers. */
 markers:{time:number;label:string}[]=[];
 /** Stretches of the recording (seconds) where the tab's timing could not be checked. */
 unconfirmed:[number,number][]=[];
 private notes:LaneNote[]=[];
 private lane:Lane|null=null;
 private laneKey='';
 private view:LaneView={items:[],nowX:0};
 private width=0;private lastTime=0;private duration=0;
 private drag:{x:number;time:number;moved:boolean}|null=null;
 private inset=66;private insetKey='';
 constructor(private canvas:HTMLCanvasElement){
  if(typeof document!=='undefined'&&document.fonts)void document.fonts.load('700 27px "JetBrains Mono"').catch(()=>{});
  canvas.addEventListener('pointerdown',e=>this.down(e));
  canvas.addEventListener('pointermove',e=>this.move(e));
  canvas.addEventListener('pointerup',e=>this.up(e));
  canvas.addEventListener('pointercancel',()=>{this.drag=null;canvas.classList.remove('dragging')});
 }
 /** Per-song base scroll speed (px/s) anchored around ZOOM_STEPS (100/140/190), gently adapted to note density without rushing. */
 private songPps:number=ZOOM_STEPS[1];
 get pps(){const v=Math.round(this.songPps*[.75,1,1.35][this.zoom]!);this.canvas.dataset.pps=String(v);return v}
 set(notes:LaneNote[]){
  this.notes=notes;this.laneKey='';
  const gaps:number[]=[],last:number[]=Array(6).fill(-1);
  for(const n of notes){const b=last[n.row];if(b>=0&&n.start-b>.01)gaps.push(n.start-b);last[n.row]=n.start}
  gaps.sort((a,b)=>a-b);
  const g=gaps.length?gaps[Math.floor(gaps.length*.1)]:1;
  this.songPps=Math.max(110,Math.min(180,26/g));
 }

 private x(e:PointerEvent){return e.clientX-this.canvas.getBoundingClientRect().left}
 private down(e:PointerEvent){
  if(e.button!==0||!this.notes.length)return;
  this.drag={x:this.x(e),time:this.lastTime,moved:false};
  this.canvas.setPointerCapture?.(e.pointerId);
 }
 private move(e:PointerEvent){
  const d=this.drag;if(!d)return;
  const dx=this.x(e)-d.x;
  if(!d.moved&&Math.abs(dx)<5)return;
  if(!d.moved){d.moved=true;this.canvas.classList.add('dragging')}
  this.seek(d.time-dx/this.pps);
 }
 private up(e:PointerEvent){
  const d=this.drag;this.drag=null;
  this.canvas.classList.remove('dragging');
  if(!d||d.moved)return;
  const x=this.x(e),near=noteNear(this.view,x);
  if(near){this.selected={tab:near.note.tab,row:near.note.row};this.onSelect(near.note)}
  this.seek(near?near.note.start:timeAtX(x,this.lastTime,this.width,this.pps));
 }
 private seek(time:number){this.onSeek(Math.max(0,this.duration>0?Math.min(this.duration,time):time))}

 private prepared(digit:number){
  const key=this.pps+':'+digit.toFixed(2);
  if(!this.lane||this.laneKey!==key||this.lane.notes!==this.notes){
   this.lane=prepareLane(this.notes,this.pps,digit,10);
   this.laneKey=key;
  }
  return this.lane;
 }

 /** Room above the strings for the small controls that sit on the plate; narrow screens put them above the plate instead. */
 private laneTop(w:number,h:number){
  const key=w+'x'+h;
  if(key!==this.insetKey){this.insetKey=key;this.inset=parseFloat(getComputedStyle(this.canvas).getPropertyValue('--lane-top'))||66}
  return this.inset;
 }

 draw(time:number,loop:{start:number;end:number},duration:number){
  const c=this.canvas,w=c.clientWidth,h=c.clientHeight,d=devicePixelRatio||1;
  if(!w||!h)return;
  if(c.width!==Math.round(w*d)||c.height!==Math.round(h*d)){c.width=Math.round(w*d);c.height=Math.round(h*d)}
  const x=c.getContext('2d')!;x.setTransform(d,0,0,d,0,0);
  this.width=w;this.lastTime=time;this.duration=duration;

  const gutter=w<520?30:56,top=this.laneTop(w,h),ruler=8,pmBand=14;
  const rowH=(h-top-ruler-pmBand)/6;
  const font=Math.max(18,Math.min(27,Math.round(rowH*.72)));
  x.font='700 '+font+'px '+NUM;
  const digit=x.measureText('0').width;
  const lane=this.prepared(digit);
  const view=this.view=layoutLane(lane,time,w);
  const nowX=view.nowX,rowY=(row:number)=>top+(row+.5)*rowH,bottom=top+6*rowH;

  x.fillStyle=PAPER;x.fillRect(0,0,w,h);
  if(this.wave&&this.wave.length>0){
   const data=this.wave.getChannelData(0),rate=this.wave.sampleRate,mid=top+rowH*2.5,span=this.pps*3;
   x.strokeStyle=WAVE;x.lineWidth=2;x.beginPath();
   for(let px=gutter;px<w;px+=3){const t0=time+(px-nowX)/this.pps,t1=t0+3/this.pps;if(t1<0||t0>duration)continue;const from=Math.max(0,Math.floor(t0*rate)),to=Math.min(data.length,Math.floor(t1*rate));let peak=0;const stride=Math.max(1,Math.floor((to-from)/24));for(let j=from;j<to;j+=stride)peak=Math.max(peak,Math.abs(data[j]));const hh=(10+Math.pow(peak/this.wavePeak(),.7)*rowH*2.2)*(.85+.15*Math.sin(px*.013));x.moveTo(px,mid-hh);x.lineTo(px,mid+hh)}
   x.stroke();void span;
  }

  // Time ruler along the bottom, and the loop between A and B.
  const ticks=laneTicks(time,w,this.pps,duration);
  x.font='500 14px '+UI;x.textAlign='center';x.textBaseline='alphabetic';
  for(const t of [] as typeof ticks){
   if(t.x<gutter)continue;
   x.strokeStyle=t.label?SOFT:LINE;x.lineWidth=t.label?1.4:1;
   x.beginPath();x.moveTo(t.x,h-ruler+2);x.lineTo(t.x,h-ruler+(t.label?10:6));x.stroke();
   if(t.label){x.fillStyle=LABEL;x.fillText(t.label,t.x,h-7)}
  }
    const edges=loopEdges(loop,duration,time,w,this.pps);
  if(false&&edges.length===2){
   x.fillStyle=alpha(HOT,.12);
   const a=Math.max(gutter,edges[0].x),b=Math.min(w,edges[1].x);
   if(b>a)x.fillRect(a,top-4,b-a,bottom-top+8);
  }

  // Stretches where the tab's timing could not be checked, lightly shaded.
  let shownUnchecked=false;
  for(const [from,to] of this.unconfirmed){
   const a=Math.max(gutter,nowX+(from-time)*this.pps),b=Math.min(w,nowX+(to-time)*this.pps);
   if(b<=a)continue;
   x.fillStyle=isDay()?'rgba(10,17,40,.04)':'rgba(255,255,255,.04)';x.fillRect(a,top-4,b-a,bottom-top+8);
   if(!shownUnchecked&&b-a>150){
    shownUnchecked=true;
    x.fillStyle=SOFT;x.font='500 13px '+UI;x.textAlign='left';x.textBaseline='alphabetic';
    x.fillText('timing not checked here',a+8,h-ruler-4);
   }
  }

  // The six string lines.
  x.strokeStyle=STRING;x.lineWidth=1.6;
  for(let row=0;row<6;row++){const y=Math.round(rowY(row))+.5;x.beginPath();x.moveTo(gutter,y);x.lineTo(w,y);x.stroke()}

  // Notes, clipped so nothing runs under the string names. Past first, then upcoming, then the sounding notes on top.
  x.save();x.beginPath();x.rect(gutter,0,w-gutter,h);x.clip();
  for(const state of ['past','future','now'] as const){
   for(const item of view.items)if(item.state===state)this.note(x,item,rowY(item.row),font,digit);
   // Marks go over the numbers of the same group, so a neighbour's paper patch never hides them.
   for(const item of view.items)if(item.state===state)this.marks(x,item,rowY(item.row),font,digit,rowH,bottom);
  }
  x.restore();

  // The note picked for tap-to-sync: a ring around it.
  const picked=this.selected;
  if(picked){
   for(const item of view.items){
    if(item.note.tab!==picked.tab||item.note.row!==picked.row)continue;
    const width=Math.max(item.note.label.length*digit,digit),y=rowY(item.row);
    x.strokeStyle=INK;x.lineWidth=2.5;x.setLineDash([4,3]);x.beginPath();
    x.roundRect(item.x-width/2-9,y-font*.56-3,width+18,font*1.12+6,font*.4);x.stroke();x.setLineDash([]);
    break;
   }
  }

  // Soft band over the now line (over the notes, so their paper patches do not show as boxes), then the line itself.
  x.fillStyle=alpha(SYNC,.18);x.beginPath();x.roundRect(Math.max(gutter,nowX-6),top-4,12,bottom-top+8,6);x.fill();

  x.strokeStyle=SYNC;x.lineWidth=2.5;x.beginPath();x.moveTo(nowX,top-4);x.lineTo(nowX,h);x.stroke();
  const badgeW=44,badgeH=18,badgeY=Math.max(4,top-26);
  x.fillStyle=SYNC;x.beginPath();x.roundRect(nowX-badgeW/2,badgeY,badgeW,badgeH,5);x.fill();
  x.fillStyle=isDay()?'#FFFFFF':'#04101A';x.font='700 11px '+DISPLAY;x.textAlign='center';x.textBaseline='middle';x.fillText('NOW',nowX,badgeY+badgeH/2+0.5);x.textBaseline='alphabetic';

  // Sync points: a small flag on the ruler edge and a dotted line through the strings.
  for(const [number,m] of this.markers.entries()){
   const mx=nowX+(m.time-time)*this.pps;
   if(mx<gutter||mx>w+8)continue;
   x.strokeStyle=INK;x.lineWidth=1.5;x.setLineDash([2,4]);x.beginPath();x.moveTo(mx,top-4);x.lineTo(mx,bottom+4);x.stroke();x.setLineDash([]);
   x.fillStyle=INK;x.beginPath();x.moveTo(mx,bottom+4);x.lineTo(mx-7,bottom+16);x.lineTo(mx+7,bottom+16);x.closePath();x.fill();
   x.fillStyle=PAPER;x.font='700 10px '+UI;x.textAlign='center';x.textBaseline='alphabetic';x.fillText(String(number+1),mx,bottom+14.5);
  }

  x.textAlign='center';
  for(const e of [] as typeof edges){
   if(!e.visible||e.x<gutter)continue;
   x.strokeStyle=alpha(HOT,.6);x.lineWidth=2;x.beginPath();x.moveTo(e.x,top-4);x.lineTo(e.x,bottom+4);x.stroke();
  }

  // String names on the left.
  x.fillStyle=PAPER;x.fillRect(0,0,gutter,h-ruler+3);
  x.fillStyle=LABEL;x.font='600 '+Math.max(15,Math.min(20,font-4))+'px '+NUM;x.textAlign='center';x.textBaseline='middle';
  for(const [row,name] of STRINGS.entries())x.fillText(name,gutter/2,rowY(row)+1);
  x.textBaseline='alphabetic';
  return view;
 }

  private note(x:CanvasRenderingContext2D,item:LaneItem,y:number,font:number,digit:number){
  const n=item.note,now=item.state==='now',past=item.state==='past';
  const text=n.label,width=Math.max(text.length*digit,digit),half=width/2;
  x.save();
  x.globalAlpha=past?.35:1;
  x.textAlign='center';x.textBaseline='middle';
  const padX=now?8:5,padY=font*.56;
  x.font='700 '+font+'px '+NUM;
  if(now){
   const pillW=width+padX*2,pillH=padY*2;
   x.save();
   x.shadowColor=alpha(HOT,.45);x.shadowBlur=14;
   x.fillStyle=HOT;x.beginPath();x.roundRect(item.x-pillW/2,y-pillH/2,pillW,pillH,7);x.fill();
   x.restore();
   x.fillStyle=ON_HOT;x.fillText(text,item.x,y+1);
  }else{
   // A canvas-coloured halo round the digits breaks the string line behind them, with no visible box.
   x.strokeStyle=PAPER;x.lineWidth=10;x.lineJoin='round';x.strokeText(text,item.x,y+1);
   x.fillStyle=INK;x.fillText(text,item.x,y+1);
  }
  void half;
  x.restore();
 }

 private marks(x:CanvasRenderingContext2D,item:LaneItem,y:number,font:number,digit:number,rowH:number,bottom:number){
  const n=item.note,now=item.state==='now',past=item.state==='past';
  const text=n.label,width=Math.max(text.length*digit,digit),half=width/2;
  const vibrato=n.technique.includes('vibrato'),slide=n.technique.includes('slide');
  if(!n.technique.length)return;
  x.save();
  x.globalAlpha=past?.35:1;
  x.textAlign='center';x.textBaseline='middle';
  const padX=now?7:5;
  let after=item.x+half+padX+2;
  const small=Math.max(14,Math.round(font*.7));
  if(vibrato){
   x.strokeStyle=HOT;x.lineWidth=2.4;x.beginPath();
   const x0=after+1,amp=4;
   x.moveTo(x0,y);
   for(let i=1;i<=16;i++)x.lineTo(x0+i*digit*.075,y+Math.sin(i/16*Math.PI*4)*amp);
   x.stroke();after=x0+digit*1.2;
  }
  if(slide){
   x.strokeStyle=INK;x.lineWidth=2.2;x.beginPath();
   x.moveTo(after,y+font*.34);x.lineTo(after+digit*.5,y-font*.34);x.stroke();
  }
  if(n.technique.includes('bend')){
   // An arrow rising from the number, with the size of the bend at its tip.
   const ax=item.x+half+padX,tipY=Math.max(small+6,y-rowH+6),base=y-font*.25,tx=ax+digit*1.1;
   x.strokeStyle=HOT;x.fillStyle=HOT;x.lineWidth=2.4;x.lineJoin='round';
   x.beginPath();x.moveTo(ax,base);x.quadraticCurveTo(tx,base-font*.1,tx,tipY+6);x.stroke();
   x.beginPath();x.moveTo(tx,tipY-1);x.lineTo(tx-5,tipY+8);x.lineTo(tx+5,tipY+8);x.closePath();x.fill();
   x.font='600 '+Math.round(font*.9)+'px '+UI;x.fillStyle=INK;x.textAlign='center';x.textBaseline='alphabetic';
   const word='b',wy=tipY-6;void bendWord;
   x.strokeStyle=PAPER;x.lineWidth=5;x.strokeText(word,tx+2,wy);
   x.fillText(word,tx+2,wy);
   x.textAlign='center';
  }
  if(item.slurFrom!==undefined&&(n.technique.includes('hammer')||n.technique.includes('pull'))){
   // A slur from the previous note on this string, marked h (hammer-on) or p (pull-off).
   const from=Math.max(item.slurFrom,item.x-digit*12),lift=y-font*.5-2,peak=lift-Math.min(7,3+(item.x-from)*.05);
   x.strokeStyle=SOFT;x.lineWidth=1.8;x.beginPath();x.moveTo(from+3,lift);x.quadraticCurveTo((from+item.x)/2,peak-4,item.x-3,lift);x.stroke();
   x.font='italic 700 '+small+'px '+UI;x.fillStyle=SOFT;
   const word=n.technique.includes('hammer')?'h':'p',mid=(from+item.x)/2;
   x.strokeStyle=PAPER;x.lineWidth=4;x.strokeText(word,mid,peak-2);x.fillText(word,mid,peak-2);
  }
  if(n.technique.includes('palm_mute')){
   x.font='700 '+small+'px '+UI;x.fillStyle=INK;x.textAlign='left';x.textBaseline='alphabetic';
   const py=bottom+small+2,pw=x.measureText('PM').width;
   x.fillText('PM',item.x-half,py);
   const end=Math.max(item.tailX,item.x-half+pw+6);
   x.strokeStyle=INK;x.lineWidth=1.5;x.setLineDash([3,3]);x.beginPath();x.moveTo(item.x-half+pw+4,py-small*.35);x.lineTo(end,py-small*.35);x.stroke();x.setLineDash([]);
  }
  x.restore();
 }
}
