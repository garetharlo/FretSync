import 'fake-indexeddb/auto';
import {afterEach, expect, it} from 'vitest';
import {DEFAULT_SETTINGS} from '../app/settings';
import {exportBackup, importBackup} from '../storage/backup';
import {closeDatabase, DB_NAME} from '../storage/database';
import {setupKey} from './game';
import {MEMORY_PROGRESS_KEY, progressFor, readMemoryProgress, saveMemoryChange} from './progress';

const setup = setupKey(DEFAULT_SETTINGS);

afterEach(async () => {
  await closeDatabase();
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
});

it('keeps cumulative progress when two writes are queued together', async () => {
  expect((await readMemoryProgress()).sound).toBe(false);
  await Promise.all([
    saveMemoryChange({setup, attempts: {'0:0': {right: 1, wrong: 0}}}),
    saveMemoryChange({setup, attempts: {'0:0': {right: 0, wrong: 1}}}),
  ]);
  expect(progressFor(await readMemoryProgress(), setup).knowledge).toEqual({'0:0': {right: 1, wrong: 1}});
});

it('includes memory progress in a backup and restores it with replace or repeatable merge', async () => {
  const day = '2026-11-19';
  await saveMemoryChange({setup, mode: 'daily', score: 300, day});
  const memorise = {phase: 2, filled: ['0:0'], updatedAt: 100};
  await saveMemoryChange({setup, attempts: {'0:0': {right: 2, wrong: 0}}, memorise});
  const backup = await exportBackup(false);
  expect(backup.meta.some(([key]) => key === MEMORY_PROGRESS_KEY)).toBe(true);
  await saveMemoryChange({setup, mode: 'daily', score: 600, day});
  await saveMemoryChange({setup, attempts: {'0:0': {right: 2, wrong: 0}, '0:1': {right: 0, wrong: 1}},
    memorise: {phase: 0, filled: [], updatedAt: 200}});
  await importBackup(backup, 'replace', {current: 0, incoming: 0});
  let restored = progressFor(await readMemoryProgress(), setup);
  expect(restored.daily[day]).toBe(300);
  expect(restored.knowledge).toEqual({'0:0': {right: 2, wrong: 0}});
  expect(restored.memorise).toEqual(memorise);
  await saveMemoryChange({setup, mode: 'daily', score: 500, day});
  await saveMemoryChange({setup, attempts: {'0:1': {right: 0, wrong: 1}}});
  await importBackup(backup, 'merge');
  await importBackup(backup, 'merge');
  restored = progressFor(await readMemoryProgress(), setup);
  expect(restored.daily[day]).toBe(500);
  expect(restored.knowledge).toEqual({'0:0': {right: 2, wrong: 0}, '0:1': {right: 0, wrong: 1}});
});
