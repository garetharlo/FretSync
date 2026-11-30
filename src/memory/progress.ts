import {getRecord, openDatabase} from '../storage/database';
import {MODES, QUESTIONS_PER_ROUND, type Knowledge, type TestMode} from './game';

export const MEMORY_PROGRESS_KEY = 'memory-game';
type Scores = Partial<Record<TestMode, number>>;
type Memorise = {phase: number; filled: string[]; updatedAt: number};
type SetupProgress = {knowledge: Knowledge; best: Scores; daily: Record<string, number>; memorise?: Memorise};
export type MemoryProgress = {sound: boolean; setups: Record<string, SetupProgress>};
export type ProgressChange =
  | {sound: boolean}
  | {setup: string; attempts?: Knowledge; memorise?: Memorise}
  | {setup: string; mode: TestMode; score: number; day?: string};

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const count = (value: unknown, max = 1_000_000) =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? Math.min(value, max) : 0;
const points = (value: unknown) => count(value, QUESTIONS_PER_ROUND * 100);
const spotKey = /^[0-5]:(?:[0-9]|1[0-2])$/;

export function normalizeMemoryProgress(input: unknown): MemoryProgress {
  const data = record(input);
  const setups: MemoryProgress['setups'] = {};
  for (const [key, value] of Object.entries(record(data.setups))) {
    if (!/^\d{2,3}(,\d{2,3}){5}\+\d{1,2}$/.test(key)) continue;
    const source = record(value);
    const knowledge: Knowledge = {};
    const best: Scores = {};
    const daily: Record<string, number> = {};
    for (const [spot, totals] of Object.entries(record(source.knowledge))) {
      if (!spotKey.test(spot)) continue;
      const {right, wrong} = record(totals);
      knowledge[spot] = {right: count(right), wrong: count(wrong)};
    }
    const scores = record(source.best);
    for (const mode of MODES) if (Object.hasOwn(scores, mode)) best[mode] = points(scores[mode]);
    for (const [day, score] of Object.entries(record(source.daily))) {
      if (/^\d{4}-\d\d-\d\d$/.test(day)) daily[day] = points(score);
    }
    const saved = record(source.memorise);
    const memorise = Array.isArray(saved.filled) && typeof saved.updatedAt === 'number' && Number.isSafeInteger(saved.updatedAt)
      ? {
        phase: count(saved.phase, 2),
        filled: [...new Set(saved.filled.filter((spot): spot is string => typeof spot === 'string' && spotKey.test(spot)))],
        updatedAt: saved.updatedAt,
      }
      : undefined;
    setups[key] = {knowledge, best, daily, memorise};
  }
  return {sound: data.sound === true, setups};
}

export function progressFor(progress: MemoryProgress, setup: string): SetupProgress {
  return progress.setups[setup] ?? {knowledge: {}, best: {}, daily: {}};
}

export function changeMemoryProgress(progress: MemoryProgress, change: ProgressChange): MemoryProgress {
  if ('sound' in change) return {...progress, sound: change.sound};
  const previous = progressFor(progress, change.setup);
  let next: SetupProgress;
  if (!('mode' in change)) {
    const knowledge = {...previous.knowledge};
    for (const [spot, attempt] of Object.entries(change.attempts ?? {})) {
      const old = knowledge[spot] ?? {right: 0, wrong: 0};
      knowledge[spot] = {right: count(old.right + attempt.right), wrong: count(old.wrong + attempt.wrong)};
    }
    next = {...previous, knowledge, memorise: change.memorise ?? previous.memorise};
  } else {
    const best = {...previous.best, [change.mode]: Math.max(previous.best[change.mode] ?? 0, change.score)};
    const daily = change.day
      ? {...previous.daily, [change.day]: Math.max(previous.daily[change.day] ?? 0, change.score)}
      : previous.daily;
    next = {...previous, best, daily};
  }
  return {...progress, setups: {...progress.setups, [change.setup]: next}};
}

export function mergeMemoryProgress(current: unknown, incoming: unknown): MemoryProgress {
  const local = normalizeMemoryProgress(current);
  const imported = normalizeMemoryProgress(incoming);
  for (const [setup, data] of Object.entries(imported.setups)) {
    const existing = progressFor(local, setup);
    for (const [spot, {right, wrong}] of Object.entries(data.knowledge)) {
      const saved = existing.knowledge[spot];
      existing.knowledge[spot] = {right: Math.max(saved?.right ?? 0, right), wrong: Math.max(saved?.wrong ?? 0, wrong)};
    }
    for (const mode of MODES) {
      if (data.best[mode] !== undefined) existing.best[mode] = Math.max(existing.best[mode] ?? 0, data.best[mode]!);
    }
    for (const [day, score] of Object.entries(data.daily)) existing.daily[day] = Math.max(existing.daily[day] ?? 0, score);
    if (data.memorise && data.memorise.updatedAt > (existing.memorise?.updatedAt ?? -1)) {
      existing.memorise = data.memorise;
    }
    local.setups[setup] = existing;
  }
  return local;
}

export async function readMemoryProgress() {
  return normalizeMemoryProgress(await getRecord('meta', MEMORY_PROGRESS_KEY));
}

export async function saveMemoryChange(change: ProgressChange) {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('meta', 'readwrite');
    const store = tx.objectStore('meta');
    const request = store.get(MEMORY_PROGRESS_KEY);
    request.onsuccess = () => {
      const current = normalizeMemoryProgress(request.result);
      store.put(changeMemoryProgress(current, change), MEMORY_PROGRESS_KEY);
    };
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
}
