<script setup>
// core dependencies
import { usePush } from "notivue";

// custom component
import { useSystemEnv } from "~/composables/envs.js";
import { useRouter } from "nuxt/app";
import AdminOperations from "~~/composables/admin_operation";

import { useInvitationCodeStore } from "~/store/invitationcode";
import { useListUserstore } from "~/store/userlist";
import { useUserThatSubmittedAnswer } from "~/store/userSubmittedAnswer";
import { storeToRefs } from "pinia";
import { useSessionStore } from "~~/store/session";
import { useUsersStore } from "~~/store/users";
import {
  handleConsentRequired,
  isConsentRequired,
  readApiError,
} from "@/composables/apiError";
import { giveConsent } from "@/composables/consent";
import { redirectIfConsentMissing } from "@/composables/consentConnection";
import {
  requestQuizLocation,
  saveQuizLocation,
  waitForLocationNotice,
} from "@/composables/quizLocation";
import { useSessionTitle } from "@/composables/sessionTitle";
import { useQuizEndedAt, useStage, useStageUi } from "@/composables/useStage";
import QuizHostNameStage from "@/components/Quiz/HostNameStage.vue";
import QuizPlayScreen from "@/components/Quiz/PlayScreen.vue";
const sessionStore = useSessionStore();
const { setSession, setLastComponent, getLastComponent, setActiveQuizTitle } =
  sessionStore;
const usersStore = useUsersStore();

const invitationCodeStore = useInvitationCodeStore();
const { invitationCode } = storeToRefs(invitationCodeStore);

const listUserStore = useListUserstore();
const { addUser, removeAllUsers } = listUserStore;

const usersThatSubmittedAnswer = useUserThatSubmittedAnswer();
const { addUserSubmittedAnswer, resetUsersSubmittedAnswers } =
  usersThatSubmittedAnswer;

// define nuxt configs
const route = useRoute();
const router = useRouter();
const toast = usePush();
const app = useNuxtApp();
const { apiUrl } = useRuntimeConfig().public;
useSystemEnv();

// define props and emits
const myRef = ref(false);
const data = ref({});
const confirmNeeded = reactive({
  show: false,
  title: "title",
  message: "message",
  positive: "save",
  negative: "Cancel",
  action: "skip",
});
const terminating = ref(false);
let disposed = false;
const lobbyError = ref("");
// Another tab is hosting this quiz: say so, and take over when that one closes.
const elsewhere = ref(false);
const currentComponent = ref("Loading");
const adminOperationHandler = ref();
const session_id = route.params.session_id;

const { quizTitle, learnTitle } = useSessionTitle(session_id);
const runningQuizJoinUser = ref(0);
const isPauseQuiz = ref(false);
const selectedAnswer = ref(0);
const hostParticipates = ref(false);
const hostPlayedQuiz = ref("");
const hostName = ref("");
const hostUserId = ref("");
const hostUsername = ref("");
const participationPending = ref(false);
const isSolo = ref(route.query.mode === "solo");
const isPublicQuiz = ref(false);
let soloStarting = false;
const hostNameError = ref("");
const hostNameSuggestions = ref([]);
const restoredAnswer = ref(0);
const questionRenderKey = ref(0);
const restoredSubmissions = ref([]);
const restoredQuestionId = ref("");

// Public-quiz guests land here with session_id="new" and a quiz_id query — they
// need to pick a display name before the guest user + public session are created.
const PENDING_SENTINEL = "new";
// How long "Opening the room" stays on the wall at the least.
const OPENING_MS = 1300;

// The lobby, the game and the name card for a guest sit on the 3D stage, so a guest and a
// signed-in host walk into the same studio. The solo start and the error card have not
// moved there: for those the stage is put away and they look as they did under the
// "empty" layout.
const stage = useStage();
const stageUi = useStageUi();
const quizEndedAt = useQuizEndedAt();
const inLobby = computed(
  () =>
    ["Loading", "Waiting"].includes(currentComponent.value) &&
    session_id !== PENDING_SENTINEL &&
    !isSolo.value &&
    !lobbyError.value
);
const inGame = computed(
  () =>
    ["Question", "Score"].includes(currentComponent.value) && !lobbyError.value
);
// Set further down, once the page knows whether this visitor still has to pick a name.
const namingGuest = ref(
  session_id === PENDING_SENTINEL && route.query.public === "1"
);
watch(
  [inLobby, inGame, namingGuest],
  ([lobby, game, naming]) => {
    // On the server the layout is drawn before this page: it could no longer follow.
    if (!import.meta.client) return;
    stageUi.value.plain = !lobby && !game && !naming;
  },
  { immediate: true }
);

// The game is played at the answer blocks, with the room standing around them: as many as
// are playing, and nobody in a solo game. The lobby clears the stage's count as it leaves, so
// the count is taken just before that.
let roomSize = 0;
watch(
  inLobby,
  (lobby) => {
    // The host's lobby seats its players by name (stage.roster), not by count.
    if (!lobby) roomSize = stage.players || stage.roster?.length || 0;
  },
  { flush: "sync" }
);
let staged = false;
watch(
  [inGame, isSolo, runningQuizJoinUser],
  ([game, solo, joined]) => {
    if (!import.meta.client) return;
    if (game) {
      staged = true;
      stage.route = "play";
      // A live quiz always plays to a full house; only a solo game has an empty room.
      stage.players = solo ? 0 : Math.max(roomSize, Number(joined) || 0, 1);
    } else if (staged) {
      staged = false;
      stage.players = 0;
      stage.whenReady(() => stage.options());
    }
  },
  { flush: "post", immediate: true }
);

const participationUrl = computed(
  () =>
    `${apiUrl}/quiz/host-participation?active_quiz_id=${encodeURIComponent(session_id)}`
);
const loadParticipation = async () => {
  const response = await $fetch(participationUrl.value, {
    credentials: "include",
  });
  const participation = response.data;
  isSolo.value = !!participation.is_solo;
  isPublicQuiz.value = !!participation.is_public;
  hostParticipates.value = participation.enabled;
  hostPlayedQuiz.value = participation.user_played_quiz || "";
  hostName.value = participation.name || "Host";
  hostUserId.value = participation.user_id || "";
  hostUsername.value = participation.username || "";
  restoredAnswer.value = participation.answer?.[0] || 0;
  restoredSubmissions.value = participation.submitted || [];
  restoredQuestionId.value = participation.question_id || "";
  selectedAnswer.value = restoredAnswer.value;
};
const updateHostParticipation = async (enabled, playerName = "") => {
  participationPending.value = true;
  hostNameError.value = "";
  hostNameSuggestions.value = [];
  try {
    await $fetch(participationUrl.value, {
      method: "PUT",
      credentials: "include",
      body: { enabled, player_name: playerName },
    });
    await loadParticipation();
    if (isSolo.value && enabled && hostPlayedQuiz.value) {
      void saveQuizLocation(session_id, hostPlayedQuiz.value, apiUrl);
    }
  } catch (error) {
    const detail = error?.data?.data;
    if (
      enabled &&
      error?.statusCode === 409 &&
      detail &&
      typeof detail === "object"
    ) {
      hostNameError.value =
        detail.message ||
        "This name is already taken. Choose another name for this quiz.";
      hostNameSuggestions.value = detail.suggestions || [];
    } else if (
      enabled &&
      error?.statusCode === 400 &&
      typeof detail === "string"
    ) {
      hostNameError.value = detail;
    } else {
      toast.error(
        typeof detail === "string" ? detail : "Unable to update participation"
      );
    }
  } finally {
    participationPending.value = false;
  }
};
const sendHostAnswer = async (answers) => {
  try {
    const elapsed = Math.max(
      1,
      adminOperationHandler.value.getAnswerResponseTime() || 1
    );
    await $fetch(
      `${apiUrl}/quiz/answer?user_played_quiz=${hostPlayedQuiz.value}&session_id=${session_id}`,
      {
        method: "POST",
        credentials: "include",
        body: {
          id: adminOperationHandler.value.currentQuestion,
          keys: answers,
          response_time: elapsed,
        },
      }
    );
    selectedAnswer.value = answers[0] || 0;
  } catch (error) {
    const stored = error?.data?.data?.answer;
    if (error?.statusCode === 409 && stored?.length) {
      selectedAnswer.value = stored[0];
      toast.info("You had already answered this question.");
      return;
    }
    questionRenderKey.value += 1;
    toast.error(error?.data?.data || "Failed to submit answer");
  }
};

const pendingQuizId = computed(() =>
  session_id === PENDING_SENTINEL ? route.query.quiz_id || "" : ""
);
const showHostNameModal = ref(
  session_id === PENDING_SENTINEL && route.query.public === "1"
);
const hostNameSubmitting = ref(false);
// A guest who is already signed in but must agree to a new policy version.
// The name box opens with their name and avatar; if they keep both, the same
// guest is reused (like the join page) instead of creating a new one.
const returningGuest = ref(null);
watch(
  [showHostNameModal, lobbyError],
  ([naming, error]) => {
    namingGuest.value = naming && !error;
  },
  { immediate: true }
);

const quizState = computed(() =>
  isPauseQuiz.value ? app.$Pause : app.$Running
);

// event handlers
const reloadLobby = () => window.location.reload();

const handleCustomChange = (isFullScreenEvent) => {
  if (!isFullScreenEvent && myRef.value) {
    toast.error("exit fullscreen mode unexpectedly!!!");
    // handle unexpected behavior
  }
};

const recoverHostRoom = async () => {
  try {
    const { data: room } = await $fetch(
      `${apiUrl}/rooms/lookup?session_id=${encodeURIComponent(session_id)}`,
      { credentials: "include" }
    );
    if (disposed) return false;
    if (
      !["lobby", "playing"].includes(room.phase) ||
      room.session_id !== session_id
    ) {
      adminOperationHandler.value?.dispose();
      await router.replace(`/room/${room.id}`);
      return false;
    }
  } catch (err) {
    if (err?.statusCode !== 404) throw err;
  }
  return true;
};

// main functions
onMounted(async () => {
  if (!import.meta.client) return;
  // The stage's camera for the host lobby: the stands under the big screen.
  stage.route = "host";
  // Guests with a pending session pick a name first; the socket setup runs
  // after the name modal submission redirects to the real session URL.
  if (showHostNameModal.value) {
    let who = null;
    try {
      who = await $fetch(`${apiUrl}/user/who`, {
        credentials: "include",
      });
      if (who?.data) {
        const response = await $fetch(
          `${apiUrl}/quizzes/${pendingQuizId.value}/public_session${isSolo.value ? "?mode=solo" : ""}`,
          { method: "POST", credentials: "include" }
        );
        if (!response?.data) throw new Error("Unable to start quiz");
        removeAllUsers();
        setSocketObject(null);
        setSession(response.data);
        await router.replace(
          `/admin/arrange/${response.data}?public=1${isSolo.value ? "&mode=solo" : ""}`
        );
      }
    } catch (error) {
      // A returning guest who has not agreed to the current policy version
      // (consent flow on) also keeps the name form: it shows the consent box,
      // and submitting it creates the guest with consent.
      if (isConsentRequired(error)) {
        // A registered user agrees on the consent page, not in the guest
        // name box (which would create a new guest for them).
        if (who?.data?.role === "admin-user") {
          showHostNameModal.value = false;
          handleConsentRequired(true);
          return;
        }
        if (who?.data?.role === "guest-user") {
          returningGuest.value = who.data;
        }
        return;
      }
      // Only a genuine 401 (no valid identity yet) keeps the name form. Any other
      // failure must surface instead of being mistaken for a brand-new guest.
      if (error?.statusCode !== 401 && error?.status !== 401) {
        showHostNameModal.value = false;
        lobbyError.value =
          "Could not start the quiz automatically. Please try again.";
      }
    }
    return;
  }
  try {
    if (!(await recoverHostRoom())) return;
    await loadParticipation();
    if (disposed) return;
    if (isSolo.value) {
      if (hostPlayedQuiz.value) {
        // Resuming a game: the notice may not be on screen, so never prompt here.
        void saveQuizLocation(session_id, hostPlayedQuiz.value, apiUrl);
      } else {
        await waitForLocationNotice();
        if (disposed) return;
        requestQuizLocation(session_id);
      }
    }
    const lastRenderedComponent = getLastComponent();
    if (socketObject && lastRenderedComponent !== "Waiting") {
      adminOperationHandler.value = new AdminOperations(
        session_id,
        handleQuizEvents,
        handleNetworkEvent,
        confirmSkip,
        recoverHostRoom
      );
      continueAdmin();
    } else {
      adminOperationHandler.value = new AdminOperations(
        session_id,
        handleQuizEvents,
        handleNetworkEvent,
        confirmSkip,
        recoverHostRoom
      );
      connectAdmin();
    }
  } catch (err) {
    console.error(err);
    if (err?.statusCode === 401) {
      lobbyError.value =
        "Your session has expired. Please sign in and try again.";
    } else if (err?.statusCode === 403 || err?.statusCode === 404) {
      lobbyError.value =
        "This quiz session is unavailable, or you do not have access to host it.";
    } else {
      lobbyError.value =
        "The quiz lobby could not connect. Please check your connection and try again.";
    }
  }
});

const handleHostNameSubmit = async ({
  name,
  avatarName,
  consent,
  unchanged,
}) => {
  if (hostNameSubmitting.value) return;
  if (!pendingQuizId.value) {
    toast.error("Missing quiz to host. Please pick a quiz again.");
    await router.replace("/");
    return;
  }
  hostNameSubmitting.value = true;
  // The wall says the room is being opened. That has to be on screen long enough to be read,
  // however fast the server answers.
  const beat = new Promise((resolve) => setTimeout(resolve, OPENING_MS));
  try {
    // The name box reports whether the guest kept the name and avatar it
    // opened with (it removes spaces, so the names can't be compared here).
    const guestUnchanged = returningGuest.value && unchanged;
    if (guestUnchanged && consent) {
      // Same guest, same name and avatar: record the new agreement ("gate",
      // as on the join page) and keep using this guest.
      await giveConsent("gate");
    } else {
      const userRes = await $fetch(
        `${apiUrl}/user/${encodeURIComponent(
          name
        )}?avatar_name=${encodeURIComponent(avatarName)}${
          // The guest ticked the consent box (consent flow on only).
          consent ? "&consent=true" : ""
        }`,
        {
          method: "POST",
          credentials: "include",
          headers: { Accept: "application/json" },
        }
      );
      const guest = userRes?.data;
      if (guest) {
        usersStore.setUserData({
          role: "guest-user",
          avatar: guest.img_key || avatarName,
          firstname: guest.first_name || name,
          username: guest.username || name,
        });
      }
    }

    const sessionRes = await $fetch(
      `${apiUrl}/quizzes/${pendingQuizId.value}/public_session${isSolo.value ? "?mode=solo" : ""}`,
      {
        method: "POST",
        credentials: "include",
        headers: { Accept: "application/json" },
      }
    );
    const newSessionId = sessionRes?.data;
    if (!newSessionId) {
      toast.error("Error while starting quiz.");
      return;
    }

    removeAllUsers();
    setSocketObject(null);
    setSession(newSessionId);
    await beat;
    // The wall keeps saying so until the lobby's own page has taken over.
    await router.replace(
      `/admin/arrange/${newSessionId}?public=1${isSolo.value ? "&mode=solo" : ""}`
    );
    showHostNameModal.value = false;
  } catch (error) {
    // readApiError turns consent_required into a readable sentence.
    toast.error(readApiError(error, "Error while starting quiz."));
  } finally {
    hostNameSubmitting.value = false;
  }
};

onBeforeUnmount(() => {
  clearTimeout(resumeTimer);
  disposed = true;
  setLastComponent(currentComponent.value);
  adminOperationHandler.value?.dispose();
  setSocketObject(null);
  stageUi.value.plain = false;
  if (staged) {
    stage.players = 0;
    stage.whenReady(() => stage.options());
  }
});

const handleQuizEvents = async (message) => {
  elsewhere.value = message.data === app.$HostElsewhere;
  if (elsewhere.value) return;
  if (message.status === app.$Fail && message.event === app.$StartQuiz) {
    toast.error(
      typeof message.data === "string"
        ? message.data
        : message.data?.data || "Unable to start quiz"
    );
    return;
  }
  if (message.status == app.$Error) {
    return await router.push(
      "/error?status=" + message.status + "&error=" + message.data
    );
  } else if (message.event == app.$TerminateQuiz) {
    return await goToScoreboardAfterTerminate();
  } else if (message.event == app.$RedirectToAdmin) {
    return await router.push("/admin/arrange/" + message.data.sessionId);
  } else if (
    message.data == app.$InvitationCodeNotFound ||
    message.data == app.$QuizSessionValidationFailed ||
    message.data == app.$SessionWasCompleted
  ) {
    return await router.push(
      "/admin/arrange?status=" + message.status + "&error=" + message.data
    );
  } else if (
    message.event === app.$EventAnswerSubmittedByUser &&
    message.action === app.$ActionAnserSubmittedByUser
  ) {
    addUserSubmittedAnswer(message.data);
  } else if (message.component === "Running") {
    runningQuizJoinUser.value = message.data;
  } else {
    if (message.component != "Question") {
      resetUsersSubmittedAnswers();
    }
    if (
      message.status == app.$Fail &&
      message.event == app.$InvitationCodeValidation
    ) {
      return await router.push(
        "/join?status=" + message.status + "&error=" + message.data
      );
    }
    // unauthorized ? -> redirect to login page
    if (message.status == app.$Fail && message.data == app.$Unauthorized) {
      router.push(
        "/account/login?error=" + message.data + "&url=" + route.fullPath
      );
      return;
    }
    data.value = message;
    currentComponent.value = message.component;
    if (message.component === "Question") {
      if (
        message.event === app.$GetQuestion &&
        message.data?.id !== restoredQuestionId.value
      ) {
        restoredAnswer.value = 0;
        restoredSubmissions.value = [];
      }
      if (
        message.event === app.$GetQuestion &&
        message.data?.id === restoredQuestionId.value &&
        restoredSubmissions.value.length
      ) {
        resetUsersSubmittedAnswers();
        restoredSubmissions.value.forEach(addUserSubmittedAnswer);
        restoredSubmissions.value = [];
      }
      if (message.event === app.$Counter) {
        selectedAnswer.value = 0;
        restoredAnswer.value = 0;
        restoredSubmissions.value = [];
        restoredQuestionId.value = "";
      }
    }
    confirmNeeded.value = {
      show: false,
    };

    // Capture the quiz title whenever it shows up so the post-quiz
    // scoreboard view can display it without an extra API call.
    const inboundTitle =
      message?.data?.quizTitle ||
      message?.data?.title ||
      message?.data?.data?.quizTitle;
    if (inboundTitle) {
      setActiveQuizTitle(inboundTitle);
    }
    // The first messages mean the session is open, so the API lists it now.
    learnTitle();

    if (currentComponent.value == "Waiting") {
      if (isSolo.value && !soloStarting && message.data?.code !== undefined) {
        soloStarting = true;
        await updateHostParticipation(true);
        if (!hostParticipates.value) {
          soloStarting = false;
          lobbyError.value = "Unable to start solo quiz. Please try again.";
          return;
        }
        adminOperationHandler.value.quizStartRequest();
      }
      if (invitationCode.value != undefined && Array.isArray(message.data)) {
        addUser(message.data);
      }
      if (message.data?.code !== undefined) {
        invitationCode.value = message.data.code;
      }
    }
  }
};

const connectAdmin = () => {
  adminOperationHandler.value.connectAdmin();
};

const continueAdmin = () => {
  adminOperationHandler.value.continueAdmin();
};

async function handleNetworkEvent(message) {
  // A policy update also closes the connection: send the host to agree
  // instead of showing a connection error.
  if (await redirectIfConsentMissing()) return;
  toast.warning(message + ", please reload the page");
}

const startQuiz = () => {
  if (participationPending.value) return;
  adminOperationHandler.value.quizStartRequest();
};

const askSkip = () => {
  adminOperationHandler.value.requestSkip(false);
};

// askFor20SecTimerToSkip
const askSkipTimer = () => {
  clearTimeout(resumeTimer);
  isPauseQuiz.value = false;
  adminOperationHandler.value.requestSkipTimer();
};

// The quiz can only be paused between questions, on the answer and the rank board. Resume
// means "carry on": the players are told the quiz is running again and the room moves to the
// next countdown at once. Left to itself the server would keep the rank board up for whatever
// was left of its own timer when Pause was pressed.
let resumeTimer = null;
const handlePauseQuiz = () => {
  isPauseQuiz.value = !isPauseQuiz.value;
  adminOperationHandler.value.requestPauseQuiz(isPauseQuiz.value);
  clearTimeout(resumeTimer);
  if (!isPauseQuiz.value)
    resumeTimer = setTimeout(
      () => adminOperationHandler.value?.requestSkipTimer(),
      200
    );
};

const confirmSkip = (message) => {
  confirmNeeded.title = "Skip this question?";
  confirmNeeded.message = message.data;
  confirmNeeded.positive = "Skip";
  confirmNeeded.negative = "Keep waiting";
  confirmNeeded.action = "skip";
  confirmNeeded.show = true;
};

// Clean up local session state and route the host to the results view. Shared by
// both the inbound terminate_quiz handler and the host-initiated "End Quiz" button.
const goToScoreboardAfterTerminate = async () => {
  quizEndedAt.value = Date.now();
  adminOperationHandler.value?.dispose();
  setSocketObject(null);
  invitationCode.value = undefined;
  removeAllUsers();
  setSession(null);
  // Authenticated guest hosts can view their own scoreboard and continue the room.
  const isGuestHost = usersStore.getUserData()?.role === "guest-user";
  if (isSolo.value)
    return await router.push(`/solo/results/${hostPlayedQuiz.value}`);
  const scoreboardPath = `/admin/scoreboard?winner_ui=true&aqi=${session_id}`;
  if (isGuestHost && hostParticipates.value && hostPlayedQuiz.value) {
    return await router.push(
      `/join/${encodeURIComponent(hostUsername.value)}/scoreboard?user_played_quiz=${hostPlayedQuiz.value}&host=1`
    );
  }

  return await router.push(scoreboardPath);
};

const askEndQuiz = () => {
  confirmNeeded.title = "End the quiz for everyone?";
  confirmNeeded.message =
    "Players go straight to the final results. Scores so far are kept. This cannot be undone.";
  confirmNeeded.positive = "End quiz";
  confirmNeeded.negative = "Keep playing";
  confirmNeeded.action = "endQuiz";
  confirmNeeded.show = true;
};

const endQuiz = async () => {
  if (terminating.value) return;
  terminating.value = true;
  try {
    await $fetch(`${apiUrl}/quiz/terminate?session_id=${session_id}`, {
      method: "GET",
      credentials: "include",
    });
    await goToScoreboardAfterTerminate();
  } catch (error) {
    console.error("failed to end quiz", error);
    toast.error("Failed to end the quiz. Please try again.");
  } finally {
    terminating.value = false;
  }
};

const handleModal = (confirm) => {
  const action = confirmNeeded.action;
  confirmNeeded.show = false;
  if (!confirm) {
    return;
  }
  if (action === "endQuiz") {
    endQuiz();
  } else {
    adminOperationHandler.value.requestSkip(true);
  }
};

definePageMeta({
  layout: "stage",
  hideSidebar: true,
  hideFooter: true,
  // The lobby and the game run without the stage's top nav.
  stageImmersive: true,
  // Public-quiz guests transition from /admin/arrange/new?... to /admin/arrange/<sessionId>?...
  // — keying on fullPath forces a fresh mount so the captured `session_id` const picks up
  // the real session id and the admin socket connects against it.
  key: (route) => route.fullPath,
});

useSeoMeta({
  title: () =>
    quizTitle.value ? `${quizTitle.value} - jovVix` : "Quiz Session - jovVix",
  description: "Configure and launch your live quiz session on jovVix.",
  robots: "noindex, nofollow",
});
// custom class to bind component with
</script>

<template>
  <RoomConnection
    v-if="session_id !== PENDING_SENTINEL && !isSolo"
    :session-id="String(session_id)"
    is-host
  />
  <div v-if="stageUi.plain" class="bg-image"></div>
  <!-- A guest says who they are in the studio itself, one step before its lobby. -->
  <QuizHostNameStage
    v-if="namingGuest"
    :key="returningGuest ? 'returning-guest' : 'new-guest'"
    :solo="isSolo"
    :submitting="hostNameSubmitting"
    :quiz-title="quizTitle"
    :initial-name="returningGuest?.firstname || ''"
    :initial-avatar="returningGuest?.avatar || ''"
    @submit="handleHostNameSubmit"
  />
  <main v-else-if="lobbyError" class="min-h-screen bg-jv-canvas p-6">
    <section
      role="alert"
      class="mx-auto max-w-xl jv-border-rough bg-jv-white p-6 shadow-brutal-sm"
    >
      <h1 class="font-headings text-3xl">Unable to load quiz lobby</h1>
      <p class="mt-3">{{ lobbyError }}</p>
      <button
        type="button"
        class="mt-5 rounded-full bg-jv-coral px-5 py-2 font-bold text-white"
        @click="reloadLobby"
      >
        Try again
      </button>
      <NuxtLink to="/" class="ml-4 font-bold underline">Back to home</NuxtLink>
    </section>
  </main>
  <Playground
    v-else
    :full-screen-enabled="myRef"
    @is-full-screen="handleCustomChange"
  >
    <UtilsConfirmModal
      v-if="confirmNeeded.show"
      :modal-title="confirmNeeded.title"
      :modal-message="confirmNeeded.message"
      :model-positive-message="confirmNeeded.positive"
      :model-negative-message="confirmNeeded.negative || 'Cancel'"
      @confirm-message="(c) => handleModal(c)"
    ></UtilsConfirmModal>
    <QuizHostElsewhere
      v-if="elsewhere && !inLobby"
      class="fixed inset-x-4 top-20 z-40 mx-auto max-w-[560px]"
      @retry="adminOperationHandler?.retryNow()"
    />
    <div
      v-if="
        isSolo &&
        (currentComponent === 'Loading' || currentComponent === 'Waiting')
      "
      role="status"
      data-fill-screen
      class="grid flex-1 place-content-center gap-3 px-4 text-center text-jv-ink"
    >
      <h1 class="font-headings text-4xl">Getting your quiz ready</h1>
      <p class="font-bold">Your solo game will start automatically.</p>
      <p class="text-sm">
        Your browser may ask for your location. If you allow it, we save only
        your approximate location and city, to see where jovVix is used. You can
        say no and still play.
      </p>
    </div>
    <!-- A guest host is still picking a name: the old placeholder waits behind the form. -->
    <QuizWaitingSpaceSkeleton
      v-else-if="!inLobby && currentComponent == 'Loading'"
    >
    </QuizWaitingSpaceSkeleton>
    <!-- One lobby for every way a host arrives here; while the room connects it shows
         the same screen without a code. -->
    <QuizHostLobby
      v-else-if="inLobby"
      :data="data"
      :connecting="currentComponent == 'Loading'"
      :elsewhere="elsewhere"
      :quiz-title="quizTitle"
      :allow-host-participation="isPublicQuiz"
      :host-participates="hostParticipates"
      :host-name="hostName"
      :host-user-id="hostUserId"
      :participation-pending="participationPending"
      :host-name-error="hostNameError"
      :host-name-suggestions="hostNameSuggestions"
      @update-host-participation="updateHostParticipation"
      @retry-host-participation="(name) => updateHostParticipation(true, name)"
      @cancel-host-name="
        hostNameError = '';
        hostNameSuggestions = [];
      "
      @start-quiz="startQuiz"
      @retry="adminOperationHandler?.retryNow()"
    >
    </QuizHostLobby>
    <!-- The game itself: one screen from "get ready" to the rank board. -->
    <QuizPlayScreen
      v-else-if="inGame"
      :data="data"
      :is-admin="!isSolo"
      :solo="isSolo"
      :host-participates="hostParticipates"
      :user-name="hostUsername"
      :display-name="hostName"
      :quiz-title="quizTitle"
      :code="invitationCode ?? ''"
      :restored-answer="restoredAnswer"
      :selected-answer="selectedAnswer"
      :rejected="questionRenderKey"
      :quiz-state="quizState"
      :joined="runningQuizJoinUser"
      :terminating="terminating"
      @send-answer="sendHostAnswer"
      @ask-skip="askSkip"
      @ask-skip-timer="askSkipTimer"
      @toggle-pause="handlePauseQuiz"
      @end-quiz="askEndQuiz"
    ></QuizPlayScreen>
  </Playground>
</template>

<style scoped>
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
