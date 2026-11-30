import {reveal,closeMore} from './more.mjs';
// Contrast audit of every screen in the built app. Serves dist on a free port by default;
// pass an origin to audit a running copy instead:  node scripts/check-contrast.mjs http://127.0.0.1:4173
// Exits with 1 and lists each element whose text is below WCAG AA (4.5:1, or 3:1 for large text).
import {chromium} from 'playwright';
import {preview} from 'vite';
const server=process.argv[2]?null:await preview({preview:{host:'127.0.0.1',port:0,strictPort:true}});
const origin=process.argv[2]??'http://127.0.0.1:'+server.httpServer.address().port;
const audit=()=>{
 const parse=value=>{const m=value.match(/rgba?\(([^)]+)\)/);if(!m)return null;const [r,g,b,a=1]=m[1].split(/[ ,/]+/).filter(Boolean).map(Number);return {r,g,b,a}};
 const over=(top,under)=>({r:top.r*top.a+under.r*(1-top.a),g:top.g*top.a+under.g*(1-top.a),b:top.b*top.a+under.b*(1-top.a),a:1});
 const channel=v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4};
 const luminance=c=>.2126*channel(c.r)+.7152*channel(c.g)+.0722*channel(c.b);
 const ratio=(a,b)=>{const [x,y]=[luminance(a),luminance(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05)};
 const failures=[];
 const seen=new Set();
 for(const element of document.querySelectorAll('body *')){
  if(!element.isConnected||element.closest('[hidden],.sr-only,canvas,svg,script,style'))continue;
  const text=[...element.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent.trim()).join(' ').trim();
  if(!text)continue;
  const style=getComputedStyle(element);
  if(style.visibility!=='visible'||style.display==='none'||Number(style.opacity)===0)continue;
  const box=element.getBoundingClientRect();
  if(box.width<1||box.height<1)continue;
  let background={r:220,g:229,b:216,a:1},layers=[];
  for(let node=element;node;node=node.parentElement){
   const s=getComputedStyle(node);
   if(s.backgroundImage!=='none'&&!s.backgroundImage.startsWith('url'))layers.push('gradient');
   const color=parse(s.backgroundColor);
   if(color&&color.a>0){layers.push(color);if(color.a>=1)break}
  }
  if(layers.includes('gradient'))continue;
  for(const layer of layers.reverse())background=over(layer,background);
  const own=parse(style.color);
  const foreground=over(own,background);
  const size=parseFloat(style.fontSize),bold=Number(style.fontWeight)>=700;
  const large=size>=24||(size>=18.66&&bold);
  const value=ratio(foreground,background);
  if(value<(large?3:4.5)){
   const key=element.tagName+text.slice(0,40)+value.toFixed(2);
   if(seen.has(key))continue;
   seen.add(key);
   failures.push(value.toFixed(2)+':1 '+(element.id?'#'+element.id:element.tagName.toLowerCase()+'.'+String(element.className).split(' ')[0])+' "'+text.slice(0,50)+'" '+style.color+' on rgb('+Math.round(background.r)+','+Math.round(background.g)+','+Math.round(background.b)+')');
  }
 }
 return failures;
};
const openAll=()=>{for(const d of document.querySelectorAll('details'))d.open=true};
const browser=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader']});
let total=0;
try{
 for(const [width,height] of [[1440,900],[390,844]]){
  const context=await browser.newContext({viewport:{width,height},serviceWorkers:'block'});
  const page=await context.newPage();
  page.setDefaultTimeout(30000);
  const report=async name=>{
   await page.evaluate(openAll);
   const rows=await page.evaluate(audit);
   total+=rows.length;
   console.log(width+'x'+height+' '+name+': '+(rows.length?rows.length+' below AA':'ok'));
   for(const row of rows)console.log('   '+row);
  };
  await page.goto(origin+'/#home');
  await page.locator('#welcome-skip').waitFor();
  await report('welcome');
  await page.getByRole('button',{name:'Get started'}).click();
  for(const route of ['home','tuner','metronome','settings','backup','privacy']){await page.goto(origin+'/#'+route);await page.waitForTimeout(300);await report(route)}
  await page.goto(origin+'/#theory');
  for(const tab of ['Scales','Chords','Arpeggios','Lead patterns','Technique','Key helper']){await page.getByRole('button',{name:tab,exact:true}).click();await page.waitForTimeout(200);await report('explore '+tab)}
  await page.goto(origin+'/#learn');
  await report('song empty');
  await page.getByRole('button',{name:'Try the example song'}).click();
  await page.getByText('19 NOTES MAPPED',{exact:true}).waitFor({state:'visible'});
  await report('song');
  await (await reveal(page,'#practice-open')).click();
  await report('song settings');
  await context.close();
 }
}finally{await browser.close();await server?.close()}
if(total){console.log(total+' contrast failures');process.exit(1)}
console.log('Every checked text is at least WCAG AA.');
