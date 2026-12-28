import { useSessionStore } from "~~/store/session";

/* A quiz room: the players and the join code that stay together from one quiz to the next.
   This keeps one room in step with the server (it asks every three seconds), moves everyone
   on when the host starts the next quiz, and carries the three things a person can do to a
   room: pick the next quiz, leave it, end it. Two screens use it: the room's controls in the
   results bar (RoomPanel) and the room's own page between two quizzes (QuizRoomLobby).

   `options`: roomId, or sessionId and participantId to look the room up;
   `standalone` on the room's own page; `withQuizzes` to load the host's quizzes to pick from;
   `onState(phase)`, `onId(id)`, `onHost(isHost)` are told what the server said. */
export function useRoom(options = {}) {
  const { apiUrl } = useRuntimeConfig().public;
  const router = useRouter();
  const route = useRoute();
  const store = useSessionStore();

  const room = ref(null);
  const onlineMembers = computed(() =>
    (room.value?.members || []).filter((member) => member.online)
  );

  /* the host's quizzes, to pick the next one from */
  const choices = ref([]);
  const choicesLoaded = ref(false);
  const quizSearch = ref("");
  const visibilityFilter = ref("Private");
  const quizOptions = computed(() =>
    choices.value
      .filter(
        (quiz) => quiz.is_public === (visibilityFilter.value === "Public")
      )
      .filter((quiz) =>
        quiz.title.toLowerCase().includes(quizSearch.value.trim().toLowerCase())
      )
      .map((quiz) => ({
        value: quiz.id,
        label: quiz.title,
        badge:
          typeof quiz.question_count === "number"
            ? `${quiz.question_count} ${quiz.question_count === 1 ? "question" : "questions"}`
            : "",
      }))
  );
  const selected = ref("");
  watch(visibilityFilter, () => {
    selected.value = "";
    quizSearch.value = "";
  });

  const error = ref("");
  const errorStatus = ref(null);
  const canRejoin = computed(
    () =>
      !room.value?.is_host && [401, 403, 404, 410].includes(errorStatus.value)
  );
  const busy = ref(false);
  const launching = ref(false);
  const movingToQuiz = ref("");
  let timer;
  let disposed = false;
  let navigating = false;
  let polling = false;
  let leaving = false;
  let resolvedRoomId = options.roomId || "";

  const request = (path, init = {}) =>
    $fetch(`${apiUrl}${path}`, { credentials: "include", ...init });

  const refresh = async () => {
    if (disposed || polling || navigating) return;
    clearTimeout(timer);
    polling = true;
    try {
      const path = resolvedRoomId
        ? `/rooms/${resolvedRoomId}`
        : `/rooms/lookup?session_id=${encodeURIComponent(options.sessionId || "")}&participant_id=${encodeURIComponent(options.participantId || "")}`;
      const response = await request(path);
      if (disposed || leaving) return;
      room.value = response.data;
      options.onState?.(room.value.phase);
      options.onId?.(room.value.id);
      options.onHost?.(!!room.value.is_host);
      resolvedRoomId = room.value.id;
      error.value = "";
      errorStatus.value = null;
      const r = room.value;
      if (
        route.query.view !== "quiz" &&
        ["lobby", "playing"].includes(r.phase) &&
        (options.standalone ||
          (options.sessionId && r.session_id !== options.sessionId) ||
          (options.participantId &&
            r.user_played_quiz !== options.participantId))
      ) {
        navigating = true;
        if (r.is_host) {
          store.setSession(r.session_id);
          store.setActiveQuizTitle(r.title);
          setSocketObject(null);
          await router.push(`/admin/arrange/${r.session_id}`);
        } else {
          const played = (
            await request(`/user_played_quizes/${r.code}`, { method: "POST" })
          ).data;
          if (disposed || leaving) return;
          store.setPlaySession({
            code: String(r.code),
            username: r.username,
            firstname: played.player_name,
            sessionId: played.session_id,
            userPlayedQuiz: played.user_played_quiz,
          });
          store.setActiveQuizTitle(r.title);
          movingToQuiz.value = r.title || "the next quiz";
          await new Promise((resolve) => setTimeout(resolve, 1800));
          if (disposed || leaving) return;
          await router.push(`/join/play/${r.code}`);
        }
      }
      if (
        options.withQuizzes &&
        r.is_host &&
        r.phase === "results" &&
        !choicesLoaded.value
      ) {
        const quizzes = (await request(`/rooms/${r.id}/quizzes`)).data;
        choices.value = quizzes || [];
        choicesLoaded.value = true;
      }
    } catch (err) {
      errorStatus.value = err?.statusCode || err?.response?.status;
      navigating = false;
      movingToQuiz.value = "";
      if (err?.statusCode === 404 && !options.standalone) {
        options.onState?.("unavailable");
        return;
      }
      error.value =
        typeof err?.data?.data === "string"
          ? err.data.data
          : "Connection interrupted. Retrying…";
    } finally {
      polling = false;
      if (
        !disposed &&
        !leaving &&
        !navigating &&
        room.value?.phase !== "closed" &&
        errorStatus.value !== 404
      )
        timer = setTimeout(refresh, 3000);
    }
  };

  /* the host starts the chosen quiz in this room */
  const next = async () => {
    if (busy.value || !selected.value) return;
    busy.value = true;
    launching.value = true;
    try {
      await request(`/rooms/${room.value.id}/next`, {
        method: "POST",
        body: {
          quiz_id: selected.value,
          expected_session_id: room.value.session_id,
        },
      });
      clearTimeout(timer);
      await refresh();
    } catch (err) {
      error.value = err?.data?.data || "Could not select this quiz.";
    } finally {
      busy.value = false;
      launching.value = false;
    }
  };

  const leave = async () => {
    if (busy.value) return;
    leaving = true;
    busy.value = true;
    try {
      await request(`/rooms/${room.value.id}/leave`, { method: "POST" });
      store.clearPlaySession();
      await router.push("/join");
    } catch {
      leaving = false;
      error.value = "Could not leave the room. Try again.";
      clearTimeout(timer);
      timer = setTimeout(refresh, 3000);
    } finally {
      busy.value = false;
    }
  };

  /* ending a room cannot be undone, so it is asked first */
  const closeConfirmOpen = ref(false);
  const close = () => {
    if (!busy.value) closeConfirmOpen.value = true;
  };
  const confirmClose = async (confirmed) => {
    closeConfirmOpen.value = false;
    if (!confirmed || busy.value) return;
    busy.value = true;
    try {
      await request(`/rooms/${room.value.id}/close`, { method: "POST" });
      clearTimeout(timer);
      await refresh();
    } catch (err) {
      error.value = err?.data?.data || "Could not end the room.";
    } finally {
      busy.value = false;
    }
  };

  onMounted(refresh);
  onBeforeUnmount(() => {
    disposed = true;
    clearTimeout(timer);
  });

  return {
    room,
    onlineMembers,
    choicesLoaded,
    quizSearch,
    visibilityFilter,
    quizOptions,
    selected,
    error,
    canRejoin,
    busy,
    launching,
    movingToQuiz,
    refresh,
    next,
    leave,
    closeConfirmOpen,
    close,
    confirmClose,
  };
}
