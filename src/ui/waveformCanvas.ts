import type {MappedNote} from '../guitar/fretboardMapper';
import {barAt,barMarkers,barStart,type BarGrid} from '../audio/barGrid';
import {closestHandle,loopViewport,MIN_LOOP} from './loopRegion';
import type {WaveformMode} from '../learn/bars';
import {alpha,onTheme,tok} from './theme';
let MUTED='#8EA2C8',INK='#F4F7FF',IDLE='rgba(96,165,250,0.36)',RULE='rgba(96,165,250,0.16)',HOT='#FF6B2B',HOT_START='#FF8A2B',HOT_END='#FF4D1A',SOFT='#C5D4F0',SYNC='#00E5FF',ON_ACCENT='#090C18',SURFACE='#0D142C',ELEVATED='#151F42';
onTheme(()=>{
 if(typeof document==='undefined')return;
 SURFACE=tok('--bg-surface')||'#0D142C';
 ELEVATED=tok('--bg-elevated')||'#151F42';
 INK=tok('--text-primary')||'#F4F7FF';
 SOFT=tok('--text-secondary')||'#C5D4F0';
 MUTED=tok('--text-muted')||'#8EA2C8';
 RULE=tok('--border-subtle')||'rgba(96,165,250,0.16)';
 IDLE=tok('--border-strong')||'rgba(96,165,250,0.36)';
 HOT=tok('--accent-hot')||'#FF6B2B';
 HOT_START=tok('--accent-hot-start')||'#FF8A2B';
 HOT_END=tok('--accent-hot-end')||'#FF4D1A';
 ON_ACCENT=tok('--accent-hot-text')||'#090C18';
 SYNC=tok('--accent-sync')||'#00E5FF';
});
const UI='"Inter","Segoe UI",system-ui,sans-serif';
const MONO='"JetBrains Mono",ui-monospace,monospace';
const clockText=(t:number)=>String(Math.floor(t/60)).padStart(2,'0')+':'+String(Math.floor(t%60)).padStart(2,'0');
export class WaveformCanvas {
 buffer:AudioBuffer|null=null;durationOverride=0; notes:MappedNote[]=[]; start=0; end=0;
 bars:BarGrid|null=null;
 mode:WaveformMode='seek';
 /** The scrub band: a thin line with a knob over the whole song. Off, it is the full waveform. */
 band=false;
 /** Loop switched on: the A and B handles and the amber span only show then. */
 loopOn=true;
 onSeek=(t:number)=>{}; onLoop=(a:number,b:number)=>{}; onBars=(first:number,count:number)=>{}; onAnchor=(time:number)=>{};
 private drag:''|'a'|'b'|'seek'|'bars'|'anchor'='';
 private barDrag:{first:number;last:number}|null=null;
 private pointerId:number|null=null;
 private viewport:[number,number]|null=null;
 constructor(private canvas:HTMLCanvasElement){
  canvas.addEventListener('pointerdown',e=>{
   if(!this.buffer||this.pointerId!==null||e.button!==0)return;
   const rect=canvas.getBoundingClientRect();
   const whole=this.band&&(!this.loopOn||(this.start<=.05&&this.end>=(this.buffer.duration||0)-.05));
   const handle=whole?null:closestHandle(e.clientX-rect.left,this.x(this.start),this.x(this.end),this.band?22:12);
   const mode=this.mode==='select'?'bars':this.mode;
   this.drag=!this.band&&mode!=='seek'&&e.clientY-rect.top>18?mode:handle??(this.band?'seek':mode);
   this.pointerId=e.pointerId;
   canvas.setPointerCapture(e.pointerId);
   this.move(e);
  });
  canvas.addEventListener('pointermove',e=>{if(e.pointerId===this.pointerId)this.move(e)});
  canvas.addEventListener('pointerup',e=>{
   if(e.pointerId!==this.pointerId)return;
   if(this.drag==='bars'){
    this.move(e);
    const range=this.barDrag;
    if(range)this.onBars(Math.min(range.first,range.last),Math.abs(range.last-range.first)+1);
   }else if(this.drag==='anchor')this.onAnchor(this.pointer(e));
   this.finishDrag();
  });
  for(const event of ['pointercancel','lostpointercapture'] as const)canvas.addEventListener(event,e=>{
   if(e.pointerId===this.pointerId)this.finishDrag();
  });
 }
 private finishDrag(){this.drag='';this.barDrag=null;this.pointerId=null}
 zoomToLoop(){if(this.buffer)this.viewport=loopViewport(this.start,this.end,this.buffer.duration)}
 followLoop(){if(this.viewport)this.zoomToLoop()}
 showWholeTrack(){this.viewport=null}
 get view():[number,number]{if(this.band)return [0,this.buffer?.duration||this.durationOverride||16];return this.viewport||[0,this.buffer?.duration||this.durationOverride||16]}
 private get pad(){return this.band?(this.canvas.clientWidth<700?28:56):0}
 private x(t:number){const [a,b]=this.view,p=this.pad;return p+(t-a)/(b-a)*(this.canvas.clientWidth-2*p)}
 private pointer(e:PointerEvent){const rect=this.canvas.getBoundingClientRect(),[a,b]=this.view;const p=this.pad;return a+Math.max(0,Math.min(1,(e.clientX-rect.left-p)/(rect.width-2*p)))*(b-a)}
 private move(e:PointerEvent){
  const t=this.pointer(e),min=Math.min(MIN_LOOP,this.buffer?.duration||MIN_LOOP);
  if(this.drag==='bars'&&this.bars){
   const duration=this.buffer!.duration;
   const last=barAt(this.bars,t,duration);
   if(last!==null&&(this.barDrag||e.type==='pointerdown'))this.barDrag={first:this.barDrag?.first??last,last};
  }else if(this.drag==='a'){
   this.start=Math.max(0,Math.min(t,this.end-min));this.onLoop(this.start,this.end);
  }else if(this.drag==='b'){
   this.end=Math.min(this.buffer!.duration,Math.max(t,this.start+min));this.onLoop(this.start,this.end);
  }else if(this.drag==='seek')this.onSeek(t);
 }
 private drawBand(x:CanvasRenderingContext2D,w:number,h:number,time:number,duration:number){
  const p0=this.pad,bw=w-2*p0,px=(t:number)=>this.x(t);
  const barTop=Math.max(8,Math.min(14,Math.round((h-40)/2))),barH=Math.max(18,Math.min(24,Math.round(h*.33)));
  x.fillStyle=ELEVATED;x.strokeStyle=RULE;x.lineWidth=1;x.beginPath();x.roundRect(p0+.5,barTop+.5,bw-1,barH-1,6);x.fill();x.stroke();
  x.fillStyle=IDLE;for(let i=1;i<24;i++)x.fillRect(Math.round(p0+i/24*bw),barTop+5,1,barH-10);
  const whole=this.start<=.05&&this.end>=duration-.05,showLoop=this.loopOn&&!whole&&this.end>this.start;
  x.font='500 13px '+MONO;x.textBaseline='alphabetic';
  const labelY=Math.min(h-6,barTop+barH+20);
  const labelAt=(text:string,at:number,align:CanvasTextAlign,color=MUTED,font='500 13px '+MONO)=>{x.font=font;x.fillStyle=color;x.textAlign=align;x.fillText(text,at,labelY)};
  const aX=showLoop?px(this.start):0,bX=showLoop?Math.max(aX+6,px(this.end)):0;
  if(!showLoop||aX-p0>64)labelAt(clockText(0),p0,'left');if(!showLoop||w-p0-bX>64)labelAt(clockText(duration),w-p0,'right');
  if(showLoop){
   const a=px(this.start),b=Math.max(a+6,px(this.end));
   const g=x.createLinearGradient(a,barTop,b,barTop);g.addColorStop(0,alpha(HOT,.22));g.addColorStop(1,alpha(SYNC,.22));
   x.fillStyle=g;x.fillRect(a,barTop+2,b-a,barH-4);x.fillStyle=HOT;x.fillRect(a,barTop+2,2,barH-4);x.fillRect(b-2,barTop+2,2,barH-4);
   labelAt(clockText(this.start),a,'center');labelAt(clockText(this.end),b,'center');
   if(b-a>260)labelAt('LOOP ON · drag A or B',(a+b)/2,'center',HOT,'600 12px '+MONO);
  }
  const head=Math.max(p0,Math.min(w-p0,px(time)));
  x.save();x.shadowColor=alpha(SYNC,.45);x.shadowBlur=10;
  x.fillStyle=SYNC;x.beginPath();x.roundRect(head-2,barTop-3,4,barH+6,2);x.fill();
  x.restore();
  if(showLoop){
   const handleTop=Math.max(2,barTop-6),handleH=barH+12;
   for(const [t,label] of [[this.start,'A'],[this.end,'B']] as const){
    const hx=px(t),g=x.createLinearGradient(0,handleTop,0,handleTop+handleH);g.addColorStop(0,HOT_START);g.addColorStop(1,HOT_END);
    x.save();x.shadowColor=alpha(HOT,.38);x.shadowBlur=14;x.shadowOffsetY=4;x.fillStyle=g;x.beginPath();x.roundRect(hx-14,handleTop,28,handleH,8);x.fill();x.restore();
    x.fillStyle=ON_ACCENT;x.font='700 14px '+MONO;x.textAlign='center';x.textBaseline='middle';x.fillText(label,hx,handleTop+handleH/2+1);x.textBaseline='alphabetic';
   }
  }
 }
 draw(time:number){
  const c=this.canvas,w=c.clientWidth,h=c.clientHeight,d=devicePixelRatio||1;
  if(c.width!==w*d||c.height!==h*d){c.width=w*d;c.height=h*d}
  const x=c.getContext('2d')!;x.setTransform(d,0,0,d,0,0);x.clearRect(0,0,w,h);
  const [v0,v1]=this.view,px=(t:number)=>this.x(t);
  if(c.dataset.viewEnd!==String(v1))c.dataset.viewEnd=String(v1);
  if(this.band){this.drawBand(x,w,h,time,v1);return}
  x.fillStyle=alpha(HOT,.14);x.fillRect(px(this.start),0,Math.max(10,px(this.end)-px(this.start)),h);
  if(this.bars&&this.barDrag){
   const {first,last}=this.barDrag;
   const a=px(barStart(this.bars,Math.min(first,last))),b=px(barStart(this.bars,Math.max(first,last)+1));
   x.fillStyle=alpha(HOT,.3);x.fillRect(a,18,b-a,h-18);
  }
  const a=this.buffer?.getChannelData(0),duration=this.buffer?.duration||this.durationOverride||16;
  const traceTop=this.bars?39:0,traceHeight=this.bars?Math.max(0,h-traceTop-8):h-6;
  const middle=traceTop+traceHeight/2;
  const playedTo=px(time);
  for(let i=0;i<w-2;i+=4){let peak=0;if(a){const from=Math.floor((v0+i/w*(v1-v0))/duration*a.length),to=Math.min(a.length,Math.floor((v0+(i+4)/w*(v1-v0))/duration*a.length));for(let j=from;j<to;j+=Math.max(1,Math.floor((to-from)/60)))peak=Math.max(peak,Math.abs(a[j]))}else peak=.05+Math.sin(i*.15)**2*.14;x.fillStyle=i<playedTo?INK:IDLE;const bar=Math.max(3,Math.min(traceHeight,peak*traceHeight*.9));x.beginPath();x.roundRect(i,middle-bar/2,2.6,bar,1.3);x.fill()}
  x.fillStyle=RULE;x.fillRect(0,h-5,w,3);
  for(const n of this.notes){if(n.startTime+n.duration<v0||n.startTime>v1)continue;x.fillStyle=HOT;x.fillRect(px(n.startTime),h-5,Math.max(1,px(n.startTime+n.duration)-px(n.startTime)),3)}
  if(this.bars){
   x.fillStyle=SURFACE;x.fillRect(0,18,w,21);
   x.font='600 13px '+UI;
   const leadIn=Math.min(w,px(this.bars.anchor));
   if(leadIn>0){
    x.fillStyle=ELEVATED;x.fillRect(0,18,leadIn,21);
    if(leadIn>=58){x.fillStyle=SOFT;x.fillText('Lead-in',5,32)}
   }
   for(const {time,bar,downbeat,label} of barMarkers(this.bars,v0,v1,w)){
    const p=Math.min(w-1,Math.max(0,Math.floor(px(time))));
    x.fillStyle=downbeat?SOFT:IDLE;
    x.fillRect(p,downbeat?18:32,1,downbeat?h-18:7);
    const text=String(bar);
    if(label&&p+5+x.measureText(text).width<=w){
     x.fillStyle=INK;
     x.fillText(text,p+4,32);
    }
   }
  }
  for(const [t,label] of [[this.start,'A'],[this.end,'B']] as const){
   const p=px(t);if(p<-2||p>w+2)continue;
   x.fillStyle=HOT;x.beginPath();x.roundRect(Math.max(0,Math.min(w-4,p-2)),0,4,h,2);x.fill();
   const labelX=Math.min(w-18,Math.max(0,label==='A'?p:p-18));
   x.beginPath();x.roundRect(labelX,0,18,17,[0,0,5,5]);x.fill();
   x.fillStyle=ON_ACCENT;x.font='700 11px '+UI;x.textAlign='center';x.fillText(label,labelX+9,12.5);x.textAlign='start';
  }
  if(time>=v0&&time<=v1){const top=this.bars?39:0;x.fillStyle=SYNC;x.fillRect(px(time)-1,top,2.5,h-top)}
 }
}
