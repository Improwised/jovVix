import { describe, expect, it } from "vitest";
import { SOUND, createSound, roomLevel } from "@/lib/stage/sound";

const inKey = (note) => [0, 2, 4, 5, 7, 9, 10].includes((note - 65 + 120) % 12);

describe("the band grows with the room", () => {
  it("is quietest when the room is empty and fullest with a crowd", () => {
    expect(roomLevel(0)).toBe(0);
    expect(roomLevel(1)).toBe(1);
    expect(roomLevel(2)).toBe(1);
    expect(roomLevel(3)).toBe(2);
    expect(roomLevel(7)).toBe(2);
    expect(roomLevel(8)).toBe(3);
    expect(roomLevel(100)).toBe(3);
  });
});

describe("the score", () => {
  it("has one chord for each of its eight bars", () => {
    expect(SOUND.CHORDS).toHaveLength(8);
    SOUND.CHORDS.forEach((chord) => {
      expect(chord.keys.length).toBeGreaterThanOrEqual(3);
      expect(chord.bass).toBeLessThan(Math.min(...chord.keys));
    });
  });

  it("leaves the tune more silence than notes", () => {
    const empty = SOUND.TUNE.filter((bar) => bar.length === 0).length;
    expect(empty).toBeGreaterThanOrEqual(SOUND.TUNE.length / 2);
    // Nothing in the melody is higher than a soft piano's middle.
    SOUND.TUNE.flat().forEach((note) =>
      expect(note[1]).toBeLessThanOrEqual(77)
    );
  });

  it("keeps every note of the tune inside its bar", () => {
    expect(SOUND.TUNE).toHaveLength(16);
    SOUND.TUNE.flat().forEach(([step]) => {
      expect(step).toBeGreaterThanOrEqual(0);
      expect(step).toBeLessThan(16);
    });
  });

  it("never plays a note outside the key", () => {
    const notes = [
      ...SOUND.PENTA,
      ...SOUND.TUNE.flat().map((note) => note[1]),
      ...SOUND.CHORDS.flatMap((chord) => [chord.bass, ...chord.keys]),
    ];
    // F major, plus the E of the A minor bar.
    notes.forEach((note) => expect(inKey(note) || note % 12 === 4).toBe(true));
  });

  it("is a calm tempo with whole bars", () => {
    expect(SOUND.BPM).toBeGreaterThanOrEqual(60);
    expect(SOUND.BPM).toBeLessThanOrEqual(80);
    expect(SOUND.BAR).toBeCloseTo((60 / SOUND.BPM) * 4);
  });
});

describe("with sound switched off", () => {
  it("makes no sound and keeps no time", () => {
    const sound = createSound();
    expect(sound.on).toBe(false);
    expect(sound.playing).toBe(false);
    expect(sound.bar()).toBe(-1);
    expect(() => {
      sound.cue("land", { x: 0.2 });
      sound.cue("no such sound");
      sound.level(3);
      sound.music(true);
      sound.go(0.5);
      sound.music(false);
      sound.enable(false);
    }).not.toThrow();
    expect(sound.playing).toBe(false);
  });
});
