// The tablet's back arrow (window.fretsyncBack, called by MainActivity) steps back one page at a time and leaves only from Home.
// Run after `npm run build`: node scripts/check-back.mjs
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {preview} from 'vite';

const server = await preview({preview: {host: '127.0.0.1', port: 0, strictPort: true}});
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
let browser;
try {
  browser = await chromium.launch({headless: true});
  const page = await (await browser.newContext({viewport: {width: 1480, height: 924}, hasTouch: true})).newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin + '/');
  await page.locator('#welcome-skip').click();
  const press = async () => { const handled = await page.evaluate(() => window.fretsyncBack()); await page.waitForTimeout(500); return handled; };
  const where = () => page.evaluate(() => (location.hash.slice(1) || 'home') + ' ' + [...document.querySelectorAll('[aria-pressed=true]')]
    .filter(b => b.offsetParent).map(b => b.textContent.trim()).slice(0, 3).join('/') + (document.querySelector('.memory-ear-back')?.offsetParent ? ' [ear]' : ''));
  const memory = name => page.locator('#memory-view button', {hasText: new RegExp(`^${name}$`)}).first();

  // On Home with nothing behind it, the arrow leaves the app.
  assert.equal(await press(), false, 'Home: back leaves the app');

  // The menu closes first.
  await page.locator('#menu-open').click();
  assert.equal(await press(), true);
  assert.equal(await page.locator('#drawer').isHidden(), true, 'back closes the menu');

  // Explore: every section and lesson visited is a page.
  await page.evaluate(() => { location.hash = '#theory'; });
  await page.locator('[data-theory-tab=chords]').click();
  await page.locator('#chord-changes').click();
  await page.locator('[data-practice-group="Fingerstyle"]').click();
  await page.locator('[data-practice-item="travis"]').click();
  assert.match(await where(), /^theory Technique\/Fingerstyle\/Travis/);
  const explore = [];
  for (let i = 0; i < 5; i++) { assert.equal(await press(), true); explore.push(await where()); }
  assert.match(explore[0], /^theory Technique\/Fingerstyle\/Thumb/);
  assert.match(explore[1], /^theory Technique\/Chord changes\/One-minute/);
  assert.match(explore[2], /^theory Chords/);
  assert.match(explore[3], /^theory Scales/);
  assert.match(explore[4], /^home/);
  assert.equal(await press(), false, 'back on Home again leaves the app');

  // Memory game: tabs, Ear training, and a running round.
  await page.evaluate(() => { location.hash = '#memory'; });
  await memory('Test').click();
  await memory('Ear training').click();
  assert.match(await where(), /\[ear\]$/);
  await press();
  assert.match(await where(), /^memory Test/, 'Ear training back to the tests');
  assert.doesNotMatch(await where(), /\[ear\]/);
  await memory('Name this note').click();
  await memory('Start round').click();
  await press();
  assert.equal(await memory('End round').count(), 0, 'back ends a running round');
  assert.equal(await memory('Play again').count(), 1, 'and shows its result');
  await press();
  assert.match(await where(), /^memory Study/);
  // "‹ Tests" on the Ear page takes the same step as the arrow, so the arrow does not lead back into Ear training.
  await memory('Test').click();
  await memory('Ear training').click();
  await page.locator('.memory-ear-back').click();
  await press();
  assert.match(await where(), /^memory Study/);
  await press();
  assert.match(await where(), /^home/, 'then the screen before');
  assert.deepEqual(errors, []);
  console.log('Back arrow: menu, Explore sections and lessons, memory tabs, Ear training, running round, Home leaves the app');
} finally {
  await browser?.close();
  await new Promise((resolve, reject) => server.httpServer.close(error => error ? reject(error) : resolve()));
}
