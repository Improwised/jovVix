<script setup>
import { usePush } from "notivue";
import { ArrowRight, BarChart3, Home, Sparkles } from "lucide-vue-next";
import { useSessionStore } from "~~/store/session";
import { useUsersStore } from "~~/store/users";
import { useStage, useStageUi } from "@/composables/useStage";
import {
  stageForget,
  stageRecall,
  stageRemember,
} from "@/composables/stageMemory";
import { avatarColorFor } from "@/lib/stage/avatar";
import QuizCurtainCall from "@/components/Quiz/CurtainCall.vue";
import QuizResultsSheet from "@/components/Quiz/ResultsSheet.vue";
import StageButton from "@/components/landing/stage/StageButton.vue";

const url = useRuntimeConfig().public;
const scoreboardData = ref([]);
const roomPhase = ref(null);
const resultsRoomId = ref("");
// A guest who hosts and plays lands on the player's results page, and is still the room's host.
const roomHost = ref(false);
const resultsView = ref("quiz");
const route = useRoute();
const router = useRouter();
const activeQuizId = ref("");
const toast = usePush();
const app = useNuxtApp();
useSystemEnv();

const analysisData = ref([]);
const userAnalysisEndpoint = "/analytics_board/user";
const requestPending = ref(false);
const analysisPending = ref(false);
const userStatistics = ref({});
const winnerUI = computed(() => route.query.winner_ui || false);

const usersStore = useUsersStore();
const authPending = ref(true);
const isLoggedIn = computed(
  () => usersStore.getUserData()?.role === "admin-user"
);
const winningSound = ref(null);

const props = defineProps({
  userURL: {
    default: "",
    type: String,
    required: true,
  },
  isAdmin: {
    default: false,
    type: Boolean,
    required: false,
  },
  isHost: {
    default: false,
    type: Boolean,
    required: false,
  },
  userName: {
    type: String,
    required: false,
    default: "",
  },
  userPlayedQuiz: {
    type: String,
    required: false,
    default: "",
  },
});

const getFinalScoreboardDetails = async (endpoint) => {
  try {
    requestPending.value = true;
    const response = await $fetch(`${url.apiUrl}${endpoint}`, {
      method: "GET",
      credentials: "include",
      headers: { Accept: "application/json" },
    });
    scoreboardData.value = response?.data || [];
  } catch (error) {
    toast.error(
      error?.data?.message || error?.message || "Failed to load scoreboard"
    );
  } finally {
    requestPending.value = false;
  }
};

const getAnalysisDetails = async () => {
  try {
    analysisPending.value = true;
    const response = await $fetch(
      `${url.apiUrl}${userAnalysisEndpoint}?user_played_quiz=${props.userPlayedQuiz}`,
      {
        method: "GET",
        credentials: "include",
      }
    );
    const data = response?.data || [];
    analysisData.value = data;
    userStatistics.value = questionsAnalysis(data);
  } catch (error) {
    if (error?.statusCode === 401 || error?.response?.status === 401) {
      toast.error(app.$Unauthorized || "Unauthorized");
    } else {
      // A refused request carries its reason in data.data.
      toast.error(
        error?.data?.data ||
          error?.data?.message ||
          error?.message ||
          "Failed to load analysis"
      );
    }
  } finally {
    analysisPending.value = false;
  }
};

const loadData = () => {
  if (props.isAdmin) {
    activeQuizId.value = route.query.aqi || "";
    getFinalScoreboardDetails(
      `${props.userURL}?active_quiz_id=${activeQuizId.value}`
    );
  } else {
    getFinalScoreboardDetails(
      `${props.userURL}?user_played_quiz=${props.userPlayedQuiz}`
    );
    getAnalysisDetails();
    setUserDataStore().finally(() => {
      authPending.value = false;
    });
  }
};

if (import.meta.client) {
  loadData();
} else {
  onMounted(() => loadData());
}

/* The room this quiz was played in keeps a running total over all its quizzes. This page
   shows the quiz that has just ended; how many quizzes the total covers is asked for once,
   so the standings can say what their points are and where the room's total lives. */
const roomQuizCount = ref(0);
watch(resultsRoomId, async (id) => {
  if (!id) return;
  try {
    const response = await $fetch(`${url.apiUrl}/rooms/${id}/report`, {
      credentials: "include",
    });
    roomQuizCount.value = response?.data?.quizzes?.length || 0;
  } catch {
    /* the note is an extra: without it the standings are still complete */
    roomQuizCount.value = 0;
  }
});

const showAnalysis = () => {
  router.push({ path: `/admin/reports/${activeQuizId.value}` });
};

// Browsers reject autoplay without a user gesture and surface a noisy promise
// rejection. We can't make a gesture from SSR, so swallow that specific error.
const tryPlay = (audio) => {
  if (!audio) return;
  const result = audio.play();
  if (result && typeof result.catch === "function") {
    result.catch(() => {
      /* autoplay blocked - fine */
    });
  }
};

watch(
  winnerUI,
  (newValue) => {
    const music = newValue == "true";
    if (!music && winningSound.value) {
      winningSound.value.pause();
    } else if (music && winningSound.value) {
      tryPlay(winningSound.value);
    }
  },
  { deep: true, immediate: true }
);

onMounted(() => {
  if (import.meta.client) {
    winningSound.value = new Audio("/music/winning.mp3");
    if (winnerUI.value == "true") {
      tryPlay(winningSound.value);
    }
  }
});

onBeforeUnmount(() => {
  if (!winningSound.value) return;

  winningSound.value.pause();
  winningSound.value.currentTime = 0;
  winningSound.value = null;
});

const playerCount = computed(() => scoreboardData.value.length);

const sessionStore = useSessionStore();
const tournamentTitle = computed(() => {
  const fromQuery =
    typeof route.query.title === "string" ? route.query.title.trim() : "";
  if (fromQuery) return fromQuery;
  const stored = sessionStore.getActiveQuizTitle?.();
  if (stored) return stored;
  return "";
});

/* ---- Curtain Call: the winners' ceremony on the stage, before the results ----
   A signed-in host sees it when the quiz ends (winner_ui=true), a player or a guest host the
   first time they open their results. Where the stage cannot run, the page shows the results
   as before. */
const stage = useStage();
const stageUi = useStageUi();
/* the stage loads a moment after the page: nothing is shown until we know whether it will run,
   so the final table never flashes up before the ceremony */
const stageSettled = ref(false);
const stageReady = ref(false);
const ceremonyDone = ref(false);
const ceremonyKey = computed(
  () => "jv-curtain-" + (props.userPlayedQuiz || String(route.query.aqi || ""))
);
const ceremonyRows = computed(() =>
  scoreboardData.value.map((user, index) => ({
    key: user?.username || String(index),
    name: user?.firstname || "Player",
    color: avatarColorFor(user?.firstname || user?.username),
    score: Number(user?.score) || 0,
    rank: Number(user?.rank) || index + 1,
    you: !!props.userName && user?.username === props.userName,
  }))
);
const loadingView = computed(() => requestPending.value || !stageSettled.value);
const showCeremony = computed(
  () =>
    stageReady.value &&
    !stageUi.value.noGl &&
    !requestPending.value &&
    !ceremonyDone.value &&
    ceremonyRows.value.length > 0 &&
    (props.isAdmin ? winnerUI.value == "true" : true)
);
const leaveCeremony = () => {
  ceremonyDone.value = true;
  /* kept only with a yes to Preferences; without it the ceremony simply plays again */
  stageRemember(ceremonyKey.value, "1");
  /* the host goes on to the full scoreboard, not to the old podium */
  if (route.query.winner_ui) {
    const query = { ...route.query };
    delete query.winner_ui;
    router.replace({ path: route.path, query });
  }
};
/* the same stage carries both: the ceremony, then the finished ceremony behind the results */
watch(
  showCeremony,
  (on) => {
    if (import.meta.client) stage.route = on ? "podium" : "scoreboard";
  },
  { immediate: true }
);
const canReplay = computed(
  () => stageReady.value && !stageUi.value.noGl && ceremonyRows.value.length > 0
);
const replayCeremony = () => {
  stageForget(ceremonyKey.value);
  ceremonyDone.value = false;
  if (props.isAdmin)
    router.replace({
      path: route.path,
      query: { ...route.query, winner_ui: "true" },
    });
};

/* ---- the results sheet ---- */
const sheetTabs = computed(() => {
  const tabs = [
    { id: "quiz", label: props.isAdmin ? "This quiz" : "Standings" },
  ];
  if (!props.isAdmin) tabs.push({ id: "answers", label: "Your answers" });
  return tabs;
});
const sheetMeta = computed(() => {
  const n = playerCount.value;
  if (props.isAdmin) {
    const scores = scoreboardData.value.map((u) => Number(u?.score) || 0);
    const average = n ? Math.round(scores.reduce((a, b) => a + b, 0) / n) : 0;
    return [
      { v: n, k: n === 1 ? "player" : "players" },
      { v: Math.max(0, ...scores).toLocaleString(), k: "top score" },
      { v: average.toLocaleString(), k: "average" },
    ];
  }
  const s = userStatistics.value || {};
  if (analysisPending.value || !s.totalQuestions)
    return [{ v: n, k: n === 1 ? "player" : "players" }];
  return [
    { v: `${s.correctAnwers} / ${s.totalQuestions}`, k: "correct" },
    { v: Math.round(s.accuracy) + "%", k: "accuracy" },
    { v: s.wrongAnwers, k: "incorrect" },
    { v: s.unAttemptedQuestions, k: "skipped" },
  ];
});
const roomOpen = computed(
  () =>
    !!roomPhase.value && !["closed", "unavailable"].includes(roomPhase.value)
);
watch(
  () => stageUi.value.noGl,
  (noGl) => {
    if (noGl) stageSettled.value = true;
  }
);
onMounted(() => {
  if (!props.isAdmin && stageRecall(ceremonyKey.value))
    ceremonyDone.value = true;
  if (stageUi.value.noGl) stageSettled.value = true;
  stage.whenReady(() => {
    stageReady.value = true;
    stageSettled.value = true;
  });
  /* never wait on the stage for long */
  setTimeout(() => {
    stageSettled.value = true;
  }, 4000);
});
</script>

<template>
  <!-- CURTAIN CALL: the winners' ceremony on the stage -->
  <QuizCurtainCall
    v-if="showCeremony"
    :rows="ceremonyRows"
    :host="props.isAdmin"
    :quiz-title="tournamentTitle"
    @results="leaveCeremony"
    @analysis="showAnalysis"
  />

  <!-- RESULTS: one sheet beside the winners' stage -->
  <ClientOnly v-else>
    <div
      v-if="loadingView"
      class="fixed inset-0 z-[2] flex items-center justify-center px-4"
      role="status"
      aria-live="polite"
    >
      <div
        class="inline-flex items-center gap-2 rounded-full border-[2px] border-jv-ink bg-jv-white px-5 py-2.5 font-stage text-[14px] font-semibold text-jv-ink shadow-brutal-sm"
      >
        <Sparkles class="size-4" :stroke-width="2.4" />
        Loading the scoreboard…
      </div>
    </div>

    <QuizResultsSheet
      v-else
      v-model:view="resultsView"
      :rows="ceremonyRows"
      :host="props.isAdmin"
      :quiz-title="tournamentTitle"
      :meta="sheetMeta"
      :stats-pending="analysisPending"
      :tabs="sheetTabs"
      :can-replay="canReplay"
      @replay="replayCeremony"
    >
      <!-- what the points are: the room's own total, while the room has played one quiz -->
      <template v-if="resultsRoomId && roomQuizCount > 0" #note>
        <template v-if="roomQuizCount === 1">
          Total points across 1 completed quiz. Missed quizzes add zero points.
        </template>
        <template v-else>
          Points from this quiz. The room's total across
          {{ roomQuizCount }} completed quizzes is in the
          <NuxtLink :to="`/room/report/${resultsRoomId}`">room report</NuxtLink
          >. Missed quizzes add zero points.
        </template>
      </template>

      <template #status>
        <span v-if="(props.isAdmin || roomHost) && roomOpen" class="pq-status">
          <b>The room is still open.</b> Pick what happens next.
        </span>
        <span
          v-else-if="!roomPhase || roomPhase === 'unavailable'"
          class="pq-status"
        >
          <b>Quiz complete.</b>
          {{
            props.isAdmin
              ? "The results are saved in your reports."
              : "Thanks for playing."
          }}
        </span>
      </template>

      <template #actions>
        <RoomPanel
          :session-id="isAdmin ? String(route.query.aqi || '') : ''"
          :participant-id="userPlayedQuiz"
          @room-state="roomPhase = $event"
          @room-id="resultsRoomId = $event"
          @room-host="roomHost = $event"
        >
          <template #actions>
            <StageButton
              v-if="props.isAdmin"
              variant="ghost"
              size="sm"
              aria-label="View detailed quiz analysis"
              @click="showAnalysis"
            >
              <BarChart3 :stroke-width="2.4" />Analysis
            </StageButton>
            <StageButton
              variant="ghost"
              size="sm"
              to="/"
              aria-label="Return to home"
            >
              <Home :stroke-width="2.4" />Home
            </StageButton>
            <StageButton
              v-if="!props.isAdmin && !roomOpen"
              size="sm"
              to="/join"
              aria-label="Join another quiz"
            >
              Join another quiz<ArrowRight :stroke-width="2.4" />
            </StageButton>
          </template>
        </RoomPanel>
      </template>

      <!-- a player's own answers, question by question -->
      <template #answers>
        <div
          v-if="analysisPending || authPending"
          class="pq-status flex items-center gap-2"
          role="status"
          aria-live="polite"
        >
          <Sparkles class="size-4" :stroke-width="2.4" />
          Loading your answers…
        </div>
        <QuizAnswerReview v-else :data="analysisData" :locked="!isLoggedIn" />
      </template>
    </QuizResultsSheet>
  </ClientOnly>

  <!-- A player at the ceremony still goes along when the host starts the next quiz. -->
  <RoomFollower
    v-if="showCeremony && !props.isAdmin && props.userPlayedQuiz"
    :participant-id="props.userPlayedQuiz"
  />
</template>
