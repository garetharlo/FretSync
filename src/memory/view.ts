import './memory.css';
import {soundingTuning, type AppSettings} from '../app/settings';
import {settingsStore} from '../app/settingsStore';
import {audioRuntime} from '../audio/runtime';
import {boardMarkup, PHONE_FRET_LIMIT, type Marker} from './board';
import {answerPage, EAR_LEVELS, EAR_MODES, earQuestion, type EarLevel, type EarMode, type EarQuestion} from './ear';
import {ExercisePlayer} from '../theory/player';
import {back} from '../app/back';
import {
  dailyQuestions, localDay, memoryNeck, nextQuestion, NOTE_NAMES, octavePositions, positionKey,
  QUESTIONS_PER_ROUND, ROUND_SECONDS, roundScore, setupKey, type Question, type Spot, type TestMode,
} from './game';
import {
  changeMemoryProgress, normalizeMemoryProgress, progressFor, readMemoryProgress, saveMemoryChange, type ProgressChange,
} from './progress';

const tabs = {study: 'Study', memorise: 'Memorise', test: 'Test', progress: 'Progress'};
// Ear training is opened from the Test tab, so the tab row stays four wide on a phone.
type Tab = keyof typeof tabs | 'ear';
const tests: Record<TestMode, string> = {find: 'Find every note', name: 'Name this note', sound: 'Find the sound', daily: 'Daily challenge'};
const phases = ['A few notes', 'One string', 'Every note'];
const fullScore = QUESTIONS_PER_ROUND * 100;
type Round = {
  mode: TestMode;
  questions: Question[];
  deck: Question[];
  day: string;
  deadline: number;
  score: number;
  bestBefore?: number;
  guesses: Set<string>;
  found: Set<string>;
  mistakes: number;
  heard: boolean;
};
type Result = {score: number; message: string};

let sessionProgress = normalizeMemoryProgress(undefined);
let pendingWrites = Promise.resolve();
const unsavedChanges: ProgressChange[] = [];

function flushChanges() {
  pendingWrites = pendingWrites.catch(() => {}).then(async () => {
    while (unsavedChanges.length) {
      await saveMemoryChange(unsavedChanges[0]);
      unsavedChanges.shift();
    }
  });
  return pendingWrites;
}

const button = (label: string, action: string, value = '', extra = '') =>
  `<button type="button" data-action="${action}" data-value="${value}" data-key="${action}-${value}" ${extra}>${label}</button>`;
const option = (label: string, value: string | number, selected: string | number) =>
  `<option value="${value}" ${String(value) === String(selected) ? 'selected' : ''}>${label}</option>`;

export function mountMemory(root: HTMLElement) {
  const phone = matchMedia('(max-width: 759px)');
  let settings = settingsStore.value;
  let board = memoryNeck(settings);
  let setup = setupKey(settings);
  let progress = sessionProgress;
  let tab: Tab = 'study';
  let mode: TestMode = 'find';
  let fretPage = 0;
  let range = 12;
  let stringFilter = -1;
  let noteFilter = 'all';
  let octaveAnchor: Spot | undefined;
  let phase = 0;
  let filled = new Set<string>();
  let selected: Spot | undefined;
  let round: Round | undefined;
  let result: Result | undefined;
  let message = '';
  let storageMessage = '';
  let disposed = false;
  let earMode: EarMode = 'interval';
  let earLevel: EarLevel = 'easy';
  let earQ: EarQuestion | undefined;
  let earGuess: string | undefined;
  let earTally = {right: 0, asked: 0};
  const earPlayer = new ExercisePlayer();
  const notePlayer = new ExercisePlayer();
  let midnight = localDay(new Date());
  const knowledge = () => progressFor(progress, setup).knowledge;
  const lastFret = () => Math.min(range, 22 - settings.capo);
  const question = () => round!.questions.at(-1)!;
  const currentScore = () => {
    const {type, answers} = question();
    return round!.score + roundScore(round!.found.size, type === 'find' ? answers.length : 1, round!.mistakes);
  };
  const bestFor = (type: TestMode, day = localDay(new Date())) => {
    const data = progressFor(progress, setup);
    return type === 'daily' ? data.daily[day] : data.best[type];
  };
  const showPosition = (spot: Spot) => {fretPage = Number(spot.fret > PHONE_FRET_LIMIT);};
  const hiddenAt = (spot: Spot) => phase === 2 || (phase === 1 ? spot.string === 3
    : spot.fret === (spot.string * 5 + 2) % (Math.min(12, 22 - settings.capo) + 1));
  const hiddenLeft = () => board.filter(spot => hiddenAt(spot) && !filled.has(positionKey(spot))).length;
  const noteShown = (spot: Spot) =>
    (stringFilter < 0 || spot.string === stringFilter) &&
    (noteFilter === 'all' || noteFilter === 'octaves' ||
      (noteFilter === 'natural' ? spot.name.length === 1 : spot.pc === Number(noteFilter)));

  function storageWarning(error: unknown) {
    console.warn(error);
    storageMessage = 'Progress is saved for this session. Check browser storage before reloading.';
    const notice = root.querySelector<HTMLElement>('.memory-storage');
    if (!disposed && notice) {
      notice.hidden = false;
      notice.textContent = storageMessage;
    }
  }

  function save(change: ProgressChange) {
    progress = sessionProgress = changeMemoryProgress(progress, change);
    if (settingsStore.sessionOnly) return;
    unsavedChanges.push(change);
    void flushChanges().then(() => {
      storageMessage = '';
      const notice = root.querySelector<HTMLElement>('.memory-storage');
      if (!disposed && notice) notice.hidden = true;
    }, storageWarning);
  }

  function memoriseSnapshot() {
    return {phase, filled: [...filled], updatedAt: Date.now()};
  }

  function restoreMemorise() {
    const saved = progressFor(progress, setup).memorise;
    phase = saved?.phase ?? 0;
    filled = new Set(saved?.filled);
    selected = undefined;
  }

  function mark(spots: Spot[], correct: boolean, keepMemorise = false) {
    if (!spots.length) return;
    const attempts = Object.fromEntries(spots.map(spot => [positionKey(spot), {right: Number(correct), wrong: Number(!correct)}]));
    save({setup, attempts, memorise: keepMemorise ? memoriseSnapshot() : undefined});
  }

  function play(midi: number) {
    if (!progress.sound) return false;
    try {
      audioRuntime.stop();
      // The same plucked guitar sound as Ear training and the rest of the app.
      notePlayer.play([{midi, at: 0, duration: 1.2}], 1.8, settings.referenceA, false).catch(error => {
        console.warn(error);
        message = tab === 'study' ? 'Sound could not start. Tap a note to try again.'
          : 'Sound could not start. Tap Play note to try again.';
        render();
      });
      return true;
    } catch (error) {
      console.warn(error);
      message = tab === 'study' ? 'Sound could not start. Tap a note to try again.'
        : 'Sound could not start. Tap Play note to try again.';
      return false;
    }
  }

  function marker(spot: Spot): Marker {
    const key = positionKey(spot);
    if (tab === 'study') {
      if (!noteShown(spot)) return {};
      const state = spot === octaveAnchor ? 'target' : octaveAnchor && octavePositions(board, octaveAnchor).includes(spot) ? 'octave' : 'shown';
      return {state, label: spot.name, action: true};
    }
    if (tab === 'memorise') {
      if (filled.has(key)) return {state: 'correct', label: spot.name};
      if (!hiddenAt(spot)) return {state: 'shown', label: spot.name};
      return {state: spot === selected ? 'target' : undefined, action: true, description: 'Missing note'};
    }
    if (tab === 'ear') {
      // Nothing shows until the answer is in; then the played notes light up where they were played.
      if (!earQ || earGuess === undefined) return {};
      const at = earQ.spots.indexOf(spot);
      if (at < 0) return {};
      const first = earQ.mode === 'chord' ? spot.pc === earQ.root : at === 0;
      const state = first ? 'target' : earQ.mode === 'chord' ? 'shown' : 'octave';
      const order = earQ.mode === 'chord' ? (first ? 'root' : 'chord note') : at === 0 ? 'first note' : 'second note';
      return {state, label: spot.name, description: `${spot.name}, ${order}`};
    }
    if (tab === 'progress') {
      const {right, wrong} = knowledge()[key] ?? {right: 0, wrong: 0};
      const state = right + wrong === 0 ? 'untested' : right >= 2 && right >= 3 * wrong ? 'known' : 'working';
      return {state, label: spot.name, description: `${spot.name}, ${right} right, ${wrong} missed`};
    }
    if (!round) return {};
    const current = question();
    if (current.type === 'name') return current.answers.includes(spot) ? {state: 'target', description: 'Name this note'} : {};
    if (round.found.has(key)) return {state: 'correct', label: spot.name};
    if (round.guesses.has(key)) return {state: 'wrong', label: '×'};
    return {action: current.type === 'find' || round.heard};
  }

  function timeLeft() {
    return Math.max(0, Math.ceil((round!.deadline - Date.now()) / 1000));
  }

  function timerText() {
    const seconds = timeLeft();
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  }

  function roundHeader(soundControl: string) {
    const current = question();
    const prompt = current.type === 'find'
      ? `Find every <em>${NOTE_NAMES[current.value]}</em>`
      : current.type === 'name' ? 'Name the marked note' : 'Where is this sound?';
    const hint = current.type === 'find' ? `${round!.found.size} of ${current.answers.length} found`
      : current.type === 'sound' ? 'Any spot with that pitch counts.' : 'Choose the note name below.';
    return `<div class="memory-prompt">
      <div class="memory-round-line"><span>${round!.mode === 'daily' ? 'Daily · ' : ''}Note ${round!.questions.length} of ${QUESTIONS_PER_ROUND}</span>
      <span><b>${currentScore()}</b> pts <span class="memory-time" aria-label="Time left">${timerText()}</span></span>
      ${soundControl}</div>
      <div class="memory-question"><div><h2 tabindex="-1">${prompt}</h2><p>${hint}</p></div>
      ${current.type === 'sound' ? button('Play note', 'play', '', progress.sound ? 'class="primary"' : 'disabled') : ''}</div>
    </div>`;
  }

  function testLobby() {
    const best = bestFor(mode);
    const prompt = {
      find: 'Tap every spot for the note named.',
      name: 'Choose the name of the marked note.',
      sound: 'Play a note and find a spot with the same pitch.',
      daily: 'Six notes to name. The challenge changes each day.',
    }[mode];
    return `<div class="memory-lobby">
      <div class="memory-test-modes" role="group" aria-label="Choose a test">
        ${Object.entries(tests).map(([type, title]) => button(title, 'test', type, `aria-pressed="${type === mode}"`)).join('')}
        ${button('Ear training', 'tab', 'ear', 'aria-pressed="false"')}
      </div>
      <div class="memory-lobby-summary">
        <div>${result
          ? `<h2 tabindex="-1">${result.score} points</h2><p>${result.message}</p>`
          : `<p>${prompt}</p>`}
          <p class="memory-best">${best === undefined ? 'Two minutes · Six questions' : `Best ${mode === 'daily' ? 'today' : 'score'} ${best} / ${fullScore}`}</p>
        </div>
        ${mode === 'sound' && !progress.sound ? button('Turn sound on', 'enable-sound')
          : button(result ? 'Play again' : 'Start round', 'start', '', 'class="primary"')}
      </div>
    </div>`;
  }

  function studyControls() {
    return `<div class="memory-filters">
      <select data-filter="string" data-key="filter-string" aria-label="Strings">
        ${option('All strings', -1, stringFilter)}${[5, 4, 3, 2, 1, 0].map(string => option(`String ${6 - string}`, string, stringFilter)).join('')}
      </select>
      <select data-filter="notes" data-key="filter-notes" aria-label="Notes">
        ${option('All notes', 'all', noteFilter)}${option('Naturals', 'natural', noteFilter)}
        ${NOTE_NAMES.map((name, pc) => option(`Every ${name}`, pc, noteFilter)).join('')}${option('Octave shapes', 'octaves', noteFilter)}
      </select>
      <select data-filter="range" data-key="filter-range" aria-label="Fret range">
        ${[5, 12].map(max => {
          const offset = settings.absoluteFrets ? settings.capo : 0;
          const limit = Math.min(max, 22 - settings.capo) + offset;
          return option(`Frets ${offset}–${limit}`, max, range);
        }).join('')}
      </select>
    </div>`;
  }

  function fretPages(end: number) {
    if (!phone.matches || end <= PHONE_FRET_LIMIT) return '';
    const offset = settings.absoluteFrets ? settings.capo : 0;
    return `<div class="memory-fret-pages" role="group" aria-label="Fretboard view">
      ${button(`Frets ${offset}–${PHONE_FRET_LIMIT + offset}`, 'page', '0', `aria-pressed="${fretPage === 0}"`)}
      ${button(`Frets ${PHONE_FRET_LIMIT + 1 + offset}–${end + offset}`, 'page', '1', `aria-pressed="${fretPage === 1}"`)}
    </div>`;
  }

  function noteKeys() {
    const naming = round && question().type === 'name';
    if (!(tab === 'memorise' && hiddenLeft()) && !naming) return '';
    return `<div class="memory-note-keys" role="group" aria-label="Choose a note name">
      ${NOTE_NAMES.map((name, pc) => button(name, 'answer', String(pc),
        (naming ? round!.guesses.has(String(pc)) : !selected) ? 'disabled' : '')).join('')}
    </div>`;
  }

  function progressHeader() {
    const positions = Object.values(knowledge());
    const known = positions.filter(({right, wrong}) => right >= 2 && right >= 3 * wrong).length;
    const tried = positions.filter(({right, wrong}) => right + wrong > 0).length;
    return `<div class="memory-progress-intro"><div><h2>${known} of ${board.length} notes known</h2>
      <p>${tried} tried in this tuning and capo setup.</p></div>
      <div class="memory-legend"><span data-state="untested">Untested</span><span data-state="working">Practise</span><span data-state="known">Known</span></div>
    </div>`;
  }

  function earPlay() {
    if (!earQ) return;
    earPlayer.play(earQ.events, earQ.seconds, settings.referenceA, false).catch(error => {
      console.warn(error);
      message = 'Sound could not start. Tap Play again to try again.';
      render();
    });
  }

  function earNext() {
    earQ = earQuestion(earMode, earLevel, board, soundingTuning(settings), settings.capo);
    earGuess = undefined;
    message = earQ ? '' : 'This tuning and capo give no question of this kind. Try another test or level.';
    fretPage = 0;
    earPlay();
    render('ear-play-');
  }

  function earAnswer(id: string) {
    if (!earQ || earGuess !== undefined) return;
    earGuess = id;
    const right = id === earQ.answer;
    earTally = {right: earTally.right + Number(right), asked: earTally.asked + 1};
    message = `${right ? 'Right' : 'Not quite'}: ${earQ.explain}.`;
    // On a phone the neck is split in two pages; open the one that holds most of the played notes.
    fretPage = answerPage(earQ.spots, PHONE_FRET_LIMIT);
    render('ear-next-');
  }

  function earReset() {
    earQ = undefined;
    earGuess = undefined;
    earTally = {right: 0, asked: 0};
    message = '';
    earPlayer.stop();
  }

  function earHeader() {
    const prompt = !earQ ? 'Train your ear'
      : earQ.mode === 'interval' ? 'What interval is this?'
      : earQ.mode === 'chord' ? 'Which chord type is this?' : 'Higher, lower or the same?';
    const hint = !earQ ? 'Listen, answer, then see the notes on the fretboard.'
      : earTally.asked ? `${earTally.right} right of ${earTally.asked}` : 'Listen, then choose an answer below.';
    return `<div class="memory-ear">
      <div class="memory-ear-setup">
        ${button('‹ Tests', 'tab', 'test', 'class="memory-ear-back" aria-label="Back to the tests"')}
        <div class="memory-test-modes" role="group" aria-label="Choose an ear test">
          ${Object.entries(EAR_MODES).map(([id, title]) => button(title, 'ear-mode', id, `aria-pressed="${id === earMode}"`)).join('')}
        </div>
        <div class="memory-filters"><select data-filter="ear-level" data-key="filter-ear-level" aria-label="Level">
          ${Object.entries(EAR_LEVELS).map(([id, label]) => option(label, id, earLevel)).join('')}
        </select></div>
      </div>
      <div class="memory-question"><div><h2 tabindex="-1">${prompt}</h2><p>${hint}</p></div>
        <div class="memory-ear-actions">${earQ ? button('Play again', 'ear-play', '', earGuess === undefined ? 'class="primary"' : '') : ''}
        ${!earQ ? button('Start', 'ear-next', '', 'class="primary"') : earGuess !== undefined ? button('Next', 'ear-next', '', 'class="primary"') : ''}</div>
      </div>
    </div>`;
  }

  function earChoices() {
    if (tab !== 'ear' || !earQ) return '';
    return `<div class="memory-ear-choices" role="group" aria-label="Choose an answer">
      ${earQ.choices.map(choice => {
        const state = earGuess === undefined ? '' : choice.id === earQ!.answer ? 'right' : choice.id === earGuess ? 'wrong' : '';
        return button(choice.label, 'ear-answer', choice.id, `data-result="${state}"${earGuess !== undefined ? ' disabled' : ''}`);
      }).join('')}
    </div>`;
  }

  function render(preferred?: string) {
    if (disposed) return;
    const active = document.activeElement as HTMLElement | null;
    const focused = active && root.contains(active) ? active.dataset.key : undefined;
    const key = preferred ?? focused;
    const end = tab === 'study' ? lastFret() : Math.min(12, 22 - settings.capo);
    const isPhone = phone.matches;
    const start = isPhone && fretPage && end > PHONE_FRET_LIMIT ? PHONE_FRET_LIMIT + 1 : 0;
    const visibleEnd = isPhone && start === 0 ? Math.min(end, PHONE_FRET_LIMIT) : end;
    const left = tab === 'memorise' ? hiddenLeft() : 0;
    const showBoard = tab !== 'test' || !!round;
    const compactRound = isPhone && !!round;
    // The Ear tab always plays when asked (Start, Play again, Next), so the tap-sound switch is not shown there.
    const soundControl = tab === 'ear' ? '' : button(progress.sound ? 'Sound on' : 'Sound off', 'sound', '',
      `role="switch" aria-label="Note sound" aria-checked="${progress.sound}"`);
    root.innerHTML = `${compactRound ? '<h1 class="sr-only">Fretboard memory</h1>' :
      `<div class="memory-title"><h1>Fretboard memory</h1>${soundControl}</div>`}
    ${round ? '' : `<div class="memory-tabs" role="group" aria-label="Fretboard practice">
      ${Object.entries(tabs).map(([id, label]) => button(label, 'tab', id, `aria-pressed="${tab === id || (tab === 'ear' && id === 'test')}"`)).join('')}
    </div>`}
    <div class="memory-controls">
      ${tab === 'study' ? studyControls()
        : tab === 'memorise' ? `<div class="memory-stage"><div><h2>${phases[phase]}</h2>
          <p role="status">${left ? message || `${left} left · Tap a gap and name the note.` : 'All the notes are back.'}</p></div>
          ${!left ? button(phase === 0 ? 'Hide a string' : phase === 1 ? 'Hide all notes' : 'Start over', 'phase', '', 'class="primary"') : ''}</div>`
        : tab === 'progress' ? progressHeader() : tab === 'ear' ? earHeader() : round ? roundHeader(compactRound ? soundControl : '') : testLobby()}
    </div>
    ${showBoard ? fretPages(end) : ''}
    ${showBoard ? boardMarkup(board, settings, isPhone, start, visibleEnd, marker, key?.startsWith('spot-') ? key.slice(5) : undefined) : ''}
    <div class="memory-below">
      ${noteKeys()}${earChoices()}
      <div class="memory-feedback">
        <p role="status" class="memory-status">${(tab === 'memorise' ? '' : message) || (tab === 'study' && noteFilter === 'octaves'
          ? 'Tap a note to see its octaves.' : '')}</p>
        ${round ? `<div class="memory-round-actions">
          ${button('Skip', 'skip', '', 'class="quiet-button"')}
          ${button('End round', 'end', '', 'class="quiet-button"')}
        </div>` : ''}
      </div>
      <p class="memory-storage" role="status" ${storageMessage ? '' : 'hidden'}>${storageMessage}</p>
    </div>`;
    const restore = key && Array.from(root.querySelectorAll<HTMLElement>('[data-key]')).find(element => element.dataset.key === key);
    if (restore && !(restore as HTMLButtonElement).disabled) restore.focus({preventScroll: true});
    else if (preferred === 'prompt') root.querySelector<HTMLElement>('.memory-question h2, .memory-lobby h2')?.focus({preventScroll: true});
    else if (focused?.startsWith('spot-') || focused?.startsWith('answer-')) {
      root.querySelector<HTMLElement>('button[data-spot][tabindex="0"], button[data-action="answer"]:enabled')?.focus({preventScroll: true});
    }
  }

  function addQuestion() {
    const current = round!;
    const q = current.mode === 'daily' ? current.deck[current.questions.length]
      : nextQuestion(current.mode, board, knowledge(), current.questions);
    current.questions.push(q);
    current.guesses = new Set();
    current.found = new Set();
    current.mistakes = 0;
    current.heard = false;
    fretPage = 0;
    if (q.type === 'name') showPosition(q.answers[0]);
  }

  function startRound() {
    const day = localDay(new Date());
    round = {
      mode, day, questions: [], score: 0, guesses: new Set(), found: new Set(),
      deck: mode === 'daily' ? dailyQuestions(board, day, setup) : [],
      deadline: Date.now() + ROUND_SECONDS * 1000, bestBefore: bestFor(mode, day), mistakes: 0, heard: false,
    };
    result = undefined;
    message = '';
    addQuestion();
    render('prompt');
  }

  function finishRound(reason: 'complete' | 'time' | 'ended', score = currentScore()) {
    const {mode: finishedMode, day, bestBefore} = round!;
    if (reason !== 'ended') save({setup, mode: finishedMode, score, day: finishedMode === 'daily' ? day : undefined});
    const scoreMessage = score > (bestBefore ?? 0) ? 'New best.' : '';
    result = {score, message: reason === 'ended' ? 'Round ended.'
      : reason === 'time' ? `Time’s up. ${scoreMessage}`.trim() : scoreMessage || 'Round complete.'};
    round = undefined;
    fretPage = 0;
    message = '';
    render('prompt');
  }

  function advance(skipped: boolean) {
    const current = round!;
    const q = question();
    if (skipped) mark(q.answers.filter(spot => !current.found.has(positionKey(spot))), false);
    current.score = currentScore();
    if (current.questions.length === QUESTIONS_PER_ROUND) {
      finishRound('complete', current.score);
      return;
    }
    message = skipped ? 'Skipped. Try the next note.' : 'Correct.';
    addQuestion();
    render('prompt');
  }

  function pickSpot(spot: Spot) {
    const key = positionKey(spot);
    if (tab === 'study') {
      if (noteFilter === 'octaves') {
        octaveAnchor = spot;
        const others = octavePositions(board, spot).filter(other => other.fret <= lastFret() && noteShown(other)).length;
        message = others ? `${spot.name} · ${others} octave ${others === 1 ? 'match' : 'matches'} outlined.`
          : `No ${spot.name} octave in these frets and strings.`;
        render();
      }
      if (progress.sound && !play(spot.midi)) render();
      return;
    }
    if (tab === 'memorise') {
      selected = spot;
      message = '';
      render();
      return;
    }
    if (!round) return;
    const current = question();
    const correct = current.answers.includes(spot);
    mark([spot], correct);
    round.guesses.add(key);
    if (correct) {
      round.found.add(key);
      if (current.type === 'sound' || round.found.size === current.answers.length) {
        advance(false);
        return;
      }
      message = 'That’s one. Keep looking.';
    } else {
      round.mistakes++;
      message = 'Try another spot.';
    }
    render();
  }

  function answer(pc: number) {
    if (tab === 'memorise' && selected) {
      const spot = selected;
      const correct = pc === spot.pc;
      if (correct) {
        filled.add(positionKey(spot));
        selected = undefined;
      }
      mark([spot], correct, correct);
      message = correct ? `Correct. ${hiddenLeft()} left.` : 'Try another note name.';
      render(correct ? (hiddenLeft() ? undefined : 'phase-') : `answer-${pc}`);
      return;
    }
    if (!round || question().type !== 'name') return;
    const spot = question().answers[0];
    const correct = pc === spot.pc;
    mark([spot], correct);
    if (correct) {
      round.found.add(positionKey(spot));
      advance(false);
    } else {
      round.mistakes++;
      round.guesses.add(String(pc));
      message = 'Try another note name.';
      render();
    }
  }

  function muteSwitch(enabled: boolean) {
    if (!enabled) audioRuntime.stop();
    save({sound: enabled});
    message = round && question().type === 'sound' && !enabled ? 'Turn sound on to play the note.' : '';
    render('sound-');
  }

  function fadeMissingNotes() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const target of Array.from(root.querySelectorAll<HTMLElement>('button[data-spot] .memory-marker'))) {
      const spot = board.find(note => positionKey(note) === target.parentElement?.dataset.spot)!;
      const ghost = document.createElement('span');
      ghost.className = 'memory-fading-note';
      ghost.textContent = spot.name;
      target.append(ghost);
      void ghost.animate([{opacity: 1}, {opacity: 0}], {duration: 500}).finished
        .then(() => ghost.remove(), () => ghost.remove());
    }
  }

  function changePhase() {
    phase = (phase + 1) % phases.length;
    filled = new Set();
    selected = undefined;
    fretPage = 0;
    message = '';
    save({setup, memorise: memoriseSnapshot()});
    render();
    fadeMissingNotes();
  }

  function openTab(next: Tab) {
    tab = next;
    earPlayer.stop();
    fretPage = 0;
    message = '';
    render();
    if (tab === 'memorise' && phase === 0 && filled.size === 0) fadeMissingNotes();
  }
  // The back arrow first ends a round that is running (its result shows, as with End round).
  const offBack = back.setHook(() => {
    if (!round) return false;
    finishRound('ended');
    return true;
  });

  root.onclick = event => {
    const target = (event.target as Element).closest<HTMLButtonElement>('button[data-action]');
    if (!target) return;
    const {action, value} = target.dataset;
    if (round && timeLeft() === 0) {
      finishRound('time');
      return;
    }
    if (action === 'tab') {
      // "‹ Tests" on the Ear page is the same step as the tablet's back arrow.
      if (target.classList.contains('memory-ear-back') && back.pop()) return;
      if (value !== tab) {
        const before = tab;
        back.push(() => openTab(before));
      }
      openTab(value as Tab);
    } else if (action === 'test') {
      mode = value as TestMode;
      result = undefined;
      render();
    } else if (action === 'ear-mode') {
      earMode = value as EarMode;
      earReset();
      render();
    } else if (action === 'ear-next') earNext();
    else if (action === 'ear-play') earPlay();
    else if (action === 'ear-answer') earAnswer(value!);
    else if (action === 'sound' || action === 'enable-sound') muteSwitch(!progress.sound);
    else if (action === 'start') startRound();
    else if (action === 'end') finishRound('ended');
    else if (action === 'skip') advance(true);
    else if (action === 'phase') changePhase();
    else if (action === 'play' && round) {
      round.heard = play(question().value) || round.heard;
      message = round.heard ? 'Tap a spot with that pitch.' : message;
      render();
    } else if (action === 'page') {
      fretPage = Number(value);
      render();
    } else if (action === 'answer') answer(Number(value));
    else if (action === 'spot') {
      const spot = board.find(note => positionKey(note) === target.dataset.spot);
      if (spot) pickSpot(spot);
    }
  };

  root.onchange = event => {
    const control = event.target as HTMLSelectElement;
    if (control.dataset.filter === 'ear-level') {
      earLevel = control.value as EarLevel;
      earReset();
      render();
      return;
    }
    if (control.dataset.filter === 'range') {
      range = Number(control.value);
      fretPage = 0;
    }
    if (control.dataset.filter === 'string') stringFilter = Number(control.value);
    if (control.dataset.filter === 'notes') noteFilter = control.value;
    octaveAnchor = undefined;
    message = '';
    render();
  };

  root.onkeydown = event => {
    const current = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-spot]');
    const offsets = {ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1]} as const;
    if (!current || !Object.hasOwn(offsets, event.key)) return;
    event.preventDefault();
    const [dy, dx] = offsets[event.key as keyof typeof offsets];
    const row = Number(current.dataset.row), col = Number(current.dataset.col);
    const next = Array.from(root.querySelectorAll<HTMLButtonElement>('button[data-spot]'))
      .map(button => ({button, y: Number(button.dataset.row) - row, x: Number(button.dataset.col) - col}))
      .filter(({x, y}) => dy ? x === 0 && Math.sign(y) === dy : y === 0 && Math.sign(x) === dx)
      .sort((a, b) => Math.abs(a.x + a.y) - Math.abs(b.x + b.y))[0]?.button;
    if (next) {
      current.tabIndex = -1;
      next.tabIndex = 0;
      next.focus();
    }
  };
  const resize = () => render();
  phone.addEventListener('change', resize);
  const unsubscribe = settingsStore.subscribe(updated => {
    settings = updated;
    const newSetup = setupKey(settings);
    if (newSetup !== setup) {
      setup = newSetup;
      board = memoryNeck(settings);
      round = undefined;
      result = undefined;
      earReset();
      octaveAnchor = undefined;
      restoreMemorise();
      fretPage = 0;
      message = '';
    }
    render();
  });
  const timer = window.setInterval(() => {
    if (round) {
      if (timeLeft() === 0) finishRound('time');
      else {
        const time = root.querySelector('.memory-time')!;
        if (time.textContent !== timerText()) time.textContent = timerText();
      }
    }
    const today = localDay(new Date());
    if (today !== midnight) {
      midnight = today;
      if (!round && tab === 'test' && mode === 'daily') {
        result = undefined;
        render();
      }
    }
  }, 200);
  root.innerHTML = '<h1>Fretboard memory</h1><p>Opening your fretboard…</p>';
  void (async () => {
    if (disposed) return;
    if (!settingsStore.sessionOnly) {
      try {
        await flushChanges();
        const loaded = await readMemoryProgress();
        if (disposed) return;
        progress = sessionProgress = loaded;
      } catch (error) {
        storageWarning(error);
      }
    }
    restoreMemorise();
    render();
  })();
  return () => {
    disposed = true;
    offBack();
    earPlayer.destroy();
    notePlayer.destroy();
    clearInterval(timer);
    unsubscribe();
    phone.removeEventListener('change', resize);
    root.onclick = root.onchange = root.onkeydown = null;
  };
}
