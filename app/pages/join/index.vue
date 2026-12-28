<template>
  <main
    id="main-content"
    class="min-h-screen bg-jv-canvas relative flex items-center justify-center px-4 sm:px-6 py-6 sm:py-8 overflow-hidden"
    tabindex="-1"
  >
    <!-- Decorative background grid -->
    <div
      class="absolute inset-0 jv-grid pointer-events-none"
      aria-hidden="true"
    ></div>

    <!-- Decorative sparkles & squiggle -->
    <div
      class="absolute hidden sm:block left-[10%] top-[18%] rotate-12 text-jv-coral pointer-events-none"
      aria-hidden="true"
    >
      <Sparkle class="size-7 md:size-9 fill-current" :stroke-width="2" />
    </div>
    <div
      class="absolute hidden md:block right-[10%] top-[14%] -rotate-12 text-jv-yellow pointer-events-none"
      aria-hidden="true"
    >
      <svg
        width="120"
        height="48"
        viewBox="0 0 120 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M2 28 Q 22 4, 42 22 T 82 26 T 118 14"
          stroke="currentColor"
          stroke-width="3.5"
          stroke-linecap="round"
          fill="none"
        />
      </svg>
    </div>
    <div
      class="absolute hidden md:block right-[14%] bottom-[18%] -rotate-12 text-jv-mint pointer-events-none"
      aria-hidden="true"
    >
      <Sparkle class="size-6 fill-current" :stroke-width="2" />
    </div>

    <div
      class="relative w-full max-w-[440px] mx-auto z-10 flex flex-col items-center"
    >
      <!-- Session-ended notice (shown when redirected here from /join/play with an error) -->
      <div
        v-if="sessionNotice"
        class="mb-5 w-full -rotate-[0.6deg]"
        role="alert"
        aria-live="polite"
      >
        <div
          class="relative jv-border-rough bg-jv-white p-4 shadow-brutal-sm sm:p-5"
        >
          <span
            class="absolute -top-[10px] left-6 z-10 h-3 w-10 rotate-[2deg] bg-jv-coral"
            aria-hidden="true"
          ></span>
          <button
            type="button"
            class="absolute right-2 top-2 grid size-7 place-items-center rounded-full text-jv-ink/60 transition-colors hover:bg-jv-canvas hover:text-jv-ink"
            aria-label="Dismiss notice"
            @click="dismissNotice"
          >
            <X class="size-4" :stroke-width="2.4" />
          </button>
          <div class="flex items-start gap-3 pr-6">
            <span
              class="grid size-9 shrink-0 rotate-[-3deg] place-items-center rounded-[8px] border-[2px] border-jv-ink bg-jv-yellow text-jv-ink shadow-brutal-sm"
              aria-hidden="true"
            >
              <AlertCircle class="size-4" :stroke-width="2.4" />
            </span>
            <div class="min-w-0">
              <p
                class="font-headings text-[16px] leading-tight text-jv-ink sm:text-[18px]"
              >
                {{ sessionNotice.title }}
              </p>
              <p
                class="mt-1 font-body text-[13px] font-bold leading-snug text-jv-muted sm:text-[14px]"
              >
                {{ sessionNotice.message }}
              </p>
              <NuxtLink
                v-if="sessionNotice.showHome !== false"
                to="/"
                class="mt-3 inline-flex h-9 items-center justify-center gap-1.5 rounded-full border-[2px] border-jv-ink bg-jv-coral px-4 font-body text-[12px] font-black text-white shadow-brutal-sm transition-transform hover:-rotate-[1deg] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none sm:text-[13px]"
                aria-label="Return to home"
              >
                <Home class="size-3.5" :stroke-width="2.4" />
                Back to Home
              </NuxtLink>
            </div>
          </div>
        </div>
      </div>

      <!-- Card -->
      <div class="relative rotate-1 w-full">
        <!-- "clip" tab -->
        <span
          class="absolute left-1/2 -top-[8px] z-20 h-3 w-12 -translate-x-1/2 jv-card border-2 border-jv-ink bg-jv-slate shadow-brutal-sm"
          aria-hidden="true"
        ></span>

        <div
          class="bg-jv-white border-2 border-jv-ink shadow-brutal-lg jv-card px-6 sm:px-8 py-7 sm:py-9"
        >
          <!-- Heading -->
          <header class="flex flex-col items-center gap-1.5 mb-6">
            <div class="relative inline-block">
              <h1
                class="font-headings text-jv-ink text-[32px] sm:text-[38px] leading-none m-0"
              >
                Join Quiz
              </h1>
              <svg
                class="absolute -bottom-2 left-1/2 -translate-x-1/2 text-jv-yellow"
                width="120"
                height="14"
                viewBox="0 0 120 14"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden="true"
              >
                <path
                  d="M3 9 Q 20 1, 40 7 T 78 6 T 117 4"
                  stroke="currentColor"
                  stroke-width="2.5"
                  stroke-linecap="round"
                  fill="none"
                />
              </svg>
            </div>
            <p class="font-body text-jv-ink/70 text-sm sm:text-base m-0 mt-1">
              Enter the code to join
            </p>
          </header>

          <!-- Form -->
          <form
            method="POST"
            class="flex flex-col gap-4"
            @submit.prevent="join_quiz"
          >
            <!-- Invitation code -->
            <div class="flex flex-col gap-1.5">
              <label
                for="code"
                class="font-body text-jv-ink text-xs sm:text-[13px] font-bold tracking-wide uppercase px-0.5"
              >
                Invitation Code
              </label>
              <div
                class="jv-focus-within flex items-center gap-2.5 bg-jv-white border-2 border-jv-ink jv-card shadow-brutal-sm focus-within:translate-x-[1px] focus-within:translate-y-[1px] focus-within:shadow-none transition-all min-h-[52px] px-3 py-2.5"
              >
                <Hash
                  class="size-[18px] text-jv-ink/70 shrink-0"
                  :stroke-width="2.2"
                />
                <input
                  id="code"
                  v-model="codeDisplay"
                  type="text"
                  inputmode="numeric"
                  autocomplete="off"
                  maxlength="7"
                  placeholder="000 000"
                  class="flex-1 min-w-0 bg-transparent border-0 outline-none font-body font-bold text-jv-ink placeholder:text-jv-ink/30 text-base sm:text-lg tracking-[0.15em]"
                />
                <span
                  v-if="isCodeValid"
                  class="grid place-items-center size-7 rounded-full bg-jv-mint text-jv-accent-green border-2 border-jv-ink/15 shrink-0"
                  aria-label="Valid code"
                >
                  <Check class="size-4" :stroke-width="3" />
                </span>
              </div>
            </div>

            <!-- Player profile (guest) -->
            <div class="flex flex-col gap-1.5">
              <label
                for="username"
                class="font-body text-jv-ink text-xs sm:text-[13px] font-bold tracking-wide uppercase px-0.5"
              >
                Your quiz name
              </label>
              <div class="flex items-stretch gap-2.5">
                <!-- Avatar with reroll -->
                <NavigationLink
                  v-if="!isUserLoggedIn"
                  type="button"
                  class="relative size-[52px] shrink-0 !p-0 bg-jv-mint !rounded-none !jv-card overflow-hidden shadow-none hover:rotate-0 hover:scale-110"
                  :aria-label="`Generate new avatar (current: ${avatarName})`"
                  @click="rerollAvatar"
                >
                  <NuxtImg
                    :src="avatarUrl"
                    :alt="avatarName"
                    width="96"
                    height="96"
                    class="absolute inset-0 size-full object-cover"
                  />
                  <span
                    class="absolute -bottom-1 -right-1 grid place-items-center size-5 rounded-full bg-jv-ink text-white border-2 border-jv-canvas"
                    aria-hidden="true"
                  >
                    <RefreshCw class="size-2.5" :stroke-width="2.5" />
                  </span>
                </NavigationLink>

                <!-- Username -->
                <div
                  class="jv-focus-within flex-1 flex items-center gap-2.5 bg-jv-white border-2 border-jv-ink jv-card shadow-brutal-sm focus-within:translate-x-[1px] focus-within:translate-y-[1px] focus-within:shadow-none transition-all min-h-[52px] px-3 py-2.5"
                >
                  <User
                    class="size-[18px] text-jv-ink/70 shrink-0"
                    :stroke-width="2.2"
                  />
                  <input
                    id="username"
                    v-model="playerName"
                    type="text"
                    name="username"
                    maxlength="12"
                    placeholder="Pick a name"
                    class="flex-1 min-w-0 bg-transparent border-0 outline-none font-body font-bold text-jv-ink placeholder:font-normal placeholder:text-jv-ink/40 text-base sm:text-lg"
                    @input="
                      nameError = '';
                      nameSuggestions = [];
                      playerNameEdited = true;
                    "
                  />
                </div>
              </div>
            </div>

            <div
              v-if="nameError"
              role="alert"
              class="font-body text-sm sm:text-base"
            >
              <p class="m-0 font-semibold text-jv-coral">{{ nameError }}</p>
              <div
                v-if="nameSuggestions.length"
                class="mt-2.5 flex flex-wrap items-center gap-2 text-jv-ink"
              >
                <span class="font-bold">Try:</span>
                <button
                  v-for="suggestion in nameSuggestions"
                  :key="suggestion"
                  type="button"
                  class="rounded border-2 border-jv-ink bg-jv-white px-2.5 py-1 font-semibold text-jv-ink transition-colors hover:bg-jv-yellow-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jv-ink"
                  @click="
                    playerName = suggestion;
                    nameError = '';
                    nameSuggestions = [];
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

            <p class="text-sm text-jv-ink/70">
              Your browser may ask for your location. If you allow it, we save
              only your approximate location and city, to see where jovVix is
              used. You can say no and still play.
            </p>

            <!-- Submit -->
            <NavigationLink
              type="submit"
              class="mt-1 w-full bg-jv-coral text-white py-2.5 sm:py-3 text-sm sm:text-base"
              :disabled="authChecking || quickUserPending || joinConsentMissing"
            >
              <template v-if="authChecking">
                <Loader2 class="size-[18px] animate-spin" :stroke-width="2.4" />
                <span>Loading…</span>
              </template>
              <template v-else-if="quickUserPending">
                <Loader2 class="size-[18px] animate-spin" :stroke-width="2.4" />
                <span>Joining…</span>
              </template>
              <template v-else>
                <span>Enter Lobby</span>
                <ArrowRight class="size-[18px]" :stroke-width="2.4" />
              </template>
            </NavigationLink>
          </form>
        </div>
      </div>

      <!-- Below-card links -->
      <div
        class="mt-6 flex flex-col gap-1.5 text-center font-body text-sm text-jv-ink/70"
      >
        <p class="m-0">
          Don't have a code?
          <NuxtLink
            to="/quizzes"
            class="text-jv-coral underline underline-offset-4 decoration-2 font-semibold ml-1"
          >
            Browse Public Games
          </NuxtLink>
        </p>
        <p v-if="!isUserLoggedIn" class="m-0">
          Want to save your progress?
          <NuxtLink
            to="/account/login"
            class="text-jv-coral underline underline-offset-4 decoration-2 font-semibold ml-1"
          >
            Login Now
          </NuxtLink>
        </p>
      </div>

      <!-- Terms and Privacy links (only when the consent flow is enabled) -->
      <AppFooter class="mt-4" />
    </div>
  </main>
</template>

<script setup>
import { ref, computed, onMounted } from "vue";
import { useRouter } from "vue-router";
import { usePush } from "notivue";
import { useUsersStore } from "~~/store/users";
import { useSessionStore } from "~~/store/session";
import { getRandomAvatarName, getAvatarUrlByName } from "~~/composables/avatar";
import {
  Hash,
  User,
  Check,
  RefreshCw,
  ArrowRight,
  Loader2,
  Sparkle,
  AlertCircle,
  Home,
  X,
} from "lucide-vue-next";
import NavigationLink from "@/components/common/NavigationLink.vue";
import AppFooter from "@/components/common/AppFooter.vue";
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

definePageMeta({
  layout: false,
});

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
const code = ref(
  String(codeparam.value).replace(/\s+/g, "").replace(/\D/g, "").slice(0, 6)
);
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
const avatarUrl = computed(() => getAvatarUrlByName(avatarName.value));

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
  avatarName.value = getRandomAvatarName();
  consentConfig.value = await loadConsentConfig();
});

const codeDisplay = computed({
  get() {
    const c = code.value || "";
    return c.length > 3 ? c.slice(0, 3) + " " + c.slice(3) : c;
  },
  set(val) {
    code.value = (val || "").replace(/\s+/g, "").replace(/\D/g, "").slice(0, 6);
  },
});

const isCodeValid = computed(() => code.value.length === 6);

function rerollAvatar() {
  avatarName.value = getRandomAvatarName();
}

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

  if (!code.value || code.value.length !== 6) {
    toast.error("Please enter a valid quiz code (6 characters)");
    return;
  }

  if (!playerName.value) {
    toast.error("Please enter your quiz name");
    return;
  }

  if ([...playerName.value].length > 12) {
    toast.error("Quiz name must be a maximum of 12 characters long");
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
    return router.push(target);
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
    } else {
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
