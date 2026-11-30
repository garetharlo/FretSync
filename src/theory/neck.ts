import {fillNote} from '../ui/accidentals';
import type {NeckNote} from './music';
import type {AppSettings} from '../app/settings';
import {tok} from '../ui/theme';
export const FRET_INLAYS = [3, 5, 7, 9, 12, 15, 17, 19, 21];
export interface PracticeNeckMarks {
 active:NeckNote[];
 next:NeckNote[];
 fingers:boolean;
 groups?:boolean;
 arrows?:{from:NeckNote;toFret:number;label:string}[];
 stroke?:'down'|'up';
 /** Strumming: leave room beside the neck where the strum arrow moves. */
 strumZone?:boolean;
}
/** A strum in progress: t is seconds since the strum began. */
export interface StrumSweep {direction:'down'|'up';t:number;accent?:boolean}
/** Time for the pick to cross all six strings, then how long each string keeps glowing. */
export const SWEEP_SECONDS=.16,SWEEP_FADE=.38;
/** Glow (0..1) of a string during a strum: strings light in playing order, low E first on a down strum. */
export function sweepGlow(sweep:StrumSweep,string:number){
 const order=sweep.direction==='down'?string:5-string;
 const since=sweep.t-order/5*SWEEP_SECONDS;
 return since<0?0:Math.max(0,1-since/SWEEP_FADE);
}
type MarkedNote=NeckNote&{finger?:number;passing?:boolean;box?:number};
export class ExplorerNeck {
 private observer:ResizeObserver;private points:{x:number;y:number;note:NeckNote}[]=[];
 private onThemeChange=()=>this.draw();
 constructor(private canvas:HTMLCanvasElement,private select:(n:NeckNote)=>void){this.observer=new ResizeObserver(()=>this.draw());this.observer.observe(canvas);if(typeof window!=='undefined')window.addEventListener('fretsync-theme',this.onThemeChange);canvas.onclick=e=>{const r=canvas.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;const closest=this.points.reduce<{x:number;y:number;note:NeckNote}|undefined>((best,p)=>!best||Math.hypot(x-p.x,y-p.y)<Math.hypot(x-best.x,y-best.y)?p:best,undefined);if(closest&&Math.hypot(x-closest.x,y-closest.y)<24)this.select(closest.note)}}
 private notes:NeckNote[]=[];private settings!:AppSettings;private degrees=false;private active:number[]=[];
 private window:[number,number]|undefined;
 private practice?:PracticeNeckMarks;
 private strum?:StrumSweep;private drawnStrum?:StrumSweep;
 /** Show a strum in progress (or none). Redraws only if the neck does not already show it;
  *  pass redraw=false when a set() call that redraws anyway comes straight after. */
 sweep(strum?:StrumSweep,redraw=true){
  this.strum=strum;
  if(redraw&&this.drawnStrum!==strum)this.draw();
 }
 set(notes:NeckNote[],s:AppSettings,degrees:boolean,active:number[]=[],window?:[number,number],practice?:PracticeNeckMarks){
  if(this.notes===notes&&this.settings===s&&this.degrees===degrees&&this.window===window&&
   this.practice===practice&&this.active.length===active.length&&this.active.every((m,i)=>m===active[i]))return;
  this.notes=notes;this.settings=s;this.degrees=degrees;this.active=active;this.window=window;this.practice=practice;
  const parent=this.canvas.parentElement;
  if(parent?.classList.contains('neck-scroll')){
   const [min,max]=this.window??[0,22-s.capo];
   const hasOpen=min===0;
   const fretted=Math.max(1,hasOpen?max:(max-min+1));
   if(this.window&&fretted<=12){
    const maxFretPx=fretted<=4?104:fretted<=5?92:fretted<=8?82:74;
    const ideal=Math.round(28+(hasOpen?44:0)+fretted*maxFretPx+14);
    parent.style.setProperty('--neck-max-w',ideal+'px');
   }else{
    parent.style.removeProperty('--neck-max-w');
   }
  }
  this.draw();
 }
 draw(){
  this.drawnStrum=this.strum;
  if(!this.settings)return;
  const width=this.canvas.clientWidth,height=this.canvas.clientHeight,dpr=devicePixelRatio||1;
  if(!width||!height)return;
  this.canvas.width=Math.round(width*dpr);this.canvas.height=Math.round(height*dpr);
  const ctx=this.canvas.getContext('2d')!;
  const practice=this.practice, style=practice?getComputedStyle(this.canvas):undefined;
  const token=(name:string,fallback:string)=>style?.getPropertyValue(name).trim()||fallback;
  const light='#FFFFFF',dark=tok('--accent-hot-text')||'#090C18';
  const hot=tok('--accent-hot')||'#FF6B2B',hotEnd=tok('--accent-hot-end')||'#FF4D1A',sync=tok('--accent-sync')||'#00E5FF',baseDot='#F4F7FF',dotDark='#091026';
  const nutColor=tok('--nut-color')||'#E7EEF9',fretWire=tok('--fret-wire-solid')||'#C89B5B',inlayColor=tok('--inlay-color')||'rgba(196,215,245,0.22)';
  const wound=tok('--string-wound')||'rgba(210,226,252,0.52)',plain=tok('--string-plain')||'rgba(210,226,252,0.72)';
  const woodTop=tok('--wood-top')||'#1E1016',woodBottomColor=tok('--wood-bottom')||'#11080D';
  ctx.scale(dpr,dpr);
  const [min,max]=this.window??[0,22-this.settings.capo];
  const hasOpen=min===0;
  const fretted=Math.max(1,hasOpen?max:(max-min+1));
  this.canvas.dataset.firstFret=String(min+(this.settings.absoluteFrets?this.settings.capo:0));
  const numStrip=Math.max(22,Math.min(28,Math.round(height*.145)));
  const woodBottom=Math.max(60,height-numStrip);
  const topPad=Math.max(14,Math.round(woodBottom*.105));
  const bottomPad=Math.max(15,Math.round(woodBottom*.11));
  const stringGap=(woodBottom-topPad-bottomPad)/5;
  const stringNumW=24,rightPad=practice?.strumZone?64:12;
  const availW=Math.max(40,width-stringNumW-rightPad);
  const openZoneW=hasOpen?Math.max(28,Math.min(44,availW/(fretted+1.15)*1.1)):0;
  const fretGap=(availW-openZoneW)/fretted;
  const maxRadius=Math.max(3,Math.min(13,Math.min(fretGap,stringGap)/2-1.5,hasOpen?openZoneW/2-4:13));
  this.canvas.dataset.stringGap=String(stringGap);
  this.canvas.dataset.markerRadius=String(maxRadius);
  const mirror=(px:number)=>this.settings.leftHanded?width-px:px;
  const boardLeft=stringNumW+openZoneW;
  const boardRight=boardLeft+fretted*fretGap;
  const openCenterX=stringNumW+openZoneW*.44;
  const fretCenterX=(f:number)=>{
   if(hasOpen&&f===0)return openCenterX;
   const idx=hasOpen?f-1:f-min;
   return boardLeft+(idx+.5)*fretGap;
  };
  const x=(f:number)=>mirror(fretCenterX(f));
  const y=(s:number)=>woodBottom-bottomPad-s*stringGap;
  const noteFrets=this.window&&!practice&&this.notes.length?this.notes.map(n=>n.fret):undefined;
  const activeMin=noteFrets?Math.min(...noteFrets):min;
  const activeMax=noteFrets?Math.max(...noteFrets):max;
  const isContext=(f:number)=>!!noteFrets&&(f<activeMin||f>activeMax);
  // Dark headstock / footer plate
  ctx.fillStyle='#0C0910';
  ctx.fillRect(0,0,width,height);
  // Rosewood fingerboard area
  const woodX=this.settings.leftHanded?width-boardRight:boardLeft;
  const woodW=boardRight-boardLeft;
  const g=ctx.createLinearGradient(0,0,0,woodBottom);
  g.addColorStop(0,woodTop);g.addColorStop(1,woodBottomColor);
  ctx.fillStyle=g;
  ctx.fillRect(woodX,0,woodW,woodBottom);
  // Subtle shading on outer context frets when cropped to an active position
  if(noteFrets){
   ctx.fillStyle='rgba(0,0,0,0.28)';
   for(let f=Math.max(1,min);f<=max;f++){
    if(!isContext(f))continue;
    const idx=hasOpen?f-1:f-min;
    const leftEdge=boardLeft+idx*fretGap;
    const rx=this.settings.leftHanded?width-leftEdge-fretGap:leftEdge;
    ctx.fillRect(rx,0,fretGap,woodBottom);
   }
  }
  ctx.fillStyle='rgba(255,210,160,0.14)';ctx.fillRect(woodX,0,woodW,1.5);
  ctx.fillStyle='rgba(0,0,0,0.45)';ctx.fillRect(woodX,woodBottom-1.5,woodW,1.5);
  ctx.fillStyle='rgba(255,255,255,0.08)';ctx.fillRect(0,woodBottom,width,1);
  // Pearl inlays
  const inlayDot=Math.max(3.5,Math.min(6,stringGap*.2));
  for(let f=Math.max(1,min);f<=max;f++){
   const absFret=f+this.settings.capo;
   if(!FRET_INLAYS.includes(absFret))continue;
   ctx.save();
   if(isContext(f))ctx.globalAlpha=.48;
   ctx.fillStyle=inlayColor;
   const cx=x(f);
   const ys=absFret===12?[(y(4)+y(3))/2,(y(2)+y(1))/2]:[(y(5)+y(0))/2];
   for(const cy of ys){ctx.beginPath();ctx.arc(cx,cy,inlayDot,0,Math.PI*2);ctx.fill()}
   ctx.restore();
  }
  // Fret wires and nut
  if(hasOpen){
   const nutX=mirror(boardLeft);
   ctx.fillStyle=nutColor;
   ctx.fillRect(nutX-2.5,0,5,woodBottom);
   ctx.strokeStyle=fretWire;ctx.lineWidth=1.6;
   for(let f=1;f<=max;f++){
    const wx=mirror(boardLeft+f*fretGap);
    ctx.beginPath();ctx.moveTo(wx,0);ctx.lineTo(wx,woodBottom);ctx.stroke();
   }
  }else{
   ctx.strokeStyle=fretWire;ctx.lineWidth=1.6;
   for(let i=0;i<=fretted;i++){
    const wx=mirror(boardLeft+i*fretGap);
    ctx.beginPath();ctx.moveTo(wx,0);ctx.lineTo(wx,woodBottom);ctx.stroke();
   }
  }
  // Fret numbers in dedicated footer strip below wood
  const numY=woodBottom+numStrip/2+1;
  ctx.font='600 '+(fretGap<26?'11':'12')+'px "JetBrains Mono",ui-monospace,monospace';
  ctx.textAlign='center';ctx.textBaseline='middle';
  for(let f=min;f<=max;f++){
   const isInlay=f>0&&FRET_INLAYS.includes(f+this.settings.capo);
   ctx.fillStyle=isContext(f)?'rgba(226,238,255,0.4)':isInlay?hot:'rgba(226,238,255,0.78)';
   ctx.fillText(String(f+(this.settings.absoluteFrets?this.settings.capo:0)),x(f),numY);
  }
  // Strings & string numbers
  ctx.font='600 11px "JetBrains Mono",ui-monospace,monospace';
  for(let s=0;s<6;s++){
   ctx.lineWidth=2.3-s*.28;ctx.strokeStyle=s<3?wound:plain;
   ctx.beginPath();ctx.moveTo(mirror(stringNumW),y(s));ctx.lineTo(mirror(boardRight),y(s));ctx.stroke();
   ctx.fillStyle='rgba(197,212,240,0.82)';
   ctx.fillText(String(6-s),mirror(12),y(s));
  }
  if(practice?.strumZone){
   // The strum zone sits past the frets, where the picking hand strums.
   const zone=boardRight+rightPad/2;
   ctx.strokeStyle='rgba(210,226,252,0.16)';ctx.lineWidth=1;
   for(let s=0;s<6;s++){ctx.beginPath();ctx.moveTo(mirror(boardRight),y(s));ctx.lineTo(mirror(width-4),y(s));ctx.stroke()}
   const strum=this.strum;
   if(strum){
    for(let s=0;s<6;s++){
     const glow=sweepGlow(strum,s);
     if(!glow)continue;
     ctx.globalAlpha=glow;ctx.strokeStyle=hot;ctx.lineWidth=(strum.accent?4.2:3.2)-s*.25;
     ctx.beginPath();ctx.moveTo(mirror(stringNumW),y(s));ctx.lineTo(mirror(width-4),y(s));ctx.stroke();
    }
    const from=strum.direction==='down'?y(0):y(5),to=strum.direction==='down'?y(5):y(0);
    const progress=Math.min(1,strum.t/SWEEP_SECONDS),fade=strum.t<=SWEEP_SECONDS?1:Math.max(0,1-(strum.t-SWEEP_SECONDS)/SWEEP_FADE);
    const head=from+(to-from)*progress,way=Math.sign(to-from);
    ctx.globalAlpha=fade;ctx.strokeStyle=hot;ctx.fillStyle=hot;ctx.lineWidth=strum.accent?7:5;ctx.lineCap='round';
    ctx.beginPath();ctx.moveTo(mirror(zone),from);ctx.lineTo(mirror(zone),head);ctx.stroke();
    ctx.beginPath();ctx.moveTo(mirror(zone),head+way*12);ctx.lineTo(mirror(zone-10),head-way*2);ctx.lineTo(mirror(zone+10),head-way*2);ctx.closePath();ctx.fill();
    // Low E is drawn at the bottom, so a down strum climbs the screen: name it so nobody reads it backwards.
    ctx.font='700 11px "JetBrains Mono",ui-monospace,monospace';
    ctx.fillText(strum.direction==='down'?'DOWN':'UP',mirror(zone),numY);
    ctx.lineCap='butt';ctx.globalAlpha=1;
   }
  }
  const onCanvas=(note:NeckNote)=>note.fret>=min&&note.fret<=max;
  const all=practice?[...new Set([...this.notes,...practice.next,...practice.active])]:this.notes;
  const grouped=new Map<string,MarkedNote[]>();
  for(const note of all.filter(onCanvas)){
   const key=note.string+':'+note.fret;
   grouped.set(key,[...grouped.get(key)??[],note]);
  }
  this.points=[...grouped.values()].map(([note])=>({x:x(note.fret),y:y(note.string),note}));
  ctx.font='700 '+(maxRadius>=10?'12':'10')+'px "JetBrains Mono",ui-monospace,monospace';
  const same=(note:NeckNote,other:NeckNote)=>note.string===other.string&&note.fret===other.fret;
  for(const p of this.points){
   const note=p.note as MarkedNote;
   const active=practice?practice.active.some(other=>same(note,other)):this.active.includes(note.midi);
   const next=practice?.next.some(other=>same(note,other));
   const root=note.root,radius=Math.max(3,Math.min(maxRadius,(note.passing&&!active?9:active?13:11.5)));
   const boxes=practice?.groups?Array.from(new Set(grouped.get(note.string+':'+note.fret)?.map(n=>n.box).filter(box=>box!==undefined))):[];
   const dot=boxes.length?token('--lead-box-'+boxes[0],baseDot):baseDot;
   if(next){
    ctx.setLineDash([3,2]);ctx.lineWidth=2;ctx.strokeStyle=sync;
    ctx.beginPath();ctx.arc(p.x,p.y,radius+(active?5:3),0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);
   }
   if(active&&practice){
    ctx.lineWidth=1.5;ctx.strokeStyle=hot;
    ctx.beginPath();ctx.arc(p.x,p.y,radius+2.5,0,Math.PI*2);ctx.stroke();
   }
   ctx.beginPath();ctx.arc(p.x,p.y,radius,0,Math.PI*2);
   ctx.fillStyle=active?(practice?hot:hotEnd):root?hot:dot;ctx.fill();
   ctx.strokeStyle=active||root||note.passing?light:'rgba(196,215,245,0.45)';ctx.lineWidth=root||active?2:1;ctx.stroke();
   if(boxes.length&&practice&&!active){
    boxes.forEach((box,i)=>{
     ctx.beginPath();ctx.strokeStyle=token('--lead-edge-'+box,light);ctx.lineWidth=2;
     ctx.arc(p.x,p.y,radius+1,Math.PI*2*i/boxes.length,Math.PI*2*(i+1)/boxes.length);ctx.stroke();
    });
   }
   ctx.fillStyle=active?(practice?dark:'#FFFFFF'):root?dark:dot===baseDot?dotDark:baseDot;
   const label=practice?.fingers&&note.finger!==undefined?String(note.finger):this.degrees?note.degreeLabel:note.name;
   fillNote(ctx,label,p.x,p.y,radius*2-1);
   if(active&&practice?.stroke){
    ctx.fillStyle=light;
    const sy=note.string===5?p.y+radius+9:Math.max(8,p.y-radius-8);
    ctx.fillText(practice.stroke==='down'?'↓':'↑',p.x,sy);
   }
  }
  for(const arrow of practice?.arrows??[]){
   const start=x(Math.max(min,Math.min(max,arrow.from.fret))),end=x(Math.max(min,Math.min(max,arrow.toFret)));
   const direction=end>=start?1:-1,top=y(arrow.from.string)+(arrow.from.string===5?17:-13);
   ctx.strokeStyle=light;ctx.fillStyle=light;ctx.lineWidth=1.8;
   ctx.beginPath();ctx.moveTo(start,top+5);ctx.quadraticCurveTo(start,top,end-direction*4,top);
   ctx.lineTo(end,top);ctx.lineTo(end-direction*4,top+3);
   ctx.moveTo(end,top);ctx.lineTo(end-direction*4,top-3);ctx.stroke();
   ctx.fillText(arrow.label,start+(end-start)*.84,top-6);
  }
 }
 destroy(){if(typeof window!=='undefined')window.removeEventListener('fretsync-theme',this.onThemeChange);this.observer.disconnect();this.canvas.onclick=null}
}
