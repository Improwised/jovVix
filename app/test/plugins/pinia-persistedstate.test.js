import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "vue";
import { createPinia, setActivePinia } from "pinia";
import persistedState from "~/plugins/pinia-persistedstate.client";
import { useUsersStore } from "~~/store/users";

// A browser that blocks site data throws on the read of window.localStorage or
// window.sessionStorage itself, before any getItem or setItem.
const block = (name) =>
  vi.spyOn(window, name, "get").mockImplementation(() => {
    throw new DOMException(
      "Access is denied for this document.",
      "SecurityError"
    );
  });

// Runs the plugin on a new pinia, as the app does when it starts.
const startApp = () => {
  const pinia = createPinia();
  createApp({}).use(pinia);
  persistedState({ $pinia: pinia });
  setActivePinia(pinia);
};

// The session store's file could read sessionStorage while it loads, so each
// test imports a new copy.
const newSessionStore = async () => {
  vi.resetModules();
  const { useSessionStore } = await import("~~/store/session");
  return useSessionStore();
};

const play = { code: "123456", name: "Asha" };

describe("saved stores", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("the app starts when touching localStorage throws", () => {
    block("localStorage");
    expect(startApp).not.toThrow();
    const users = useUsersStore();
    users.setUserData({ first_name: "Asha" });
    expect(users.getUserData()).toEqual({ first_name: "Asha" });
  });

  it("the session store works when touching sessionStorage throws", async () => {
    block("sessionStorage");
    startApp();
    const session = await newSessionStore();
    session.setPlaySession(play);
    expect(session.getPlaySessionFor("123456")).toEqual(play);
  });

  it("the stores are still saved and restored when storage works", async () => {
    startApp();
    useUsersStore().setUserData({ first_name: "Asha" });
    const session = await newSessionStore();
    session.setPlaySession(play);
    session.setActiveQuizTitle("Capitals");
    await nextTick();
    expect(sessionStorage.getItem("session-store-play")).toContain("123456");
    expect(localStorage.getItem("session-store-play")).toBeNull();

    startApp();
    expect(useUsersStore().getUserData()).toEqual({ first_name: "Asha" });
    const restored = await newSessionStore();
    expect(restored.getPlaySessionFor("123456")).toEqual(play);
    expect(restored.getActiveQuizTitle()).toBe("Capitals");
  });
});
