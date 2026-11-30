import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {preview} from 'vite';

const tabs=['Scales','Chords','Arpeggios','Lead patterns','Technique','Key helper'];
export async function practiceBrowser(check){
 const target=process.argv.indexOf('--screenshots');
 const directory=target===-1?undefined:process.argv[target+1];
 if(target!==-1&&!directory)throw Error('Pass a folder after --screenshots');
 if(directory)await mkdir(directory,{recursive:true});
 const server=await preview({preview:{host:'127.0.0.1',port:0,strictPort:true}});
 const {port}=server.httpServer.address();
 assert.notEqual(port,5173);
 const origin='http://127.0.0.1:'+port;
 let browser;
 try{
  browser=await chromium.launch({headless:true});
  for(const viewport of [{width:1480,height:924},{width:390,height:844}]){
   const context=await browser.newContext({viewport,hasTouch:true});
   try{
    const page=await context.newPage();
    page.setDefaultTimeout(12000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    context.on('request',request=>{
     if(/^https?:/.test(request.url())&&new URL(request.url()).origin!==origin)errors.push('External request '+request.url());
    });
    await page.goto(origin+'/?diagnostics&practice-test#theory');
    await page.locator('#welcome-skip').click();
    assert.deepEqual(await page.locator('[data-theory-tab]').allTextContents(),tabs);
    await check(page,viewport,async name=>{
     if(!directory)return;
     await page.evaluate(()=>{window.scrollTo(0,0);return document.fonts.ready.then(()=>{})});
     await page.screenshot({path:join(directory,viewport.width+'x'+viewport.height+'-'+name+'.png'),
      style:'#app-diagnostics{display:none}'});
    });
    assert.deepEqual(errors,[]);
    console.log(viewport.width+'×'+viewport.height+' passed');
   }finally{await context.close()}
  }
 }finally{await browser?.close();await server.close()}
}

export const group=(page,name)=>page.locator('[data-practice-group="'+name+'"]').click();
export const section=(page,id)=>page.locator('[data-theory-tab="'+id+'"]').click();
export async function item(page,id){
 const button=page.locator('[data-practice-item="'+id+'"]');
 if(await button.isVisible())await button.click();
 else await page.locator('#lead-item').selectOption(id);
}
export async function number(page,id,value){
 await page.locator('#lead-'+id).fill(String(value));
 await page.locator('#lead-'+id).press('Tab');
}
export async function play(page,{countIn=false}={}){
 await page.locator('#lead-play').click();
 if(countIn)await page.waitForFunction(()=>document.querySelector('#lead-status').textContent.startsWith('Count-in'));
 await page.waitForFunction(()=>Number(document.querySelector('#explore-practice').dataset.activeStep)>=0);
 assert.match(await page.locator('#lead-status').textContent(),/^Playing/);
}
export async function layout(page,viewport){
 const sample=await page.evaluate(()=>{
  const visible=element=>!element.closest('[hidden]')&&element.getBoundingClientRect().width>0;
  const inside=[...document.querySelectorAll('#explore-practice button,#explore-practice select,#explore-practice label.check-row,#explore-practice input[type=number],.theory-tabs button')]
   .filter(visible);
  const controls=inside.map(node=>{
   const {left,right,width,height}=node.getBoundingClientRect();
   return {name:node.id||node.textContent.trim(),left,right,width,height};
  });
  const first=[...document.querySelectorAll('#lead-neck-scroll,#lead-tab,.lead-items,#lead-play,.lead-workbench')].filter(visible)
   .map(node=>({name:node.id||node.className,bottom:node.getBoundingClientRect().bottom}));
  return {controls,first,width:document.documentElement.scrollWidth};
 });
 for(const control of sample.controls){
  assert(control.height>=43.99&&control.width>=43.99,control.name+' must be at least 44 by 44 px');
  assert(control.left>=0&&control.right<=viewport.width+1,control.name+' runs off the side of the screen');
 }
 assert(sample.width<=viewport.width+1,'Page overflows horizontally');
 if(viewport.width===1480){
  for(const {name,bottom} of sample.first)assert(bottom<=viewport.height,name+' ends at '+Math.round(bottom)+'px, below the fold');
 }
}
