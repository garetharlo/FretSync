// Helpers for checks: the Song screen keeps its extra controls in the More side sheet.
// reveal() opens More when the control is not on screen and returns its locator. closeMore() shuts it again.
export async function reveal(page,selector){
 const target=page.locator(selector);
 if(!(await target.isVisible().catch(()=>false))){
  for(const [panel,close] of [['#songs-panel','#songs-close'],['#practice-settings','#practice-close']])
   if(await page.locator(panel).isVisible().catch(()=>false))await page.locator(close).click();
  const sheet=page.locator('#more-sheet');
  if(await sheet.isHidden())await page.locator('#more-open').click();
  await target.waitFor({state:'visible',timeout:5000}).catch(()=>{});
 }
 return target;
}
export async function closeMore(page){
 if(await page.locator('#more-sheet').isVisible().catch(()=>false))await page.locator('#more-close').click();
}
/** A recording picked on its own has no tab yet: ask FretSync to guess the notes and wait until they are in. */
export async function guessNotes(page,timeout=240000){
 await page.locator('#no-tab-guess').click({timeout});
 await page.waitForFunction(()=>document.querySelector('#no-tab').hidden&&!document.querySelector('#song-ready').hidden&&document.querySelector('#analysis').hidden,undefined,{timeout});
}
