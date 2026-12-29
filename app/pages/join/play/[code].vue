<script setup>
// core dependencies
import { usePush } from "notivue";
import { useRouter } from "nuxt/app";
import { storeToRefs } from "pinia";

// custom component
import UserOperation from "~/composables/user_operation.js";
import { useSystemEnv } from "~/composables/envs.js";
import { useSessionStore } from "~~/store/session";
import { joinRecoveryQuery } from "~~/composables/join_recovery";
import { redirectIfConsentMissing } from "@/composables/consentConnection";
import { saveQuizLocation } from "@/composables/quizLocation";
import { useQuizEndedAt, useStage, useStageUi } from "@/composables/useStage";
import { useStageFanfare } from "@/composables/useStageSound";
import QuizPlayScreen from "@/components/Quiz/PlayScreen.vue";

// define nuxt configs
const route = useRoute();
const router = useRouter();
const toast = usePush();
const app = useNuxtApp();
useSystemEnv();

const sessionStore = useSessionStore();
const {
  setActiveQuizTitle,
  setPlaySession,
  getPlaySessionFor,
  clearPlaySession,
} = sessionStore;
const { activeQuizTitle } = storeToRefs(sessionStore);
const { apiUrl } = useRuntimeConfig().public;

// define props and emits
const myRef = ref(false);
const data = ref({});
// Everyone waiting in the room, as the server sends it to players.
const participants = ref(null);
const currentComponent = ref("Loading");
const userOperationHandler = ref();

const monitorTerminateQuiz = ref(false);
const cancelled = ref(false);

// for notification bars
const showConnectingBar = ref(false);
const showReconnectedBar = ref(false);

const code = route.params.code;
const play = ref(getPlaySessionFor(code) || {});
const username = computed(() => play.value.username);
const firstname = computed(() => play.value.firstname);
const userPlayedQuiz = computed(() => play.value.userPlayedQuiz);
const sessionId = computed(() => play.value.sessionId);

const selectedAnswer = ref(0);
// An answer the server already had when this tab got the question (a reload, a second tab).
const restoredAnswer = ref(0);
const currentQuestionId = ref("");
// Two tabs of the same player show the same answer.
let answerChannel = null;
// Goes up each time the room refuses an answer, so the screen lets the player answer again.
const rejectedAnswers = ref(0);
const quizState = ref(app.$Running);

// The lobby and the game sit on the 3D stage: the lobby among the seats, the game at the
// answer blocks under the ring of lamps.
const stage = useStage();
const stageUi = useStageUi();
const quizEndedAt = useQuizEndedAt();
const fanfare = useStageFanfare();
const inLobby = computed(() =>
  ["Loading", "Waiting"].includes(currentComponent.value)
);
const inGame = computed(() =>
  ["Question", "Score"].includes(currentComponent.value)
);
watch(
  [inLobby, inGame],
  ([lobby, game]) => {
    // On the server the layout is drawn before this page: it could no longer follow.
    if (!import.meta.client) return;
    stageUi.value.plain = !lobby && !game;
    if (lobby || game) stage.route = game ? "play" : "lobby";
  },
  { immediate: true }
);

// The room stands around the answer blocks during the game. The lobby clears the stage's
// count as it leaves, so the count is taken just before that; after a reload in the middle of
// a game it is not known, and a small crowd stands in.
let roomSize = 0;
watch(
  inLobby,
  (lobby) => {
    if (!lobby) roomSize = stage.players || 0;
  },
  { flush: "sync" }
);
watch(
  inGame,
  (game) => {
    if (import.meta.client && game) stage.players = roomSize || 12;
  },
  { flush: "post", immediate: true }
);
onBeforeUnmount(() => {
  stage.players = 0;
  stage.whenReady(() => stage.options());
});

// The title and the name live in this browser only: the first picture, which the server drew
// without them, has to match before they are filled in.
const mounted = ref(false);
onMounted(() => {
  mounted.value = true;
});
const quizTitle = computed(
  () => (mounted.value && activeQuizTitle.value) || ""
);
const showQuizTitleBar = computed(
  // The lobby and the game name the quiz themselves.
  () => !!quizTitle.value && !inLobby.value && !inGame.value
);

// event handlers
const handleCustomChange = (isFullScreenEvent) => {
  if (!isFullScreenEvent && myRef.value) {
    toast.error("exit fullscreen mode unexpectedly!!!");
    // handle unexpected behavior
  }
};

// Safety net: server closed the socket before we entered the lobby (typically
// a back-nav into a session that has already wrapped up). Bounce to /join so
// the banner there can explain what happened instead of leaving the player
// stuck on the "Connecting to lobby…" skeleton.
const handleSessionUnavailable = () => {
  if (monitorTerminateQuiz.value) return;
  if (currentComponent.value !== "Loading") return;
  router.replace(
    "/join?status=fail&error=" + encodeURIComponent(app.$SessionWasCompleted)
  );
};

const recoverRoom = async () => {
  let response;
  try {
    response = await $fetch(
      `${apiUrl}/rooms/lookup?code=${encodeURIComponent(code)}`,
      { credentials: "include" }
    );
  } catch (err) {
    if (err?.statusCode === 404) return true;
    if (err?.statusCode === 401 || err?.statusCode === 403) {
      if (cancelled.value) return false;
      userOperationHandler.value?.dispose();
      clearPlaySession();
      await router.replace({
        path: "/join",
        query: joinRecoveryQuery(code, err),
      });
      return false;
    }
    throw err;
  }
  if (cancelled.value) return false;
  const room = response.data;
  if (
    !["lobby", "playing"].includes(room.phase) ||
    (sessionId.value && sessionId.value !== room.session_id)
  ) {
    userOperationHandler.value?.dispose();
    const resultParticipant = userPlayedQuiz.value || room.user_played_quiz;
    const resultUsername = username.value || room.username;
    if (
      ["results", "closed"].includes(room.phase) &&
      resultParticipant &&
      resultUsername
    ) {
      clearPlaySession();
      await router.replace(
        `/join/${encodeURIComponent(resultUsername)}/scoreboard?user_played_quiz=${encodeURIComponent(resultParticipant)}`
      );
    } else {
      await router.replace(`/room/${room.id}`);
    }
    return false;
  }
  return true;
};

const resolvePlaySession = async () => {
  if (!(await recoverRoom())) return false;
  const played = await $fetch(`${apiUrl}/user_played_quizes/${code}`, {
    method: "POST",
    credentials: "include",
    headers: { Accept: "application/json" },
  });

  const who = await $fetch.raw(`${apiUrl}/user/who`, {
    method: "GET",
    credentials: "include",
    headers: { Accept: "application/json" },
    ignoreResponseError: true,
  });

  if (cancelled.value) return false;

  const resolved = {
    code,
    username: who._data?.data?.username || "",
    firstname: played?.data?.player_name || who._data?.data?.firstname || "",
    userPlayedQuiz: played?.data?.user_played_quiz,
    sessionId: played?.data?.session_id,
  };

  if (!resolved.userPlayedQuiz || !resolved.sessionId || !resolved.username) {
    return false;
  }

  void saveQuizLocation(code, resolved.userPlayedQuiz, apiUrl);

  play.value = resolved;
  setPlaySession(resolved);
  setActiveQuizTitle(played?.data?.quiz_title || "");
  return true;
};

// main functions
onMounted(async () => {
  // core logic
  if (!import.meta.client) return;
  stage.route = "lobby";

  try {
    if (!(await resolvePlaySession())) return;
  } catch (err) {
    if (cancelled.value) return;
    // The quiz may have ended between checking room state and enrolling.
    try {
      if (!(await recoverRoom())) return;
    } catch {
      /* Show join recovery below. */
    }
    if (cancelled.value) return;
    console.error(err);
    return router.replace({
      path: "/join",
      query: joinRecoveryQuery(code, err),
    });
  }

  if (cancelled.value) return;

  if (window.BroadcastChannel) {
    answerChannel = new BroadcastChannel(`jv-answer:${userPlayedQuiz.value}`);
    answerChannel.onmessage = ({ data: said }) => {
      if (said?.question === currentQuestionId.value)
        selectedAnswer.value = said.answer;
    };
  }

  try {
    userOperationHandler.value = new UserOperation(
      code,
      username.value,
      handleQuizEvents,
      handleNetworkEvent,
      handleNetworkEstablished,
      handleSessionUnavailable,
      recoverRoom
    );
  } catch (err) {
    toast.info(app.$ReloadRequired);
    console.error(err);
  }
});

const handleQuizEvents = async (message) => {
  if (message.status == app.$Error) {
    console.error(message);
    return await router.push(
      "/error?status=" + message.status + "&error=" + message.data
    );
  } else if (message.event == app.$Participants) {
    participants.value = message.data;
  } else if (message.event == app.$TerminateQuiz) {
    monitorTerminateQuiz.value = true;
    quizEndedAt.value = Date.now();
    toast.info(app.$HostEndedQuizMessage);
    const scoreboard = `/join/${encodeURIComponent(
      username.value
    )}/scoreboard?user_played_quiz=${userPlayedQuiz.value}`;
    clearPlaySession();
    userOperationHandler.value?.dispose();
    return await router.push(scoreboard);
  } else if (message.event == app.$RedirectToAdmin) {
    return await router.push("/admin/arrange/" + message.data.sessionId);
  } else if (
    message.data == app.$InvitationCodeNotFound ||
    message.data == app.$QuizSessionValidationFailed ||
    message.data == app.$SessionWasCompleted
  ) {
    // Players hit this when they back-navigate from the scoreboard into a quiz
    // whose session already terminated, bounce them to /join so the banner can
    // explain what happened instead of leaving them on a stalled play screen.
    return await router.push(
      "/join?status=" + message.status + "&error=" + message.data
    );
  } else if (message.data == app.$AdminDisconnected) {
    toast.warning(app.$AdminDisconnectedMessage);
  } else if (message.data == app.$PauseQuiz) {
    quizState.value = app.$Pause;
    toast.info(app.$PauseQuizMessage);
  } else if (message.data == app.$ResumeQuiz) {
    quizState.value = app.$Running;
    toast.success(app.$ResumeQuizMessage);
  } else if (
    message.status == app.$Fail &&
    message.event == app.$InvitationCodeValidation
  ) {
    console.error(message);
    return await router.push(
      "/join?status=" + message.status + "&error=" + message.data
    );
  }
  // unauthorized ? -> redirect to login page
  else if (message.status == app.$Fail && message.data == app.$Unauthorized) {
    console.error(message);
    router.push(
      "/account/login?error=" + message.data + "&url=" + route.fullPath
    );
    return;
  } else if (message.data === app.$Unauthorized) {
    toast.error(
      "You are unauthorized to access the resource or Your JWT token is expired"
    );
  } else {
    if (message?.component === "Question") {
      // Straight from the lobby: the quiz has just started.
      if (inLobby.value) fanfare(0.25);
      quizState.value = app.$Running;
      if (message.event == app.$GetQuestion) {
        currentQuestionId.value = message.data?.id || "";
        restoredAnswer.value = message.data?.answer?.[0] || 0;
      }
      selectedAnswer.value = restoredAnswer.value;
    }
    data.value = message;
    currentComponent.value = message.component;
  }
};

async function handleNetworkEvent() {
  // A policy update also closes the connection: send the player to agree
  // instead of showing "Problem connecting with server".
  if (await redirectIfConsentMissing()) return;
  showConnectingBar.value = true;
}

function hideConnectingBar() {
  showConnectingBar.value = false;
}

function handleNetworkEstablished() {
  showConnectingBar.value = false;
  showReconnectedBar.value = true;

  setTimeout(() => {
    showReconnectedBar.value = false;
  }, 2000);
}

const sendAnswer = async (answers) => {
  selectedAnswer.value = 0;
  try {
    const question = currentQuestionId.value;
    const { error, stored } = await userOperationHandler.value.handleSendAnswer(
      answers,
      userPlayedQuiz.value,
      sessionId.value
    );

    if (error) {
      rejectedAnswers.value += 1;
      toast.error(error);
      return;
    }
    // The question has moved on while the answer was on its way.
    if (question !== currentQuestionId.value) return;
    if (stored) toast.info("You had already answered this question.");
    // The stage shows the answer going in, so no message is needed on top of it.
    const given = stored || answers;
    if (given.length > 0) {
      selectedAnswer.value = given[0];
      answerChannel?.postMessage({ question, answer: given[0] });
    }
  } catch {
    rejectedAnswers.value += 1;
    toast.error("An error occurred while submitting the answer.");
  }
};

definePageMeta({
  layout: "stage",
  hideSidebar: true,
  hideFooter: true,
  stageImmersive: true,
});

useSeoMeta({
  title: "Play Live Quiz - jovVix",
  description:
    "Answer questions in real time and climb the live scoreboard in this jovVix multiplayer quiz game.",
  robots: "noindex, nofollow",
});

onBeforeUnmount(() => {
  cancelled.value = true;
  answerChannel?.close();
  userOperationHandler.value?.dispose();
  stageUi.value.plain = false;
});
</script>

<template>
  <RoomConnection :session-id="sessionId" />
  <div v-if="stageUi.plain" class="bg-image"></div>
  <div>
    <div v-if="showConnectingBar" class="top-bar-red">
      <div class="doodle">&#128641;</div>
      <div class="text-inside-bar">
        Problem connecting with server, reconnecting...
      </div>
      <button class="close-button" @click="hideConnectingBar">×</button>
    </div>

    <div v-if="showReconnectedBar" class="top-bar-green">
      <div class="text-inside-bar">Reconnected &#128515;</div>
    </div>

    <Playground
      :full-screen-enabled="myRef"
      @is-full-screen="handleCustomChange"
    >
      <div
        v-if="showQuizTitleBar"
        class="flex justify-center px-3 pt-3 sm:px-6 sm:pt-4 md:px-10"
      >
        <div
          class="inline-flex max-w-full items-center gap-3 rotate-[-0.4deg] jv-border-rough bg-jv-white px-3 py-2 shadow-brutal-sm sm:gap-4 sm:px-5 sm:py-2.5"
          :title="quizTitle"
        >
          <span
            class="grid size-9 shrink-0 rotate-[2deg] place-items-center rounded-full border-[2px] border-jv-ink bg-jv-yellow text-jv-ink sm:size-10"
            aria-hidden="true"
          >
            <span class="text-[16px] font-black sm:text-[18px]">Q</span>
          </span>
          <div class="flex min-w-0 flex-col">
            <p
              class="font-body text-[10px] font-bold uppercase tracking-[0.12em] text-jv-muted sm:text-[12px]"
            >
              Playing
            </p>
            <p
              class="min-w-0 truncate font-headings text-[18px] leading-tight text-jv-ink sm:text-[22px]"
            >
              {{ quizTitle }}
            </p>
          </div>
        </div>
      </div>

      <!-- <UserName :user-name="firstname"></UserName> -->

      <QuizPlayerLobby
        v-if="inLobby"
        :connecting="currentComponent === 'Loading'"
        :data="data"
        :code="code"
        :user-name="mounted ? firstname : ''"
        :quiz-title="quizTitle"
        :participants="participants"
      ></QuizPlayerLobby>
      <!-- The game itself: one screen from "get ready" to the rank board. -->
      <QuizPlayScreen
        v-else-if="inGame"
        :data="data"
        :user-name="username"
        :display-name="firstname"
        :quiz-title="quizTitle"
        :code="code"
        :restored-answer="restoredAnswer"
        :selected-answer="selectedAnswer"
        :rejected="rejectedAnswers"
        :quiz-state="quizState"
        @send-answer="sendAnswer"
      ></QuizPlayScreen>
    </Playground>
  </div>
</template>

<style scoped>
.top-bar-red,
.top-bar-green {
  background-color: #e41d3b;
  color: #000000;
  padding: 10px 0;
  text-align: center;
  opacity: 1;
  transition: opacity 0.3s ease-in-out;
  position: relative;
}

.top-bar-green {
  background-color: green;
}

.text-inside-bar {
  display: inline-block;
  font-size: 18px;
}

@keyframes doodle-animation {
  0% {
    left: calc(100% + 50px);
  }

  100% {
    left: -50px;
  }
}

.doodle {
  position: absolute;
  animation: doodle-animation 5s linear infinite;
  font-size: 24px;
}

.close-button {
  position: absolute;
  top: 5px;
  right: 10px;
  background: none;
  border: none;
  cursor: pointer;
  color: white;
  font-size: 20px;
}

.close-button:hover {
  color: #ccc;
}

.bg-image {
  background-image: url("@/assets/images/que-web-bg.webp");
  position: fixed;
  right: 0;
  bottom: 0;
  min-width: 100%;
  min-height: 100%;
  width: 100%;
  height: auto;
  z-index: -1;
  opacity: 0.2;
}

@media (max-width: 576px) {
  .bg-image {
    background-image: url("@/assets/images/Que-mob-bg.webp");
  }
}
</style>
