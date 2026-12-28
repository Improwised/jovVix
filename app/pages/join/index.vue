<template>
  <main ref="page" class="min-h-dvh pb-20 pt-[104px]">
    <div class="stage-wrap">
      <div
        class="grid min-h-[calc(100vh-190px)] items-center justify-items-start pl-[clamp(0px,5vw,80px)] max-[860px]:justify-items-center max-[860px]:pl-0"
      >
        <div data-stage-cover class="w-[min(430px,100%)]">
          <!-- Session-ended notice (shown when redirected here from /join/play with an error) -->
          <div
            v-if="sessionNotice"
            role="alert"
            aria-live="polite"
            class="relative mb-5 flex flex-col items-start gap-2 rounded-[14px] border-[2.5px] border-jv-ink bg-jv-white py-4 pl-5 pr-11 shadow-brutal"
          >
            <button
              type="button"
              data-stage-ui
              class="absolute right-2 top-2 grid size-7 cursor-pointer place-items-center rounded-full text-jv-muted transition-colors hover:bg-jv-slate hover:text-jv-ink"
              aria-label="Dismiss notice"
              @click="dismissNotice"
            >
              <X class="size-4" :stroke-width="2.4" />
            </button>
            <h3
              class="font-stage-display text-[1.05rem] font-semibold leading-[1.08] tracking-[-0.01em] text-jv-ink"
            >
              {{ sessionNotice.title }}
            </h3>
            <p class="text-[.9rem] text-jv-muted">
              {{ sessionNotice.message }}
            </p>
            <StageButton
              v-if="sessionNotice.showHome !== false"
              to="/"
              variant="coral"
              size="sm"
              aria-label="Return to home"
            >
              Back to home
            </StageButton>
          </div>

          <!-- The form is an "admit one" ticket. The stub (name + button) tears off on
               submit and the ticket is stamped. -->
          <form
            ref="ticket"
            novalidate
            class="stage-ticket relative"
            :class="{ 'stage-torn': torn }"
            @submit.prevent="join_quiz"
          >
            <div
              class="stage-ticket-main relative flex flex-col gap-3 overflow-hidden rounded-t-2xl border-[2.5px] border-b-0 border-jv-ink bg-jv-white px-6 py-[22px]"
            >
              <div class="flex flex-wrap items-center justify-between gap-3.5">
                <StageEyebrow>Admit one</StageEyebrow>
                <span
                  class="inline-flex items-center whitespace-nowrap rounded-full border-[1.5px] border-jv-ink bg-jv-yellow px-[.75em] py-[.5em] text-[.74rem] font-semibold leading-none text-jv-ink"
                >
                  Live quiz
                </span>
              </div>
              <h1
                class="font-stage-display text-[1.75rem] font-bold leading-[1.08] tracking-[-0.02em] text-balance text-jv-ink"
              >
                Take your seat.
              </h1>
              <p class="text-jv-muted">
                Each digit lights a stone on the way to your seat.
              </p>
              <div class="flex flex-col gap-1.5">
                <label for="code" :class="fieldLabel">Invitation code</label>
                <StageCodeInput
                  id="code"
                  ref="codeInput"
                  v-model="code"
                  big
                  :bad="codeBad"
                  :lit="torn"
                  :disabled="torn"
                  :class="{ 'stage-shake': codeShaking }"
                  describedby="join-code-error"
                  @animationend="codeShaking = false"
                />
              </div>
              <p
                id="join-code-error"
                role="status"
                aria-live="polite"
                class="-mb-2 -mt-2.5 min-h-[1.3em] text-[.86rem] font-bold text-jv-accent-red"
              >
                {{ codeError }}
              </p>
              <span
                class="stage-stamp pointer-events-none absolute bottom-4 right-[18px] rounded-[10px] border-[3.5px] border-jv-accent-red bg-white/60 px-[.7em] py-[.35em] font-stage-display text-[1.15rem] font-extrabold uppercase leading-none tracking-[.06em] text-jv-accent-red opacity-0"
                aria-hidden="true"
              >
                You're in
              </span>
            </div>
            <div
              class="stage-perf relative z-[2] mx-3.5 h-0"
              aria-hidden="true"
            ></div>
            <div
              class="stage-stub flex origin-[12%_0] flex-col gap-3 rounded-b-2xl border-[2.5px] border-t-0 border-jv-ink bg-jv-yellow-soft px-6 py-[22px]"
            >
              <label for="username" :class="[fieldLabel, '-mb-1']">
                Your quiz name
              </label>
              <div
                class="flex items-center gap-2.5"
                :class="{ 'stage-shake': nameShaking }"
                @animationend="nameShaking = false"
              >
                <button
                  type="button"
                  data-stage-ui
                  title="Change avatar colour"
                  aria-label="Change avatar colour"
                  class="cursor-pointer border-0 bg-transparent p-0 transition-transform duration-150 hover:-translate-y-[3px] hover:-rotate-6 active:scale-[.92]"
                  :disabled="torn"
                  @click="rerollAvatar"
                >
                  <StageAvatar :color="avatarColor" size="lg" />
                </button>
                <input
                  id="username"
                  ref="nameInput"
                  v-model="playerName"
                  type="text"
                  name="username"
                  maxlength="12"
                  autocomplete="off"
                  placeholder="Pick a name"
                  :disabled="torn"
                  class="w-full min-w-0 rounded-[10px] border-2 border-jv-ink bg-jv-white px-[.9em] py-[.75em] text-jv-ink placeholder:text-[#8c8c8c] focus-visible:outline-[3px] focus-visible:outline-offset-[3px] focus-visible:outline-jv-ink disabled:bg-jv-slate disabled:text-jv-muted"
                  @input="
                    nameError = '';
                    nameSuggestions = [];
                    playerNameEdited = true;
                  "
                />
                <StageButton
                  type="button"
                  variant="ghost"
                  size="sm"
                  title="Surprise me"
                  aria-label="Pick a random name for me"
                  :disabled="torn"
                  @click="surpriseName"
                >
                  <StageIcon name="spark" />
                </StageButton>
              </div>
              <div v-if="nameError" role="alert" class="text-[.86rem]">
                <p class="font-bold text-jv-accent-red">{{ nameError }}</p>
                <div
                  v-if="nameSuggestions.length"
                  class="mt-2 flex flex-wrap items-center gap-2"
                >
                  <span class="font-bold">Try:</span>
                  <button
                    v-for="suggestion in nameSuggestions"
                    :key="suggestion"
                    type="button"
                    data-stage-ui
                    class="inline-flex cursor-pointer items-center whitespace-nowrap rounded-full border-[1.5px] border-jv-ink bg-jv-white px-[.75em] py-[.5em] text-[.74rem] font-semibold leading-none text-jv-ink hover:bg-jv-yellow"
                    @click="
                      cue('tick');
                      useSuggestion(suggestion);
                    "
                  >
                    {{ suggestion }}
                  </button>
                </div>
              </div>
              <!-- Consent for guests (only when the consent flow is enabled) -->
              <ConsentCheckbox
                v-if="showJoinNotice"
                id="join-consent"
                v-model="joinConsentTicked"
                :config="consentConfig"
                :text="consentConfig.join_text"
                :default-text="DEFAULT_JOIN_TEXT"
              />
              <p class="text-[.82rem] text-jv-muted">
                Your browser may ask for your location. If you allow it, we save
                only your approximate location and city, to see where jovVix is
                used. You can say no and still play.
              </p>
              <StageButton
                type="submit"
                variant="coral"
                :disabled="
                  authChecking || quickUserPending || torn || joinConsentMissing
                "
              >
                <template v-if="authChecking">Loading…</template>
                <template v-else-if="quickUserPending">Joining…</template>
                <template v-else>
                  Enter lobby
                  <StageIcon name="arrow" />
                </template>
              </StageButton>
            </div>
          </form>
          <p
            class="mt-[18px] rounded-[10px] bg-[rgba(253,251,247,.88)] px-3 py-2 text-center text-[.82rem] text-jv-muted transition-opacity duration-300"
            :class="{ 'opacity-0': torn }"
          >
            No code?
            <NuxtLink to="/quizzes" :class="link"
              >Browse public quizzes</NuxtLink
            >
            <template v-if="!isUserLoggedIn">
              · Want to save progress?
              <NuxtLink to="/account/login" :class="link">Sign in</NuxtLink>
            </template>
          </p>
        </div>
      </div>

      <div
        class="stage-steps mt-[8vh] grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-[18px]"
      >
        <div
          v-for="step in steps"
          :key="step.title"
          data-stage-cover
          class="flex flex-col items-start gap-2 rounded-[14px] border-[2.5px] border-jv-ink bg-jv-white p-5 shadow-brutal"
        >
          <h3
            class="font-stage-display text-[1.05rem] font-semibold leading-[1.08] tracking-[-0.01em] text-jv-ink"
          >
            {{ step.title }}
          </h3>
          <span class="text-jv-muted">{{ step.text }}</span>
        </div>
      </div>
    </div>
  </main>
</template>

<script setup>
import { ref, computed, onBeforeUnmount, onMounted, watch } from "vue";
import { useRouter } from "vue-router";
import { usePush } from "notivue";
import { useUsersStore } from "~~/store/users";
import { useSessionStore } from "~~/store/session";
import { getRandomAvatarName } from "~~/composables/avatar";
import { X } from "lucide-vue-next";
import StageAvatar from "@/components/landing/stage/StageAvatar.vue";
import StageButton from "@/components/landing/stage/StageButton.vue";
import StageCodeInput from "@/components/landing/stage/StageCodeInput.vue";
import StageEyebrow from "@/components/landing/stage/StageEyebrow.vue";
import StageIcon from "@/components/landing/stage/StageIcon.vue";
import ConsentCheckbox from "@/components/common/ConsentCheckbox.vue";
import { requestQuizLocation } from "@/composables/quizLocation";
import {
  DEFAULT_JOIN_TEXT,
  giveConsent,
  loadConsentConfig,
} from "@/composables/consent";
import {
  handleConsentRequired,
  isConsentRequired,
  useConsentNote,
} from "@/composables/apiError";
import {
  useStage,
  useStageCover,
  useStageScroll,
} from "@/composables/useStage";
import { playCodeChange, useStageSound } from "@/composables/useStageSound";

definePageMeta({
  // Shares the stage layout with the home page, so the 3D scene stays alive between them.
  layout: "stage",
});

const fieldLabel =
  "text-[.74rem] font-bold uppercase leading-[1.2] tracking-[.08em] text-jv-ink";
const link =
  "cursor-pointer font-semibold text-jv-coral underline underline-offset-[3px]";
const steps = [
  {
    title: "Get the code",
    text: "The host shares a 6-digit code and a QR on the big screen.",
  },
  {
    title: "Pick a name",
    text: "Choose an avatar. You appear in the lobby the moment you join.",
  },
  {
    title: "Answer fast",
    text: "Tap an option or press 1 to 4. Speed adds to your score.",
  },
];

const route = useRoute();
const { baseUrl } = useRuntimeConfig().public;
const canonicalUrl = new URL(route.path, baseUrl).href;
const shareImageUrl = new URL("/og-image.png", baseUrl).href;

useHead({
  link: [
    { rel: "canonical", href: canonicalUrl },
    { rel: "sitemap", href: new URL("/sitemap.xml", baseUrl).href },
  ],
});

useSeoMeta({
  title: "Join a Live Quiz - jovVix",
  description:
    "Enter a game code to join a live quiz on jovVix. Play real-time multiplayer quizzes from any device and compete on the live scoreboard.",
  ogTitle: "Join a Live Quiz - jovVix",
  ogDescription:
    "Enter a game code to join a live quiz on jovVix. Play real-time multiplayer quizzes from any device and compete on the live scoreboard.",
  ogType: "website",
  ogUrl: canonicalUrl,
  ogImage: shareImageUrl,
});

const userData = useUsersStore();
const { setUserData } = userData;
const sessionStore = useSessionStore();
const { clearPlaySession } = sessionStore;
const authChecking = ref(true);

const codeparam = computed(() => route.query.code || "");

// /join/play/[code] redirects players here with ?status=...&error=... when their
// session can no longer be joined (back-navigated from scoreboard, expired code,
// session terminated). Surface that in-page so the player sees what happened.
const sessionNotice = ref(null);
const noticePresets = {
  "session was completed": {
    title: "That quiz has ended",
    message:
      "This quiz is complete. If the room is still open, enter its code to rejoin your group. Otherwise, join another quiz.",
  },
  "quiz-session-validation-failed": {
    title: "Session no longer active",
    message:
      "This quiz session can't be joined anymore. It may have ended, been terminated, or expired.",
  },
  "invitation code not found": {
    title: "Invitation code expired",
    message:
      "We couldn't find an active quiz for that code. Double-check the code with the host, or try a different one.",
  },
};
const dismissNotice = () => {
  sessionNotice.value = null;
};
onMounted(() => {
  clearPlaySession();

  // Sent here because the privacy policy was updated (consent flow on): say
  // why, once. The guest stays here to agree, so no "Back to Home" button.
  const consentNote = useConsentNote();
  if (consentNote.value) {
    sessionNotice.value = {
      title: "Please agree again",
      message: consentNote.value,
      showHome: false,
    };
    consentNote.value = "";
    return;
  }

  const err = String(route.query.error || "")
    .trim()
    .toLowerCase();
  if (!err) return;
  sessionNotice.value = noticePresets[err] || {
    title: "Couldn't join that quiz",
    message: route.query.error,
  };
});
// A code carried over from the home page or a QR link. It types itself in on arrival,
// one tile and one stone at a time (see onMounted below).
const carriedCode = String(codeparam.value).replace(/\D/g, "").slice(0, 6);
const code = ref("");
const username = ref("");
const firstname = ref("");
const playerName = ref("");
const playerNameEdited = ref(false);
const nameError = ref("");
const nameSuggestions = ref([]);
const isUserLoggedIn = ref(false);
const { apiUrl } = useRuntimeConfig().public;
const router = useRouter();
const toast = usePush();
const userError = ref(false);
const quickUserPending = ref(false);
const avatarName = ref("Sophia");

const consentConfig = ref({ enabled: false });
const isRegisteredUser = ref(false);
// Guests tick the consent box before joining; registered users
// already agreed at sign-up or on the consent page.
const showJoinNotice = computed(
  () => consentConfig.value.enabled && !isRegisteredUser.value
);
const joinConsentTicked = ref(false);
const joinConsentMissing = computed(
  () => showJoinNotice.value && !joinConsentTicked.value
);

onMounted(async () => {
  consentConfig.value = await loadConsentConfig();
});

// ---- the ticket and the 3D stage behind it ----
const stage = useStage();
useStageScroll(null, null, "join");
// No music here: the page is quiet so that what you do is heard. Every sound answers a touch
// of your own (a digit, the ticket tearing, your ball hopping to its seat), so it is on
// until switched off in the nav.
const { cue } = useStageSound({ defaultOn: true });

const codeInput = ref(null);
const nameInput = ref(null);
const codeError = ref("");
const codeBad = ref(false);
const codeShaking = ref(false);
const nameShaking = ref(false);
const torn = ref(false);
const timers = [];
const later = (fn, ms) => timers.push(setTimeout(fn, ms));

// The player's ball on the stage takes the avatar colour and carries the name as a tag.
const avatarColors = [
  "#ff6b6b",
  "#fde047",
  "#cdecd8",
  "#e4dff4",
  "#f8a1a3",
  "#43b581",
  "#8a7bb8",
  "#d97b4f",
];
const avatarIndex = ref(3);
const avatarColor = computed(
  () => avatarColors[avatarIndex.value % avatarColors.length]
);
const showMe = () => {
  stage.meState = { color: avatarColor.value, name: playerName.value.trim() };
  stage.me(stage.meState);
};

function rerollAvatar() {
  avatarIndex.value += 1;
  cue("avatar", { i: avatarIndex.value });
  avatarName.value = getRandomAvatarName();
  showMe();
}

const randomNames = [
  "Witty Otter",
  "Rapid Panda",
  "Quiz Wizard",
  "Lucky Mango",
  "Brainy Fox",
  "Captain Chai",
  "Sly Samosa",
  "Turbo Tiger",
  "Clever Koala",
  "Speedy Dosa",
  "Pixel Parrot",
  "Mighty Mynah",
];
const useSuggestion = (name) => {
  playerName.value = name;
  playerNameEdited.value = true;
  nameError.value = "";
  nameSuggestions.value = [];
};
const surpriseName = () => {
  cue("spark");
  useSuggestion(randomNames[Math.floor(Math.random() * randomNames.length)]);
};

watch(playerName, showMe);
// Each digit lights a stepping stone on the stage.
watch(code, (value, before) => {
  stage.code(value);
  playCodeChange(cue, value, before);
  if (value.length === 6 || !value.length) {
    codeBad.value = false;
    codeError.value = "";
  }
});

// The stage keeps your ball and its name tag clear of the ticket: to its right on a wide
// window, below it when the ticket is centred on a narrow one.
const ticket = ref(null);
// The crowd leaves empty any seat the ticket or the step cards would cut.
const page = ref(null);
useStageCover(page);
const tellStageWhereTheTicketEnds = () => {
  const box = ticket.value?.parentElement?.getBoundingClientRect();
  const wide = window.innerWidth > 860;
  stage.clearX = box && wide ? box.right : 0;
  stage.clearY = box && !wide ? Math.max(0, box.bottom) : 0;
};

onMounted(() => {
  tellStageWhereTheTicketEnds();
  window.addEventListener("resize", tellStageWhereTheTicketEnds);
  window.addEventListener("scroll", tellStageWhereTheTicketEnds, {
    passive: true,
  });
  avatarName.value = getRandomAvatarName();
  showMe();
  stage.whenReady(() => {
    stage.joinReset();
    stage.code(code.value);
    stage.me(stage.meState);
  });
  if (carriedCode) {
    [...carriedCode].forEach((_, k) =>
      later(
        () => {
          code.value = carriedCode.slice(0, k + 1);
        },
        500 + k * 130
      )
    );
    later(() => nameInput.value?.focus(), 600 + carriedCode.length * 130);
  }
});

onBeforeUnmount(() => {
  timers.forEach(clearTimeout);
  window.removeEventListener("resize", tellStageWhereTheTicketEnds);
  window.removeEventListener("scroll", tellStageWhereTheTicketEnds);
  stage.clearX = 0;
  stage.clearY = 0;
  stage.onSeated = null;
  stage.code("");
  stage.joinReset();
});

// An incomplete code shakes the tiles instead of leaving the page.
const refuseCode = () => {
  const left = 6 - code.value.length;
  codeError.value = code.value.length
    ? `${left} more digit${left === 1 ? "" : "s"} to go.`
    : "Type the 6-digit code from the host's screen.";
  codeBad.value = true;
  codeShaking.value = true;
  cue("nope");
  codeInput.value?.focus();
};
// A name that will not do shakes its own row, with the same two knocks.
const refuseName = (message) => {
  nameError.value = message;
  nameShaking.value = true;
  cue("nope");
  nameInput.value?.focus();
};

// Joined: tear the stub, stamp the ticket, send the ball to its seat, then hand over.
const enterLobby = (path) => {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return router.push(path);
  }
  torn.value = true;
  stage.joinGo();
  // In step with the styles below: the stub rips as it starts to fall, the stamp lands at
  // the bottom of its swing. The stage plays the hops and the landing itself.
  cue("tear", { delay: 0.1 });
  cue("stamp", { delay: 0.9 });
  // Hand over a moment after the ball has landed. A slow phone draws the hops slowly, so the
  // stage says when; with no stage, or if it never does, the clock decides.
  let gone = false;
  const handOver = () => {
    if (gone) return;
    gone = true;
    router.push(path);
  };
  stage.onSeated = () => later(handOver, 1150);
  later(handOver, stage.on ? 7000 : 3300);
};

const join_quiz = async () => {
  playerName.value = playerName.value.trim();
  nameError.value = "";
  nameSuggestions.value = [];
  // Make sure the consent settings are loaded (cached after the first call).
  consentConfig.value = await loadConsentConfig();
  if (joinConsentMissing.value) {
    toast.error("Please tick the box to agree before joining.");
    return;
  }

  if (torn.value) return;

  if (!code.value || code.value.length !== 6) {
    refuseCode();
    return;
  }

  if (!playerName.value) {
    refuseName("Pick a quiz name to take your seat.");
    return;
  }

  if ([...playerName.value].length > 12) {
    refuseName("Quiz name must be a maximum of 12 characters long.");
    return;
  }

  requestQuizLocation(code.value);

  // create quick user
  if (!isUserLoggedIn.value) {
    quickUserPending.value = true;

    try {
      // When the consent flow is on, pressing Enter Lobby under the notice
      // is the guest's consent; the API saves it with the guest row.
      const consentParam = consentConfig.value.enabled ? "&consent=true" : "";
      await $fetch(
        `${apiUrl}/user/${encodeURIComponent(playerName.value)}?avatar_name=${encodeURIComponent(avatarName.value)}${consentParam}`,
        {
          method: "POST",
          credentials: "include",
          headers: {
            Accept: "application/json",
          },
          onResponse({ response }) {
            if (response.status == 200) {
              isUserLoggedIn.value = true;
              quickUserPending.value = false;
              firstname.value = response._data?.data?.first_name;
              username.value = response._data?.data?.username;
              setUserData({
                role: "guest-user",
                avatar: response._data?.data?.img_key,
              });
            }
          },
        }
      );
    } catch (error) {
      if (isConsentRequired(error)) {
        toast.error("Please accept the terms to join.");
      }
      userError.value = error.message;
      quickUserPending.value = false;
      return;
    }
  }

  try {
    quickUserPending.value = true;
    let target;
    try {
      target = await joinRoom();
    } catch (error) {
      // A returning guest who has not agreed to the current policy version:
      // pressing Enter Lobby under the notice records consent, then retry once.
      if (!isConsentRequired(error) || !consentConfig.value.enabled) {
        throw error;
      }
      if (isRegisteredUser.value) {
        quickUserPending.value = false;
        handleConsentRequired(true);
        return;
      }
      await giveConsent("gate");
      target = await joinRoom();
    }
    quickUserPending.value = false;
    // The ticket tears and the ball takes its seat before the page changes.
    return enterLobby(target);
  } catch (error) {
    userError.value = error.message;
    quickUserPending.value = false;
    if (isConsentRequired(error)) {
      toast.error("Please accept the terms to join.");
    } else if (error?.status === 409) {
      const conflict = error?.data?.data || {};
      nameError.value =
        conflict.message || "This name is taken. Please choose another name.";
      nameSuggestions.value = conflict.suggestions || [];
      nameShaking.value = true;
      cue("nope");
    } else {
      cue("nope");
      toast.error(
        error?.data?.data ||
          "Could not join the quiz. Please check your code and name."
      );
    }
    return;
  }
};

// joinRoom asks the API to add this user to the room for the code and
// returns the page to open next.
const joinRoom = async () => {
  const response = await $fetch(`${apiUrl}/rooms/join/${code.value}`, {
    method: "POST",
    credentials: "include",
    body: { player_name: playerName.value },
  });
  const { data: room } = await $fetch(
    `${apiUrl}/rooms/${response.data.room_id}`,
    { credentials: "include" }
  );
  if (!room.is_host && ["lobby", "playing"].includes(room.phase)) {
    return `/join/play/${code.value}`;
  }
  return `/room/${response.data.room_id}`;
};

// get user data — 401 is the expected guest case, so don't throw on it.
(async () => {
  try {
    const response = await $fetch.raw(apiUrl + "/user/who", {
      method: "GET",
      credentials: "include",
      headers: { Accept: "application/json" },
      ignoreResponseError: true,
    });
    if (response.status === 200) {
      isUserLoggedIn.value = true;
      isRegisteredUser.value = response._data?.data?.role === "admin-user";
      firstname.value = response._data?.data?.firstname || "";
      if (!playerNameEdited.value) {
        playerName.value = [...firstname.value].slice(0, 12).join("");
      }
      username.value = response._data?.data?.username || "";
    } else if (response.status === 401) {
      isUserLoggedIn.value = false;
    } else {
      userError.value =
        response._data?.message || `Unexpected status ${response.status}`;
    }
  } catch (error) {
    userError.value = error?.message || "Failed to load user";
  } finally {
    authChecking.value = false;
  }
})();
</script>

<style scoped>
.stage-ticket {
  filter: drop-shadow(5px 6px 0 var(--jv-ink));
}

/* The perforation between ticket and stub, with a punched notch at each end. */
.stage-perf {
  border-top: 2.5px dashed var(--jv-ink);
}

.stage-perf::before,
.stage-perf::after {
  content: "";
  position: absolute;
  top: -13px;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: var(--jv-canvas);
  border: 2.5px solid var(--jv-ink);
}

.stage-perf::before {
  left: -27px;
  clip-path: inset(0 0 0 50%);
}

.stage-perf::after {
  right: -27px;
  clip-path: inset(0 50% 0 0);
}

.stage-stamp {
  rotate: -11deg;
}

/* Numbered steps */
.stage-steps {
  counter-reset: step;
}

.stage-steps > div {
  counter-increment: step;
}

.stage-steps > div::before {
  content: counter(step);
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  font:
    800 1.2rem/1 "Unbounded",
    "Arial Black",
    sans-serif;
  background: var(--jv-yellow);
  border: 2px solid var(--jv-ink);
  border-radius: 10px;
  box-shadow: 2px 2px 0 0 var(--jv-ink);
}

.stage-shake {
  animation: stage-shake 0.4s;
}

/* Torn: the stub falls away, the perforation fades, the ticket closes and is stamped. */
.stage-torn .stage-stub {
  animation: stage-tear 1.25s cubic-bezier(0.4, 0, 0.6, 1) forwards;
}

.stage-torn .stage-perf {
  animation: stage-perf 0.5s 0.12s forwards;
}

.stage-torn .stage-ticket-main {
  border-bottom: 2.5px solid var(--jv-ink);
  border-radius: 16px;
  transition: border-radius 0.3s 0.3s;
}

.stage-torn .stage-stamp {
  animation: stage-stamp 0.42s 0.62s cubic-bezier(0.2, 1.6, 0.4, 1) forwards;
}

/* On a phone the ticket covers the stage, so once it is stamped it lifts away and the
   seat-taking plays full screen. */
@media (max-width: 860px) {
  .stage-ticket.stage-torn {
    animation: stage-ticket-away 0.55s 1.2s cubic-bezier(0.5, 0, 0.8, 0.4)
      forwards;
  }
}

@keyframes stage-shake {
  25% {
    translate: -6px 0;
  }
  50% {
    translate: 6px 0;
  }
  75% {
    translate: -3px 0;
  }
}

@keyframes stage-tear {
  0% {
    transform: none;
  }
  18% {
    transform: translateY(5px) rotate(1.2deg);
  }
  38% {
    transform: translate(8px, 16px) rotate(6deg);
    opacity: 1;
  }
  100% {
    transform: translate(260px, 150px) rotate(38deg) scale(0.5);
    opacity: 0;
  }
}

@keyframes stage-perf {
  to {
    opacity: 0;
  }
}

@keyframes stage-ticket-away {
  to {
    transform: translateY(-60px) rotate(-4deg) scale(0.86);
    opacity: 0;
  }
}

@keyframes stage-stamp {
  0% {
    opacity: 0;
    scale: 2.6;
  }
  70% {
    opacity: 1;
    scale: 0.92;
  }
  100% {
    opacity: 0.92;
    scale: 1;
  }
}
</style>
