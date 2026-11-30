/**
 * The tablet's back arrow steps back one page at a time, like other Android apps:
 * an open panel closes first, then the screen steps back through its own pages (memory game tabs, Explore sections),
 * then the app goes back to the screen before, and only on Home does the arrow leave the app.
 * The Android side (MainActivity) asks window.fretsyncBack() and closes the app only when it answers false.
 */
type Step = () => void;
const steps: Step[] = [];
let hook: (() => boolean) | undefined;

export const back = {
  /** Remember how to return to the page the screen is about to leave. */
  push(step: Step) { steps.push(step); if (steps.length > 50) steps.shift(); },
  /** Return to the page before, if the screen has one. */
  pop() { const step = steps.pop(); if (!step) return false; step(); return true; },
  /** A new screen starts with no pages behind it. */
  clear() { steps.length = 0; },
  /** Something on the screen that the arrow should end first (a running round). */
  setHook(handler: () => boolean) { hook = handler; return () => { if (hook === handler) hook = undefined; }; },
  runHook() { return hook?.() ?? false; },
  get depth() { return steps.length; }
};

/** Panels that close with Escape, checked from the top one down. */
const panels = ['find-tab', 'practice-settings', 'songs-panel', 'more-sheet'];

export function closeTopPanel(): boolean {
  for (const id of panels) {
    const panel = document.getElementById(id);
    if (!panel || panel.hidden) continue;
    const target = panel.contains(document.activeElement) ? document.activeElement! : panel;
    target.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true, cancelable: true}));
    // A panel that is busy (searching, saving) stays open, and the arrow does nothing else meanwhile.
    return true;
  }
  return false;
}
