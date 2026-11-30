import {MappedNote} from '../guitar/fretboardMapper';

/** What the neck is showing right now, for the big note read-out under it. */
export interface NeckView{now:MappedNote[];held:boolean;next?:MappedNote}

import {alpha,onTheme,tok} from './theme';
let WOOD_TOP='#1E1016',WOOD_BOTTOM='#11080D';
let FRET_TOP='#E2BA7B',FRET_BOTTOM='#9E743B';
let NUT='#E7EEF9',PEARL='rgba(196,215,245,0.22)';
let PLAIN_STRING='rgba(210,226,252,0.72)',WOUND_STRING='rgba(210,226,252,0.52)';
let HOT='#FF6B2B',HOT_START='#FF8A2B',HOT_END='#FF4D1A',ON_HOT='#090C18',NUMBER_INK='#8EA2C8';
onTheme(()=>{
 if(typeof document==='undefined')return;
 WOOD_TOP=tok('--wood-top')||'#1E1016';
 WOOD_BOTTOM=tok('--wood-bottom')||'#11080D';
 FRET_TOP=tok('--fret-wire-top')||'#E2BA7B';
 FRET_BOTTOM=tok('--fret-wire-bottom')||'#9E743B';
 NUT=tok('--nut-color')||'#E7EEF9';
 PEARL=tok('--inlay-color')||'rgba(196,215,245,0.22)';
 PLAIN_STRING=tok('--string-plain')||'rgba(210,226,252,0.72)';
 WOUND_STRING=tok('--string-wound')||'rgba(210,226,252,0.52)';
 HOT=tok('--accent-hot')||'#FF6B2B';
 HOT_START=tok('--accent-hot-start')||'#FF8A2B';
 HOT_END=tok('--accent-hot-end')||'#FF4D1A';
 ON_HOT=tok('--accent-hot-text')||'#090C18';
 NUMBER_INK=tok('--text-muted')||'#8EA2C8';
});
const INLAYS=[3,5,7,9,12,15,17,19,21];
const PHONE_WIDTH=560;
const PHONE_FRETS=7;
const MONO='"JetBrains Mono",ui-monospace,monospace';
const RATIO=.982;
/** Position of a fret line on a 0..1 scale: each fret 1.8% narrower than the last, as in the approved drawing. */
const fretLine=(fret:number)=>(1-Math.pow(RATIO,fret))/(1-RATIO);

interface Layout{w:number;h:number;lo:number;hi:number;left:number;right:number;top:number;bottom:number;woodBottom:number;numbers:number;rowHeight:number;openX:number}

export class FretboardCanvas {
 options={leftHanded:false,capo:0,absoluteFrets:false};
 /** Prepared notes: the next note is a clear solid ring, and shows even before the first note sounds. */
 emphasiseNext=false;
 private labelGeometry='';
 private window={lo:0,hi:12};
 private usedNotes:MappedNote[]|null=null;
 private usedMax=0;
 private last:Layout|null=null;
 constructor(private canvas:HTMLCanvasElement,private labels:HTMLElement){
  if(typeof document!=='undefined'&&document.fonts)void document.fonts.load('700 19px "JetBrains Mono"').catch(()=>{});
 }
 /** The neck is drawn as the real neck: frets counted from the nut, with a capo drawn as a bar behind its fret. */
 private get lastFret(){return 22}
 private usedFret(notes:MappedNote[]){
  if(this.usedNotes!==notes){
   this.usedNotes=notes;
   this.usedMax=notes.reduce((top,n)=>Math.max(top,n.position?n.position.fret+this.options.capo:0),0);
  }
  return this.usedMax;
 }
 private layout(w:number,h:number,lo:number,hi:number):Layout{
  const numbers=Math.max(26,Math.min(34,Math.round(h*.115)));
  const woodBottom=Math.max(60,h-numbers);
  const top=Math.max(8,Math.min(24,Math.round(woodBottom*.06))),bottom=woodBottom-top;
  const rowHeight=(bottom-top)/6,widest=Math.min(26,rowHeight*.52);
  const openPad=lo===0?Math.max(38,widest*2+18):0;
  return {w,h,lo,hi,left:openPad,right:w,top,bottom,woodBottom,numbers,rowHeight,openX:Math.max(widest+2,openPad/2-2)};
 }
 private fretX(l:Layout,fret:number){
  const x0=fretLine(l.lo),x1=fretLine(l.hi);
  const x=l.left+(fretLine(fret)-x0)/(x1-x0)*(l.right-l.left);
  return this.options.leftHanded?l.w-x:x;
 }
 /** Strings are numbered 0 (low) to 5 (high); the high string is drawn at the top. */
 private rowY(l:Layout,string:number){return l.top+((5-string)+.5)*l.rowHeight}
 private positionPoint(l:Layout,position:{string:number;fret:number}){
  const x=position.fret===0?(this.options.leftHanded?l.w-l.openX:l.openX):(this.fretX(l,position.fret-1)+this.fretX(l,position.fret))/2;
  return {x,y:this.rowY(l,position.string)};
 }
 /** Where the capo bar sits: just behind its fret wire, like a real capo. */
 private capoBar(l:Layout){
  const k=this.options.capo,a=this.fretX(l,k-1),b=this.fretX(l,k),space=Math.abs(b-a);
  return {x:b+(a<b?-1:1)*space*.36,width:Math.max(10,space*.4)};
 }
 /** A note's spot on the real neck: the app's frets count from the capo, so an open string with a capo sits on the capo bar. */
 private notePoint(l:Layout,position:{string:number;fret:number}){
  const k=this.options.capo;
  if(k>0&&position.fret===0)return {x:this.capoBar(l).x,y:this.rowY(l,position.string)};
  return this.positionPoint(l,{string:position.string,fret:position.fret+k});
 }
 private markerRadius(l:Layout){
  const spaces:number[]=[72];
  for(let f=Math.max(l.lo,1);f<=l.hi;f++)spaces.push(Math.abs(this.fretX(l,f)-this.fretX(l,f-1)));
  return Math.max(10,Math.min(26,l.rowHeight*.52,Math.min(...spaces)*.48));
 }
 point(position:{string:number;fret:number}){
  const l=this.last??this.layout(this.canvas.clientWidth,this.canvas.clientHeight,this.window.lo,this.window.hi);
  return this.notePoint(l,position);
 }
 /** Wide screens show the lowest 12 frets, or as many as the song uses. A phone shows about seven around the hand. */
 private chooseWindow(w:number,notes:MappedNote[],focus:MappedNote[]){
  const limit=this.lastFret;
  if(w>=PHONE_WIDTH){
   this.window={lo:0,hi:Math.min(limit,Math.max(18,this.usedFret(notes)))};
   return;
  }
  const size=Math.min(PHONE_FRETS,limit);
  const frets=focus.flatMap(n=>n.position?[n.position.fret+this.options.capo]:[]);
  const {lo,hi}=this.window;
  const visible=(f:number)=>f===0?lo===0:f>lo&&f<=hi;
  if(hi-lo!==size||(frets.length&&!frets.every(visible))){
   let start=lo;
   if(frets.length){
    const low=Math.min(...frets),high=Math.max(...frets);
    start=Math.round((high-low<=size-1?(low+high)/2:frets[0])-size/2);
   }
   start=Math.max(0,Math.min(limit-size,start));
   if(start<=1)start=0;
   this.window={lo:start,hi:start+size};
  }
 }
 draw(notes:MappedNote[],time:number,selected:MappedNote[]|null,quiet=false):NeckView{
  const c=this.canvas,w=c.clientWidth,h=c.clientHeight,d=devicePixelRatio||1;
  if(c.width!==Math.round(w*d)||c.height!==Math.round(h*d)){c.width=Math.round(w*d);c.height=Math.round(h*d)}
  const x=c.getContext('2d')!;x.setTransform(d,0,0,d,0,0);x.clearRect(0,0,w,h);

  let sounding=selected??notes.filter(n=>time>=n.startTime&&time<n.startTime+n.duration);
  let held=false;
  if(!selected&&!sounding.length&&!quiet){
   let index=-1;
   for(let i=notes.length-1;i>=0;i--)if(notes[i].startTime<=time){index=i;break}
   if(index>=0){
    const start=notes[index].startTime;
    sounding=notes.filter(n=>n.position&&Math.abs(n.startTime-start)<.045);
    held=true;
   }
  }
  const upcoming=quiet?undefined:notes.find(n=>n.startTime>time+.035);
  const ghost=upcoming?notes.filter(n=>Math.abs(n.startTime-upcoming.startTime)<.045):[];
  this.chooseWindow(w,notes,[...sounding,...ghost]);
  const {lo,hi}=this.window;
  const l=this.layout(w,h,lo,hi);this.last=l;
  const {top,bottom,woodBottom,numbers}=l;

  const wood=x.createLinearGradient(0,0,0,woodBottom);
  wood.addColorStop(0,WOOD_TOP);wood.addColorStop(1,WOOD_BOTTOM);
  x.fillStyle=wood;
  const nx=lo===0?this.fretX(l,0):0;
  const woodX=lo===0&&!this.options.leftHanded?nx:0;
  const woodW=lo===0?(this.options.leftHanded?nx:w-nx):w;
  x.fillRect(woodX,0,woodW,woodBottom);
  x.save();x.strokeStyle='rgba(0,0,0,.18)';x.lineWidth=1;
  for(let i=0;i<26;i++){const gy=((i*37)%97)/97*woodBottom;x.beginPath();x.moveTo(0,gy);x.bezierCurveTo(w*.3,gy+3,w*.6,gy-3,w,gy+1);x.stroke()}
  x.fillStyle='rgba(255,210,160,0.16)';x.fillRect(woodX,0,woodW,2);
  x.fillStyle='rgba(0,0,0,0.55)';x.fillRect(woodX,woodBottom-2,woodW,2);
  x.restore();

  const numFont=Math.max(14,Math.min(20,Math.round(numbers*.58)));
  const numBaseline=h-Math.max(6,Math.round((numbers-numFont)/2));
  const geometry=[w,h,lo,hi,this.options.capo,this.options.absoluteFrets,this.options.leftHanded].join(':');
  if(geometry!==this.labelGeometry){
   this.labelGeometry=geometry;
   const labels:HTMLSpanElement[]=[];
   for(let fret=lo===0?0:lo+1;fret<=hi;fret++){
    if(!(fret>0&&INLAYS.includes(fret)))continue;
    const label=document.createElement('span');
    label.textContent=String(fret);
    label.className='inlay';
    label.style.left=this.positionPoint(l,{string:0,fret}).x+'px';
    label.style.top=numBaseline+'px';
    labels.push(label);
   }
   this.labels.replaceChildren(...labels);
   c.dataset.frets=lo+'-'+hi;
  }

  x.font='600 '+numFont+'px '+MONO;x.textAlign='center';x.textBaseline='alphabetic';
  for(let fret=lo===0?0:lo+1;fret<=hi;fret++){const lab=String(fret);const px=this.positionPoint(l,{string:0,fret}).x;x.fillStyle=fret>0&&INLAYS.includes(fret)?HOT:NUMBER_INK;x.fillText(lab,px,numBaseline)}
  const radius=this.markerRadius(l);
  const dot=Math.max(6,Math.min(15,Math.round(l.rowHeight*.26)));
  x.fillStyle=PEARL;x.globalAlpha=1;
  for(const absolute of INLAYS){
   const fret=absolute;
   if(fret<=lo||fret>hi)continue;
   const cx=this.positionPoint(l,{string:0,fret}).x;
   const ys=absolute===12?[this.rowY(l,4),this.rowY(l,1)]:[(top+bottom)/2];
   for(const y of ys){x.beginPath();x.arc(cx,y,dot,0,Math.PI*2);x.fill()}
  }

  const fretW=Math.max(2.5,Math.min(4,l.rowHeight*.085));
  for(let f=Math.max(lo,1);f<=hi;f++){
   const cx=this.fretX(l,f);
   const fg=x.createLinearGradient(0,0,0,woodBottom);fg.addColorStop(0,FRET_TOP);fg.addColorStop(1,FRET_BOTTOM);x.fillStyle=fg;x.fillRect(cx-fretW/2,0,fretW,woodBottom);
  }
  if(lo===0){
   const cx=this.fretX(l,0);
   x.fillStyle=NUT;if(this.options.leftHanded)x.fillRect(cx-2,0,14,woodBottom);else x.fillRect(cx-12,0,14,woodBottom);
  }

  const stringScale=Math.max(.85,Math.min(1.4,l.rowHeight/30));
  for(let n=1;n<=6;n++){
   const y=this.rowY(l,6-n),weight=[1.2,1.5,1.9,2.6,3.2,3.8][n-1]*stringScale;
   x.beginPath();x.moveTo(0,y);x.lineTo(w,y);
   x.strokeStyle=n>3?WOUND_STRING:PLAIN_STRING;x.lineWidth=weight;x.stroke();
   x.beginPath();x.moveTo(0,y-weight/2);x.lineTo(w,y-weight/2);x.strokeStyle='rgba(255,255,255,.35)';x.lineWidth=.6;x.stroke();
  }

  const capo=this.options.capo;
  if(capo>0&&capo>lo&&capo<=hi){
   const bar=this.capoBar(l),bx=bar.x-bar.width/2;
   x.save();
   x.fillStyle='rgba(0,0,0,.45)';x.fillRect(bx+3,0,bar.width,woodBottom);
   const metal=x.createLinearGradient(bx,0,bx+bar.width,0);
   metal.addColorStop(0,'#8C939D');metal.addColorStop(.25,'#F4F6F9');metal.addColorStop(.55,'#D5DAE1');metal.addColorStop(1,'#7D848E');
   x.fillStyle=metal;x.beginPath();x.roundRect(bx,1,bar.width,woodBottom-2,Math.min(6,bar.width/3));x.fill();
   x.strokeStyle='rgba(40,44,52,.55)';x.lineWidth=1;x.stroke();
   x.restore();
  }

  const highlights:{x:number;y:number;radius:number}[]=[];
  const bendLimit=Math.max(14,Math.round(l.rowHeight*.6));
  const place=(n:MappedNote,margin:number)=>{
   const p=this.notePoint(l,n.position!);
   const bends=n.pitchBend,bend=bends.length?bends[Math.min(bends.length-1,Math.floor(Math.max(0,time-n.startTime)/(n.bendDuration??n.duration)*bends.length))]||0:0;
   p.y=Math.max(margin,Math.min(woodBottom-margin,p.y-Math.min(bendLimit,Math.max(-bendLimit,bend*(l.rowHeight*.08)))));
   return p;
  };
  /** Finger number from the hand position around this note: index finger on the lowest fret the phrase uses near it. */
  const finger=(n:MappedNote)=>{
   const f=n.position!.fret;if(f===0)return '0';
   let hand=f;
   for(const m of notes){if(!m.position||Math.abs(m.startTime-n.startTime)>2)continue;const g=m.position.fret;if(g>0&&g<hand&&g>=f-3)hand=g}
   return String(Math.max(1,Math.min(4,f-hand+1)));
  };
  const sameSpot=(n:MappedNote)=>sounding.some(s=>s.position&&n.position&&s.position.string===n.position.string&&s.position.fret===n.position.fret);
  x.textAlign='center';x.textBaseline='alphabetic';
  const ringRadius=radius;
  const strokeW=Math.max(2,Math.round(radius*.11));
  const fingerFont=Math.max(10,Math.round(radius*1.0));
  for(const n of ghost){
   if(!n.position||sameSpot(n))continue;
   const p=place(n,ringRadius);
   x.save();x.globalAlpha=.95;
   x.fillStyle='rgba(0,229,255,0.22)';x.beginPath();x.arc(p.x,p.y,ringRadius,0,Math.PI*2);x.fill();x.strokeStyle='#00E5FF';x.lineWidth=strokeW;x.beginPath();x.arc(p.x,p.y,ringRadius,0,Math.PI*2);x.stroke();
   x.fillStyle='#00E5FF';x.font='700 '+fingerFont+'px '+MONO;x.textBaseline='middle';
   x.fillText(finger(n),p.x,p.y+1);x.textBaseline='alphabetic';
   x.restore();
  }
  for(const n of sounding){
   if(!n.position)continue;
   const p=place(n,radius);
   if(selected)highlights.push({...p,radius});
   x.save();x.globalAlpha=held?.35:1;
   if(!held){const g=x.createRadialGradient(p.x,p.y,0,p.x,p.y,radius*2);g.addColorStop(0,alpha(HOT,.55));g.addColorStop(1,alpha(HOT,0));x.fillStyle=g;x.beginPath();x.arc(p.x,p.y,radius*2,0,Math.PI*2);x.fill()}
   const fill=x.createLinearGradient(p.x-radius,p.y-radius,p.x+radius,p.y+radius);
   fill.addColorStop(0,HOT_START);fill.addColorStop(1,HOT_END);
   x.fillStyle=fill;x.strokeStyle='rgba(255,255,255,0.22)';x.lineWidth=strokeW;x.beginPath();x.arc(p.x,p.y,radius,0,Math.PI*2);x.fill();x.stroke();
   x.fillStyle=ON_HOT;x.font='800 '+fingerFont+'px '+MONO;x.textBaseline='middle';
   x.fillText(finger(n),p.x,p.y+1);x.textBaseline='alphabetic';
   x.restore();
  }
  if(selected)c.dataset.highlights=JSON.stringify(highlights);else delete c.dataset.highlights;
  return {now:sounding,held,next:ghost[0]};
 }
}
