<script setup>
// core dependencies
import { useNuxtApp } from "nuxt/app";
import { usePush } from "notivue";
import { useMusicStore } from "~~/store/music";
import {
  Check,
  Info,
  SkipForward,
  Trophy,
  Volume2,
  VolumeX,
} from "lucide-vue-next";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useKeyboardShortcuts } from "~~/composables/useKeyboardShortcuts";

const musicStore = useMusicStore();
const { getMusic, setMusic } = musicStore;

const music = computed(() => {
  return getMusic();
});
const toggleMusic = () => setMusic(!music.value);

// define nuxt configs
const app = useNuxtApp();
const toast = usePush();

// define props and emits
const props = defineProps({
  data: {
    default: () => {
      return {};
    },
    type: Object,
    required: true,
  },
  isAdmin: {
    default: false,
    type: Boolean,
    required: false,
  },
  hostParticipates: { type: Boolean, default: false },
  // A participating host's sent keys after a reload: an array, or one number.
  restoredAnswer: { type: [Number, Array], default: 0 },
  quizTitle: {
    default: "",
    type: String,
    required: false,
  },
});
const emits = defineEmits(["sendAnswer", "askSkip"]);

const answerable = computed(() => !props.isAdmin || props.hostParticipates);

const clockOffset = ref(0); // Calculated once, used for all timers
const isOffsetCalculated = ref(false);

// Calculate offset only ONCE when we first receive server_time
const calculateClockOffset = (serverTimeString) => {
  if (isOffsetCalculated.value || !serverTimeString) return;

  try {
    const clientReceiveTime = Date.now();
    const serverTime = new Date(serverTimeString).getTime();
    clockOffset.value = serverTime - clientReceiveTime;
    isOffsetCalculated.value = true;
  } catch (error) {
    console.error("Error calculating clock offset:", error);
  }
};

// Get current time corrected with offset
const getCorrectedNow = () => {
  return new Date(Date.now() + clockOffset.value);
};

// custom refs
const question = ref();
const selectedKey = ref(null);
const selectedKeys = ref([]); // multiple answer: toggled until Submit
const counter = ref(null);
const count = ref(0);
const liveAnnouncement = ref("");
const timer = ref(null);
const time = ref(0);
const questionStartTime = ref(null);
const questionDuration = ref(0);
const isSubmitted = ref(false);
const skipCooling = ref(false);
let skipCoolTimer = null;
const SKIP_COOLDOWN_MS = 2000;

const remainingSeconds = computed(() =>
  Math.max(0, (questionDuration.value || 0) - time.value)
);

const questionPoints = computed(() => {
  const points = Number(question.value?.points);
  return Number.isFinite(points) && points >= 0 ? points : null;
});

const pointsLabel = computed(() => {
  if (questionPoints.value === null) return null;
  if (questionPoints.value === 0) return "Speed bonus only";
  return `Worth ${questionPoints.value} ${
    questionPoints.value === 1 ? "pt" : "pts"
  }`;
});

// Determine if current question is the last one
const isLastQuestion = computed(() => {
  if (!question?.value) return false;
  return Number(question.value.no) === Number(question.value.totalQuestions);
});

const countdownDisplay = computed(() => {
  if (typeof count.value === "number" && count.value > 0)
    return String(count.value);
  if (typeof count.value === "string") return "Go!";
  return "Get Ready";
});

const MULTIPLE_ANSWER = 3;
const isMultiple = computed(
  () => Number(question.value?.question_type_id) === MULTIPLE_ANSWER
);
const isSelected = (key) =>
  isMultiple.value
    ? selectedKeys.value.includes(Number(key))
    : selectedKey.value === Number(key);
// Single answer shows the pick once sent; multiple answer shows ticks while choosing.
const showsSelected = (key) =>
  isSelected(key) && (isSubmitted.value || isMultiple.value);

const isCountdownNumber = computed(
  () => typeof count.value === "number" && count.value > 0
);

// Screen reader countdown announcements
watch(count, (newCount, oldCount) => {
  if (typeof newCount === "number" && newCount > 0) {
    const isInitialCountdown =
      oldCount === null || oldCount === 0 || typeof oldCount === "string";

    liveAnnouncement.value = isInitialCountdown
      ? `Get ready. ${newCount}`
      : String(newCount);
  } else if (typeof newCount === "string") {
    liveAnnouncement.value = "Go!";
  }
});

// watchers
watch(
  () => props.data,
  (message) => {
    if (message.status == app.$Fail) {
      toast.error(message.data);
      return;
    }
    handleEvent(message);
  },
  { deep: true, immediate: true }
);

// main function
function handleEvent(message) {
  let counterSound = null;
  // Calculate offset ONCE if server sends time
  if (message.data?.server_time) {
    calculateClockOffset(message.data.server_time);
  }

  if (music.value) {
    counterSound = new Audio("/music/clock.mp3");
  }

  if (message.event == app.$GetQuestion) {
    question.value = message.data;

    // Announce the new question to screen readers
    liveAnnouncement.value =
      `Question ${message.data.no} of ${message.data.totalQuestions}. ` +
      message.data.question;

    questionStartTime.value = new Date(message.data.start_time);
    questionDuration.value = Number(message.data.duration);

    time.value = 0;
    count.value = null;
    const restored = [].concat(props.restoredAnswer || []).map(Number);
    selectedKey.value = restored[0] || null;
    selectedKeys.value = restored;
    isSubmitted.value = restored.length > 0;
    clearTimeout(skipCoolTimer);
    skipCooling.value = false;

    handleTimer();
  } else if (message.event == app.$Counter) {
    question.value = null;
    count.value = parseInt(props.data.data.count);
    time.value = 0;
    clearTimeout(skipCoolTimer);
    skipCooling.value = false;
    handleCounter(counterSound);
    if (music.value && counterSound) {
      counterSound.play();
    }
  }
}

function handleTimer() {
  clearInterval(timer.value);

  if (!questionStartTime.value || !questionDuration.value) {
    console.error("Missing question start time or duration");
    return;
  }

  const duration = questionDuration.value;

  timer.value = setInterval(() => {
    const correctedNow = getCorrectedNow();
    const elapsedSeconds = Math.floor(
      (correctedNow.getTime() - questionStartTime.value.getTime()) / 1000
    );

    time.value = Math.min(Math.max(elapsedSeconds, 0), duration);

    if (elapsedSeconds >= duration) {
      clearInterval(timer.value);
      timer.value = null;
      time.value = duration;
    }
  }, 100);
}

function handleCounter(counterSound) {
  clearInterval(counter.value);
  counter.value = setInterval(() => {
    count.value -= 1;
    if (count.value <= 0) {
      clearInterval(counter.value);
      count.value = app.$ReadyMessage;
      counter.value = null;
      if (counterSound) {
        counterSound.pause();
      }
    }
  }, 1000);
}

function handleOptionClick(key) {
  if (!answerable.value || isSubmitted.value) return;
  if (props.data?.data?.options === undefined) {
    toast.warning(app.$NoAnswerFound);
    return;
  }
  if (isMultiple.value) {
    const k = Number(key);
    selectedKeys.value = selectedKeys.value.includes(k)
      ? selectedKeys.value.filter((s) => s !== k)
      : [...selectedKeys.value, k];
    return;
  }
  selectedKey.value = Number(key);
  emits("sendAnswer", [Number(key)]);
  isSubmitted.value = true;
}

function submitSelection() {
  if (!answerable.value || isSubmitted.value || !isMultiple.value) return;
  if (selectedKeys.value.length === 0) return;
  emits(
    "sendAnswer",
    [...selectedKeys.value].sort((a, b) => a - b)
  );
  isSubmitted.value = true;
}

function handleSkip(e) {
  e?.preventDefault();
  if (skipCooling.value) return;
  skipCooling.value = true;
  clearTimeout(skipCoolTimer);
  skipCoolTimer = setTimeout(() => {
    skipCooling.value = false;
  }, SKIP_COOLDOWN_MS);
  emits("askSkip");
}

useKeyboardShortcuts({
  // Options are keyed "1".."N" — a survey question can have more than four.
  onDigit: (key) => {
    if (question.value?.options?.[key] === undefined) return;
    handleOptionClick(key);
  },
  onEnter: () => {
    if (props.isAdmin) handleSkip();
    else if (isMultiple.value) submitSelection();
  },
});

// Cleanup on unmount
onUnmounted(() => {
  if (timer.value) {
    clearInterval(timer.value);
  }
  if (counter.value) {
    clearInterval(counter.value);
  }
  clearTimeout(skipCoolTimer);
});
</script>

<template>
  <!-- Screen reader announcements -->
  <div class="sr-only" role="status" aria-live="polite" aria-atomic="true">
    {{ liveAnnouncement }}
  </div>

  <!-- Countdown view -->
  <main
    v-if="question == null"
    class="flex min-h-[75vh] flex-col items-center justify-center bg-jv-canvas px-4 py-10 text-jv-ink sm:py-14"
  >
    <article
      class="relative w-full max-w-[460px] -rotate-[0.4deg] jv-border-rough bg-jv-white px-6 py-9 shadow-brutal sm:px-10 sm:py-12"
    >
      <span
        class="absolute left-1/2 top-[-12px] h-4 w-16 -translate-x-1/2 rotate-[1deg] bg-jv-coral"
        aria-hidden="true"
      ></span>

      <p
        class="text-center font-body text-[12px] font-black uppercase tracking-[0.22em] text-jv-muted sm:text-[13px]"
      >
        Get Ready
      </p>

      <transition name="pop" mode="out-in">
        <div
          v-if="isCountdownNumber"
          :key="String(count)"
          class="mx-auto mt-5 grid size-[180px] place-items-center rounded-full border-[3px] border-dashed border-jv-ink bg-jv-yellow font-headings text-[110px] leading-none text-jv-ink sm:size-[220px] sm:text-[140px]"
        >
          {{ countdownDisplay }}
        </div>
        <h1
          v-else
          :key="'msg'"
          class="mt-6 text-center font-headings text-[48px] leading-none text-jv-ink sm:text-[64px]"
        >
          {{ countdownDisplay }}
        </h1>
      </transition>

      <div class="mt-6 flex justify-center gap-2">
        <span class="size-2 rounded-full bg-jv-coral"></span>
        <span class="size-2 rounded-full bg-jv-yellow"></span>
        <span class="size-2 rounded-full bg-jv-mint"></span>
      </div>
    </article>
  </main>

  <!-- Question view -->
  <main
    v-else
    :class="[
      'flex flex-col bg-jv-canvas px-3 py-4 text-jv-ink sm:px-6 sm:py-6 md:px-10 md:py-8',
      isAdmin ? '' : 'min-h-screen',
    ]"
  >
    <section class="mx-auto w-full max-w-[1180px]">
      <article
        class="relative -rotate-[0.4deg] jv-border-rough bg-jv-white p-5 shadow-brutal sm:p-7 md:p-9"
      >
        <span
          class="absolute left-1/2 top-[-12px] z-10 h-4 w-16 -translate-x-1/2 rotate-[1deg] bg-jv-coral"
          aria-hidden="true"
        ></span>

        <!-- Header: question count + timer -->
        <header class="flex items-start justify-between gap-4">
          <div class="min-w-0 flex-1">
            <p
              v-if="quizTitle"
              class="mb-2 inline-flex max-w-full items-center gap-2 rotate-[-0.6deg] rounded-full border-[2px] border-jv-ink bg-jv-yellow px-3 py-1 font-body text-[11px] font-black uppercase tracking-[0.12em] text-jv-ink shadow-brutal-sm sm:text-[12px]"
              :title="quizTitle"
            >
              <span
                class="size-1.5 rounded-full bg-jv-coral"
                aria-hidden="true"
              ></span>
              <span class="truncate">{{ quizTitle }}</span>
            </p>
            <h2
              class="font-headings text-[24px] leading-none text-jv-ink min-[420px]:text-[30px] sm:text-[36px] md:text-[40px]"
            >
              Question {{ question.no }}
              <span class="text-jv-muted">/ {{ question.totalQuestions }}</span>
            </h2>
            <p
              v-if="!pointsLabel"
              class="mt-2 font-body text-[12px] font-bold text-jv-muted sm:text-[14px]"
            >
              Let's Play
            </p>
            <Popover v-else>
              <PopoverTrigger as-child>
                <button
                  type="button"
                  class="mt-2 inline-flex max-w-full items-center gap-1.5 rotate-[0.5deg] rounded-full border-[2px] border-jv-ink bg-jv-mint px-3 py-1 font-body text-[11px] font-black uppercase tracking-[0.12em] text-jv-ink shadow-brutal-sm transition-transform hover:-rotate-[1deg] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none sm:text-[12px]"
                  aria-label="How scoring works"
                >
                  <span class="truncate">{{ pointsLabel }}</span>
                  <Info class="size-3 shrink-0" :stroke-width="2.6" />
                </button>
              </PopoverTrigger>
              <PopoverContent
                side="bottom"
                align="start"
                :side-offset="8"
                class="w-72 jv-border-rough bg-jv-white p-4 font-body text-[13px] text-jv-ink shadow-brutal"
              >
                <p
                  class="font-headings text-[15px] uppercase tracking-[0.06em]"
                >
                  How your score works
                </p>
                <ul class="mt-3 space-y-1.5">
                  <li>Correct answer: <b>500</b> base points</li>
                  <li>
                    Speed bonus: up to <b>400</b>, scaled by how much time is
                    left
                  </li>
                  <li>
                    Question points: <b>{{ questionPoints }} &times; 100</b>
                  </li>
                  <li>
                    Streak bonus: from your 2nd correct answer in a row,
                    <b>+100</b> and growing
                  </li>
                </ul>
                <p class="mt-3 text-[12px] font-bold text-jv-muted">
                  Wrong or unanswered questions score 0 and reset your streak.
                </p>
              </PopoverContent>
            </Popover>
          </div>

          <div class="flex shrink-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              class="grid size-10 place-items-center rounded-[8px] border-[2px] border-jv-ink bg-jv-white text-jv-ink shadow-brutal-sm transition-transform hover:rotate-[2deg] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none sm:size-11"
              :aria-label="music ? 'Mute music' : 'Unmute music'"
              @click="toggleMusic"
            >
              <Volume2 v-if="music" class="size-4" :stroke-width="2.4" />
              <VolumeX v-else class="size-4" :stroke-width="2.4" />
            </button>

            <div
              class="grid size-12 place-items-center rounded-full border-[3px] border-dashed border-jv-ink bg-jv-yellow font-feature text-[20px] font-black text-jv-ink sm:size-[60px] sm:text-[24px]"
              :aria-label="`${remainingSeconds} seconds remaining`"
            >
              {{ remainingSeconds }}
            </div>
          </div>
        </header>

        <div
          class="my-5 border-t-[2px] border-dashed border-jv-ink/30 sm:my-6"
        ></div>

        <!-- Question text -->
        <h3
          class="font-headings text-[20px] leading-snug text-jv-ink min-[420px]:text-[24px] sm:text-[30px] md:text-[36px]"
        >
          {{ question.question }}
        </h3>

        <div
          v-if="question.question_media === 'image'"
          class="mt-5 flex justify-center"
        >
          <NuxtImg
            :src="question.resource"
            :alt="question.question"
            class="max-h-[260px] w-auto border-[3px] border-jv-ink bg-jv-white object-contain shadow-brutal-sm"
          />
        </div>
        <div v-else-if="question.question_media === 'code'" class="mt-5">
          <CodeBlockComponent :code="question.resource" />
        </div>

        <p
          v-if="isMultiple"
          class="mt-5 inline-flex items-center gap-2 rounded-full border-[2px] border-jv-ink bg-jv-mint px-4 py-1.5 font-body text-[14px] font-black text-jv-ink sm:text-[15px]"
        >
          <Info
            class="size-4 shrink-0"
            :stroke-width="2.6"
            aria-hidden="true"
          />
          More than one answer is correct. Select all that apply.
        </p>

        <!-- Options grid -->
        <div class="mt-6 grid gap-3 sm:mt-7 sm:gap-4 md:grid-cols-2 md:gap-5">
          <button
            v-for="(value, key) in question.options"
            :key="key"
            type="button"
            :disabled="!answerable || isSubmitted"
            :aria-pressed="isMultiple ? String(isSelected(key)) : undefined"
            :class="[
              'group flex w-full items-center gap-3 border-[2px] border-jv-ink bg-jv-white px-3 py-3 text-left transition-all sm:gap-4 sm:px-4 sm:py-4',
              answerable && !isSubmitted
                ? 'cursor-pointer shadow-brutal-sm hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-none'
                : 'shadow-brutal-sm',
              showsSelected(key)
                ? 'bg-jv-yellow outline-[3px] outline-offset-[2px] outline-jv-ink'
                : '',
              isSubmitted && !isSelected(key) ? 'opacity-50' : '',
              !answerable ? 'cursor-default' : '',
            ]"
            @click="handleOptionClick(key)"
          >
            <span
              class="grid size-9 shrink-0 place-items-center rounded-[6px] border-[2px] border-jv-ink bg-jv-white font-feature text-[14px] font-black text-jv-ink sm:size-11 sm:text-[16px]"
            >
              {{ String.fromCharCode(64 + Number(key)) }}
            </span>
            <div class="min-w-0 flex-1">
              <div
                v-if="question.options_media === 'image'"
                class="flex items-center justify-center"
              >
                <NuxtImg
                  :src="value"
                  :alt="`Option ${key}`"
                  class="max-h-[120px] w-auto object-contain"
                />
              </div>
              <CodeBlockComponent
                v-else-if="question.options_media === 'code'"
                :code="value"
              />
              <span
                v-else
                class="block break-words font-body text-[15px] font-black leading-snug text-jv-ink sm:text-[18px] md:text-[20px]"
              >
                {{ value }}
              </span>
            </div>
            <Check
              v-if="showsSelected(key)"
              class="size-5 shrink-0 text-jv-ink"
              :stroke-width="3"
            />
          </button>
        </div>

        <div
          v-if="isMultiple && answerable && !isSubmitted"
          class="mt-5 flex justify-center"
        >
          <button
            type="button"
            class="inline-flex h-11 items-center justify-center gap-2 rounded-full border-[2px] border-jv-ink bg-jv-coral px-8 font-body text-[15px] font-black text-white shadow-brutal-sm transition-transform active:translate-x-[2px] active:translate-y-[2px] active:shadow-none disabled:cursor-not-allowed disabled:opacity-50"
            :disabled="selectedKeys.length === 0"
            @click="submitSelection"
          >
            Submit
          </button>
        </div>

        <p
          v-if="answerable && !isSubmitted"
          class="mt-4 hidden text-center font-body text-[12px] font-bold text-jv-muted md:block"
        >
          Tip: press 1–{{ Math.min(9, Object.keys(question.options).length) }}
          <template v-if="isMultiple">
            to select{{ isAdmin ? "" : ", Enter to submit" }}
          </template>
          <template v-else>to answer (1 = A, 2 = B…)</template>
        </p>

        <!-- Admin footer: waiting status + skip -->
        <template v-if="isAdmin">
          <div
            class="mt-6 border-t-[2px] border-dashed border-jv-ink/30 sm:mt-7"
          ></div>
          <footer
            class="mt-4 flex flex-col items-stretch justify-between gap-3 sm:flex-row sm:items-center sm:gap-4"
          >
            <div class="flex items-center gap-3">
              <div class="flex gap-1">
                <span
                  class="size-2 rounded-full bg-jv-coral sm:size-2.5"
                ></span>
                <span
                  class="size-2 rounded-full bg-jv-yellow sm:size-2.5"
                ></span>
                <span class="size-2 rounded-full bg-jv-mint sm:size-2.5"></span>
              </div>
              <p
                class="font-body text-[13px] font-bold text-jv-muted sm:text-[14px]"
              >
                Waiting for participants to answer
                <span class="hidden md:inline">
                  · press Enter to {{ isLastQuestion ? "finish" : "skip" }}
                </span>
              </p>
            </div>
            <button
              type="button"
              class="inline-flex h-10 items-center justify-center gap-2 self-end rounded-full border-[2px] border-jv-ink bg-jv-white px-5 font-body text-[14px] font-black text-jv-ink shadow-brutal-sm transition-transform hover:-rotate-[1deg] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none disabled:cursor-not-allowed disabled:opacity-50 sm:h-11 sm:self-auto sm:px-6 sm:text-[15px]"
              :disabled="skipCooling"
              @click="handleSkip"
            >
              <Trophy
                v-if="isLastQuestion"
                class="size-4"
                :stroke-width="2.4"
              />
              <SkipForward v-else class="size-4" :stroke-width="2.4" />
              <span>{{ isLastQuestion ? "Finish Quiz" : "Skip" }}</span>
            </button>
          </footer>
        </template>

        <!-- User submission acknowledgement -->
        <div
          v-if="answerable && isSubmitted"
          class="mt-6 flex items-center justify-center gap-2 rounded-full border-[2px] border-dashed border-jv-ink/40 px-4 py-2 font-body text-[13px] font-bold text-jv-muted sm:text-[14px]"
        >
          <Check class="size-4" :stroke-width="2.6" />
          Answer locked — waiting for the next question
        </div>
      </article>
    </section>
  </main>
</template>

<style scoped>
.pop-enter-from {
  opacity: 0;
  transform: scale(0.4) rotate(-12deg);
}
.pop-leave-to {
  opacity: 0;
  transform: scale(1.3) rotate(8deg);
}
.pop-enter-active,
.pop-leave-active {
  transition: all 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
}
</style>
