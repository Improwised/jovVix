import { describe, it, expect } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { useMusicStore } from "~/store/music";

describe("the sound switch", () => {
  it("is off for the old screens until someone turns it on", () => {
    setActivePinia(createPinia());
    const store = useMusicStore();
    expect(store.getMusic()).toBe(false);
    store.setMusic(true);
    expect(store.getMusic()).toBe(true);
  });

  it("lets each screen choose its default until the switch is used", () => {
    setActivePinia(createPinia());
    const store = useMusicStore();
    expect(store.getMusicOr(true)).toBe(true);
    expect(store.getMusicOr(false)).toBe(false);
    store.setMusic(false);
    expect(store.getMusicOr(true)).toBe(false);
    store.setMusic(true);
    expect(store.getMusicOr(false)).toBe(true);
  });
});
