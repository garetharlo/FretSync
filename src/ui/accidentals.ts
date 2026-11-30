/* Barlow, Barlow Semi Condensed and Big Shoulders Display have no sharp (U+266F) or flat (U+266D) glyph, so a plain
   fallback would use a different font, size and baseline. Every accidental is drawn the same way instead:
   in the page as <span class="acc">, on a canvas by fillNote(). Both use the same symbol font stack. */
const ACCIDENTAL=/([♯♭])/;
export const ACCIDENTAL_FONT='"Segoe UI Symbol","Noto Sans Symbols 2","Apple Symbols","DejaVu Sans",system-ui,sans-serif';

/** Wrap each sharp or flat inside the app in a styled span, now and whenever text changes. */
export function styleAccidentals(root:HTMLElement){
 const skip='option,textarea,script,style,canvas,svg,.acc,[contenteditable]';
 const wrap=(node:Node)=>{
  const text=node as Text;
  if(!text.parentElement||text.parentElement.closest(skip)||!ACCIDENTAL.test(text.data))return;
  const parts=text.data.split(ACCIDENTAL);
  text.replaceWith(...parts.filter(Boolean).map(part=>{
   if(!ACCIDENTAL.test(part))return document.createTextNode(part);
   const span=document.createElement('span');
   span.className='acc';
   span.textContent=part;
   return span;
  }));
 };
 const walk=(node:Node)=>{
  if(node.nodeType===3){wrap(node);return}
  if(node.nodeType!==1||(node as Element).matches(skip))return;
  for(const child of Array.from(node.childNodes))walk(child);
 };
 const observer=new MutationObserver(records=>{
  for(const record of records){
   if(record.type==='characterData')wrap(record.target);
   else for(const added of Array.from(record.addedNodes))walk(added);
  }
 });
 walk(root);
 observer.observe(root,{childList:true,subtree:true,characterData:true});
}

/** Draw a note name centred at (x, y) with the current font and fill, setting any accidental the same way as the page. */
export function fillNote(x:CanvasRenderingContext2D,text:string,cx:number,y:number,maxWidth=Infinity){
 const base=x.font,size=Number(/(\d+(?:\.\d+)?)px/.exec(base)?.[1]??12);
 const weight=/(\d{3})/.exec(base)?.[1]??'600';
 const accentFont=`${weight} ${(size*.8).toFixed(1)}px ${ACCIDENTAL_FONT}`;
 const parts=text.split(ACCIDENTAL).filter(Boolean).map(part=>({part,accent:ACCIDENTAL.test(part)}));
 const measure=()=>parts.map(p=>{x.font=p.accent?accentFont:base;return x.measureText(p.part).width});
 const widths=measure(),total=widths.reduce((a,b)=>a+b,0);
 const align=x.textAlign;
 x.textAlign='left';
 x.save();
 if(total>maxWidth){x.translate(cx,y);x.scale(maxWidth/total,1);x.translate(-cx,-y)}
 let at=cx-total/2;
 parts.forEach((p,i)=>{
  x.font=p.accent?accentFont:base;
  x.fillText(p.part,at,p.accent?y-size*.12:y);
  at+=widths[i];
 });
 x.restore();
 x.font=base;x.textAlign=align;
}
