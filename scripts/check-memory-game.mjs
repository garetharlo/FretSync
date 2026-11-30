import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {preview} from 'vite';

const viewports = [
  {width: 1440, height: 900}, {width: 1480, height: 924},
  {width: 924, height: 1480}, {width: 390, height: 844},
];
const notes = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const tuning = [40, 45, 50, 55, 59, 64];
const spots = tuning.flatMap((open, string) => Array.from({length: 13}, (_, fret) => ({
  selector: `button[data-spot="${string}:${fret}"]`, string, fret, midi: open + fret,
})));
const screenshotDir = process.argv[2];
if (screenshotDir) await mkdir(screenshotDir, {recursive: true});

async function checkLayout(page, label) {
  const layout = await page.evaluate(() => ({
    width: innerWidth,
    height: innerHeight,
    scrollWidth: document.documentElement.scrollWidth,
    scrollHeight: document.documentElement.scrollHeight,
    targets: Array.from(document.querySelectorAll('#memory-view button, #memory-view select, .studio-header a'))
      .filter(target => target.getClientRects().length)
      .map(target => ({
        name: target.getAttribute('aria-label') || target.textContent.trim(),
        ...target.getBoundingClientRect().toJSON(),
      })),
  }));
  const prefix = `${layout.width}×${layout.height} ${label}`;
  assert.ok(layout.scrollWidth <= layout.width, `${prefix}: horizontal scrolling`);
  assert.ok(layout.scrollHeight <= layout.height, `${prefix}: vertical scrolling (${layout.scrollHeight}px)`);
  for (const {name, x, y, width, height, right, bottom} of layout.targets) {
    assert.ok(width >= 47.99 && height >= 47.99, `${prefix}: ${name} is ${width}×${height}px`);
    assert.ok(x >= -.5 && y >= -.5 && right <= layout.width + .5 && bottom <= layout.height + .5,
      `${prefix}: ${name} is outside the viewport`);
  }
}

const action = (page, name, value = '') => page.locator(`#memory-view button[data-action="${name}"][data-value="${value}"]`);
const toneCount = page => page.evaluate(() => window.memoryTones.length);
const boardPage = async (page, fret) => {
  const control = action(page, 'page', fret <= 6 ? '0' : '1');
  if (await control.count() && await control.getAttribute('aria-pressed') !== 'true') await control.click();
};
const hit = async (page, spot) => {
  await boardPage(page, spot.fret);
  await page.locator(spot.selector).click();
};

async function nameMarkedNote(page) {
  const [string, fret] = (await page.locator('.memory-cell[data-state=target]').getAttribute('data-spot')).split(':').map(Number);
  await action(page, 'answer', String((tuning[string] + fret) % 12)).click();
}

async function getResult(page, points) {
  await page.getByRole('heading', {name: `${points} points`, exact: true}).waitFor();
  assert.match(await page.locator('.memory-best').textContent(), new RegExp(`${points} / 600`));
}

async function verify(page, origin, viewport) {
  const shot = async name => {
    await checkLayout(page, name);
    if (screenshotDir && [1480, 390].includes(viewport.width)) {
      await page.screenshot({path: join(screenshotDir, `${viewport.width}x${viewport.height}-${name}.png`)});
    }
  };
  await page.addInitScript(() => {
    // Every note the game plays is a rendered guitar sound; measure its pitch from the samples.
    window.memoryTones = [];
    const pitch = buffer => {
      const data = buffer.getChannelData(0), rate = buffer.sampleRate;
      const from = Math.round(.05 * rate), size = Math.round(.25 * rate);
      const lags = [];
      for (let lag = Math.floor(rate / 1400); lag <= Math.ceil(rate / 60); lag++) {
        let xy = 0, xx = 0, yy = 0;
        for (let i = from; i < from + size; i++) { xy += data[i] * data[i + lag]; xx += data[i] ** 2; yy += data[i + lag] ** 2; }
        lags.push({lag, r: xy / Math.sqrt(xx * yy || 1)});
      }
      const best = Math.max(...lags.map(l => l.r));
      // The first strong peak is the fundamental (later peaks are whole periods further on).
      const peak = lags.find((l, i) => l.r >= best * .92 && i > 0 && i < lags.length - 1 && l.r >= lags[i - 1].r && l.r >= lags[i + 1].r);
      return rate / peak.lag;
    };
    const createBufferSource = AudioContext.prototype.createBufferSource;
    AudioContext.prototype.createBufferSource = function () {
      const source = createBufferSource.call(this);
      const start = source.start.bind(source);
      source.start = (...args) => {
        window.memoryTones.push(pitch(source.buffer));
        start(...args);
      };
      return source;
    };
    AudioContext.prototype.createOscillator = () => { throw new Error('The memory game should play the guitar sound, not a beep'); };
  });
  await page.goto(origin + '/#home');
  await page.locator('#welcome-skip').click();
  await page.locator('#menu-open').click();
  await page.locator('#drawer').getByRole('link', {name: 'Memory game'}).click();
  const sound = page.getByRole('switch', {name: 'Note sound'});
  assert.equal(await sound.getAttribute('aria-checked'), 'false');
  await page.evaluate(() => document.fonts.ready);
  await hit(page, spots[0]);
  assert.equal(await toneCount(page), 0);
  await shot('study');
  await boardPage(page, 12);
  await checkLayout(page, 'study upper frets');
  await page.getByRole('combobox', {name: 'Strings'}).selectOption('0');
  await page.getByRole('combobox', {name: 'Notes'}).selectOption('natural');
  await page.getByRole('combobox', {name: 'Fret range'}).selectOption('5');
  assert.equal(await page.locator('#memory-view button[data-spot]').count(), 4);
  await page.getByRole('combobox', {name: 'Notes'}).selectOption('octaves');
  await page.getByRole('combobox', {name: 'Strings'}).selectOption('-1');
  await page.getByRole('combobox', {name: 'Fret range'}).selectOption('12');
  await hit(page, spots.find(({midi, string}) => midi === 64 && string === 5));
  assert.equal(await page.locator('.memory-cell[data-state=target]').count(), 1);
  assert.ok(await page.locator('.memory-cell[data-state=octave]').count() > 0);

  await action(page, 'tab', 'memorise').click();
  const firstGaps = spots.filter(({string, fret}) => fret === (string * 5 + 2) % 13);
  for (const [index, spot] of firstGaps.entries()) {
    await hit(page, spot);
    if (!index) await shot('memorise');
    await action(page, 'answer', String(spot.midi % 12)).click();
  }
  await action(page, 'phase').click();
  assert.match(await page.locator('.memory-stage h2').textContent(), /One string/);
  for (const spot of spots.filter(({string}) => string === 3)) {
    await hit(page, spot);
    await action(page, 'answer', String(spot.midi % 12)).click();
  }
  await action(page, 'phase').click();
  assert.match(await page.locator('.memory-stage h2').textContent(), /Every note/);
  assert.match(await page.locator('.memory-stage p').textContent(), /78 left/);
  assert.equal(await toneCount(page), 0, 'Study and memorise stayed silent by default');
  await checkLayout(page, 'memorise all notes');

  await action(page, 'tab', 'test').click();
  await checkLayout(page, 'test choices');
  await action(page, 'start').click();
  for (let q = 0; q < 6; q++) {
    const pitchClass = notes.indexOf((await page.locator('.memory-question h2').textContent()).slice('Find every '.length));
    assert.ok(pitchClass >= 0);
    const answers = spots.filter(spot => spot.midi % 12 === pitchClass);
    for (const [index, answer] of answers.entries()) {
      await hit(page, answer);
      if (!q && !index) await shot('find-every-note');
    }
    if (!q) await checkLayout(page, 'second find prompt');
  }
  await getResult(page, 600);
  await checkLayout(page, 'find result');

  await action(page, 'test', 'name').click();
  await action(page, 'start').click();
  await shot('name-this-note');
  for (let q = 0; q < 6; q++) {
    await checkLayout(page, 'name prompt');
    await nameMarkedNote(page);
  }
  await getResult(page, 600);

  await action(page, 'test', 'sound').click();
  assert.equal(await action(page, 'start').count(), 0);
  assert.equal(await toneCount(page), 0);
  await action(page, 'enable-sound').click();
  assert.equal(await toneCount(page), 0, 'Enabling audio does not play a note');
  await action(page, 'start').click();
  for (let q = 0; q < 6; q++) {
    await action(page, 'play').click();
    await page.waitForFunction(count => window.memoryTones.length === count, q + 1);
    const frequency = await page.evaluate(() => window.memoryTones.at(-1));
    const midi = Math.round(69 + 12 * Math.log2(frequency / 440));
    assert.equal(await toneCount(page), q + 1);
    const answers = spots.filter(spot => spot.midi === midi);
    assert.ok(answers.length >= 1);
    if (!q) await shot('find-the-sound');
    await hit(page, answers.at(-1));
  }
  await getResult(page, 600);

  await action(page, 'test', 'daily').click();
  await action(page, 'start').click();
  await checkLayout(page, 'daily prompt');
  for (let q = 0; q < 6; q++) await nameMarkedNote(page);
  await getResult(page, 600);
  await sound.click();
  await action(page, 'tab', 'progress').click();
  const knowledge = await page.locator('.memory-progress-intro h2').textContent();
  assert.match(knowledge, /^[1-9]\d* of 78 notes known$/);
  await shot('heat-map');
  await boardPage(page, 12);
  await checkLayout(page, 'heat map upper frets');

  await page.reload();
  assert.equal(await sound.getAttribute('aria-checked'), 'false');
  await hit(page, spots[0]);
  assert.equal(await toneCount(page), 0);
  await action(page, 'tab', 'memorise').click();
  assert.match(await page.locator('.memory-stage h2').textContent(), /Every note/);
  assert.match(await page.locator('.memory-stage p').textContent(), /78 left/);
  await action(page, 'tab', 'progress').click();
  assert.equal(await page.locator('.memory-progress-intro h2').textContent(), knowledge);
  await action(page, 'tab', 'test').click();
  assert.match(await page.locator('.memory-best').textContent(), /Best score 600/);
  await action(page, 'test', 'daily').click();
  assert.match(await page.locator('.memory-best').textContent(), /Best today 600/);
  await page.clock.install();
  await action(page, 'start').click();
  const target = await page.locator('.memory-cell[data-state=target]').getAttribute('data-spot');
  const wrong = (spots.find(spot => `${spot.string}:${spot.fret}` === target).midi + 1) % 12;
  await action(page, 'answer', String(wrong)).click();
  await page.getByText('Try another note name.', {exact: true}).waitFor();
  await checkLayout(page, 'wrong answer');
  await page.clock.fastForward('02:01');
  await page.getByText('Time’s up.', {exact: true}).waitFor();

  await page.locator('#menu-open').click();
  await page.locator('#drawer a[data-route=settings]').click();
  await page.locator('#setting-tuning').selectOption('Drop D');
  await page.locator('#setting-capo').fill('2');
  await page.locator('#setting-left').check();
  await page.locator('#setting-absolute').check();
  await page.locator('#settings-save').click();
  await page.getByText('Your guitar settings are saved.', {exact: true}).waitFor();
  await page.locator('#menu-open').click();
  await page.locator('#drawer').getByRole('link', {name: 'Memory game'}).click();
  const open = page.locator('button[data-spot="0:0"]');
  assert.equal(await open.getAttribute('aria-label'), 'String 6, Capo 2, E');
  assert.equal(await page.locator('button[data-spot="5:0"]').getAttribute('aria-label'), 'String 1, Capo 2, F♯');
  const phone = viewport.width === 390;
  const next = page.locator(phone ? 'button[data-spot="5:0"]' : 'button[data-spot="0:1"]');
  assert.ok((await open.boundingBox()).x > (await next.boundingBox()).x, 'The fretboard mirrors for a left-handed player');
  await checkLayout(page, 'left-handed, capo 2');
  console.log(`${viewport.width}×${viewport.height} · 4 full rounds, sound, reload, timer, guitar settings, 48px targets, no scrolling`);
}

const server = await preview({preview: {host: '127.0.0.1', port: 0, strictPort: true}});
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
let browser;
try {
  browser = await chromium.launch({headless: true});
  for (const viewport of viewports) {
    const context = await browser.newContext({viewport, isMobile: viewport.width === 390, hasTouch: true});
    try {
      await verify(await context.newPage(), origin, viewport);
    } finally {
      await context.close();
    }
  }
} finally {
  await browser?.close();
  await new Promise((resolve, reject) => server.httpServer.close(error => error ? reject(error) : resolve()));
}
