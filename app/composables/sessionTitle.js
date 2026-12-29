import { computed, watch } from "vue";
import { useSessionStore } from "~~/store/session";

/* The title of the session a host has open, as the API lists it (the "Quiz running" card reads the
   same list). What the browser remembers by itself is only the last quiz it started: nothing in
   another browser, and maybe another quiz's title in a second tab. It stands in until the API has
   answered. */
export const useSessionTitle = (sessionId) => {
  const store = useSessionStore();
  const ownTitle = computed(
    () => store.activeSessions.find((s) => s.id === sessionId)?.title || ""
  );
  /* the scoreboard after the quiz reads the remembered one */
  watch(ownTitle, (title) => store.setActiveQuizTitle(title), {
    immediate: true,
  });
  return {
    quizTitle: computed(() => ownTitle.value || store.activeQuizTitle || ""),
    learnTitle: () => {
      if (!ownTitle.value) store.syncActiveSessions({ force: true });
    },
  };
};
