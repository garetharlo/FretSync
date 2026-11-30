// The heard-notes path (tab_to_notes.py --heard): exact agreement with the Python on a made-up case
// (fixtures/pyref-heard.json: made-up tab with ties and dead notes, made-up heard notes, Python output), and the
// fallback to the audio-only path when fewer than 20 heard notes are given.
import { describe, expect, it } from "vitest";
import { lineUp, type TabNote } from "./index";
import fx from "./fixtures/pyref-heard.json";

const input = () => ({ tabNotes: fx.tab as TabNote[], tabTotalSeconds: fx.tab_total, audio: new Float32Array(fx.seconds * fx.sample_rate), sampleRate: fx.sample_rate, heard: fx.heard });

describe("lineUp with heard notes", () => {
  it("gives exactly the Python's notes, sections and confidence", () => {
    const r = lineUp(input());
    expect(r.method).toBe("heard notes");
    expect(r.notes).toEqual(fx.expect.notes);
    const a = fx.expect.alignment;
    expect(r.confidence).toBe(a.confidence);
    expect(r.sections).toEqual(a.sections.map((s) => ({ start: s.start, end: s.end, tabNotes: s.tab_notes, share: s.share, chance: s.chance, status: s.status })));
    expect(r.unconfirmed).toEqual(fx.expect.unconfirmed);
    expect(r.unchecked).toEqual(a.unchecked);
    expect(r.warnings.some((w) => /weakly checked/.test(w))).toBe(false);
  });
  it("is not capped at 0.5 (independent heard notes)", () => {
    expect(lineUp(input()).confidence).toBeGreaterThan(0.5);
  });
  it("a short heard cover leaves the rest unchecked", () => {
    const r = lineUp({ ...input(), heard: fx.heard.filter((h) => h.start < 30), heardCover: [0, 30] });
    expect(r.unchecked.length).toBeGreaterThan(0);
    expect(r.sections.some((s) => s.status === "unchecked")).toBe(true);
  });
  it("fewer than 20 heard notes: ignored, the audio-only path runs", () => {
    // silent audio has no rough notes either, so the audio-only path refuses: proof that the heard notes were ignored
    expect(() => lineUp({ ...input(), heard: fx.heard.slice(0, 19) })).toThrow(/too few notes heard/);
    expect(() => lineUp({ ...input(), heard: fx.heard.slice(0, 20) })).not.toThrow();
  });
});
