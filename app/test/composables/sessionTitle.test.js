import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";
import { useSessionStore } from "~~/store/session";
import { useSessionTitle } from "~/composables/sessionTitle";

describe("the title of the session a host has open", () => {
  let store;
  beforeEach(() => {
    setActivePinia(createPinia());
    store = useSessionStore();
    store.activeQuizTitle = "";
    store.syncActiveSessions = vi.fn();
  });

  it("comes back after a reload in a browser that remembers nothing", async () => {
    const { quizTitle, learnTitle } = useSessionTitle("s1");
    expect(quizTitle.value).toBe("");
    learnTitle();
    expect(store.syncActiveSessions).toHaveBeenCalledWith({ force: true });
    store.activeSessions = [{ id: "s1", title: "World Capitals" }];
    await nextTick();
    expect(quizTitle.value).toBe("World Capitals");
    expect(store.activeQuizTitle).toBe("World Capitals");
    learnTitle();
    expect(store.syncActiveSessions).toHaveBeenCalledTimes(1);
  });

  it("is never the title of the quiz in another tab", () => {
    store.activeQuizTitle = "Another quiz";
    store.activeSessions = [
      { id: "s2", title: "Another quiz" },
      { id: "s1", title: "World Capitals" },
    ];
    expect(useSessionTitle("s1").quizTitle.value).toBe("World Capitals");
  });
});
