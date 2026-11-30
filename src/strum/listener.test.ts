import {beforeEach, describe, expect, it, vi} from 'vitest';

const mic = vi.hoisted(() => ({resolve: (_: unknown) => {}, start: vi.fn(), stop: vi.fn()}));
const stoppers = vi.hoisted(() => new Set<() => void>());
vi.mock('../audio/microphone', () => ({microphone: mic}));
vi.mock('../audio/runtime', () => ({audioRuntime: {
  unlock: async () => {},
  onStop: (stop: () => void) => { stoppers.add(stop); return () => stoppers.delete(stop); },
  context: {},
}}));
vi.mock('./capture.worklet.ts?worker&url', () => ({default: 'capture.js'}));
const {StrumListener} = await import('./listener');

describe('the microphone is always closed', () => {
  beforeEach(() => {
    mic.start.mockReset().mockImplementation(() => new Promise(resolve => { mic.resolve = resolve; }));
    mic.stop.mockReset();
  });

  it('when Stop is pressed while the permission prompt is still open', async () => {
    const listener = new StrumListener();
    const started = listener.start();
    await vi.waitFor(() => expect(mic.start).toHaveBeenCalled());
    listener.stop();
    expect(mic.stop).toHaveBeenCalledTimes(1);
    mic.resolve({});
    expect(await started).toBe(false);
  });

  it('when all sound is stopped (leaving the page, updating the app)', async () => {
    const listener = new StrumListener();
    void listener.start();
    await vi.waitFor(() => expect(mic.start).toHaveBeenCalled());
    stoppers.forEach(stop => stop());
    expect(mic.stop).toHaveBeenCalledTimes(1);
    listener.destroy();
  });

  it('does not close a microphone it never opened', () => {
    const listener = new StrumListener();
    listener.stop();
    expect(mic.stop).not.toHaveBeenCalled();
    listener.destroy();
  });
});
