<template>
  <!-- The only switch that floats over the show: the sound. -->
  <StageButton
    variant="ghost"
    size="sm"
    class="fixed right-3.5 top-3.5 z-30 max-[899px]:right-2.5 max-[899px]:top-2.5"
    :aria-label="music ? 'Mute music' : 'Unmute music'"
    :aria-pressed="music"
    @click="toggleMusic"
  >
    <Volume2 v-if="music" class="size-[1.15em]" :stroke-width="2" />
    <VolumeX v-else class="size-[1.15em]" :stroke-width="2" />
    <span class="max-[899px]:hidden">{{
      music ? "Sound on" : "Sound off"
    }}</span>
  </StageButton>

  <!-- Before every question: the room gets ready together. -->
  <main v-if="phase === 'count'" class="pq-ready" data-game="countdown">
    <StageEyebrow class="!self-center">Get ready</StageEyebrow>
    <div
      v-if="typeof count === 'number' && count > 0"
      :key="count"
      class="pq-ready-n"
      aria-live="assertive"
    >
      {{ count }}
    </div>
    <div v-else key="go" class="pq-ready-n is-word">Go!</div>
    <p v-if="quizTitle" class="pq-ready-t">{{ quizTitle }}</p>
  </main>

  <QuizPlayHud
    v-else-if="view"
    :host="hostView"
    :board="phase === 'board'"
    :flat="!on3d"
    :phase="phase"
    :data-game="phase === 'reveal' || phase === 'board' ? 'score' : 'question'"
  >
    <template #top>
      <template v-if="phase === 'board'">
        <span class="pq-count pq-num">Rank board</span>
        <span class="pq-note">
          After question {{ view.no }} of {{ view.total }}
        </span>
      </template>
      <template v-else>
        <span class="pq-count pq-num">
          Question {{ view.no }}<small> / {{ view.total }}</small>
        </span>
        <span
          v-if="view.total <= 24"
          class="pq-prog"
          :class="{ many: view.total > 12 }"
          aria-hidden="true"
        >
          <i v-for="n in view.total" :key="n" :class="dotClass(n)"></i>
        </span>
        <span class="pq-meta">
          <span class="pq-chip sun">{{ view.typeLabel }}</span>
          <span v-if="quizTitle" class="pq-chip">{{ quizTitle }}</span>
          <span v-if="view.pointsLabel" class="pq-chip mint">
            {{ view.pointsLabel }}
          </span>
        </span>
      </template>
    </template>

    <!-- On the stage the question and its answers are the 3D blocks. They are repeated here
         for screen readers and the keyboard. -->
    <div v-if="on3d" class="sr-only">
      <template v-if="phase !== 'board'">
        <h2>{{ view.text }}</h2>
        <pre v-if="view.media === 'code'">{{ view.resource }}</pre>
        <template v-for="(option, index) in view.options" :key="option.key">
          <button
            v-if="canAnswer"
            type="button"
            :data-answer="option.key"
            :aria-pressed="isPicked(option.key)"
            @click="choose(option.key)"
          >
            {{ LETTERS[index] }}. {{ option.text }}
          </button>
          <p v-else>
            {{ LETTERS[index] }}. {{ option.text }}
            <template v-if="phase === 'reveal' && option.right">
              (correct)
            </template>
          </p>
        </template>
      </template>
      <ol v-else>
        <li v-for="row in rows" :key="row.key">
          {{ row.rank }}. {{ row.name }}: {{ row.score }} points<template
            v-if="row.gain > 0"
            >, plus {{ row.gain }}</template
          >
        </li>
      </ol>
    </div>

    <!-- Without the stage (no WebGL, or answers that are pictures or code) the page shows the
         question itself, between the same bars. -->
    <QuizPlayCard
      v-else
      :phase="phase"
      :view="view"
      :time-left="timeLeft"
      :seconds="seconds"
      :hot="hot"
      :can-answer="canAnswer"
      :picked="picked"
      :locked="submitted"
      :multiple="view.multiple"
      :survey="view.survey"
      :percents="hostView ? percents : null"
      :counts="hostView ? counts : null"
      :rows="rows"
      :total-ranked="run.total"
      :solo="solo"
      @choose="choose"
    />

    <!-- The host's panel stands beside a question. On the rank board it steps aside, so the
         board has the whole room, and its controls move to the bottom bar. -->
    <template v-if="hostView && phase !== 'board'" #rail>
      <QuizPlayHostRail
        :code="code"
        :phase="phase"
        :answered="phase === 'reveal' ? votes : answeredCount"
        :total="roomTotal"
        :leaders="leaders"
        :last="isLast"
        :paused="paused"
        :busy="moving"
        :terminating="terminating"
        @reveal="skip"
        @next="next"
        @pause="$emit('togglePause')"
        @end="$emit('endQuiz')"
      />
    </template>

    <template #id>
      <template v-if="hostView">
        <span class="pq-chip sun">Host</span>
        <span class="pq-who">
          <b>{{ quizTitle || "Live quiz" }}</b>
          <span class="pq-note">
            Room {{ spacedCode }} · {{ roomTotal }}
            {{ roomTotal === 1 ? "player" : "players" }}
          </span>
        </span>
      </template>
      <template v-else>
        <StageAvatar :color="myColor" />
        <span class="pq-who">
          <b>{{ displayName || "You" }}</b>
          <span class="pq-note">
            {{ solo ? "Solo run" : code ? `Room ${spacedCode}` : "Live quiz"
            }}<template v-if="quizTitle"> · {{ quizTitle }}</template>
          </span>
        </span>
      </template>
    </template>

    <template #status>
      <!-- the rank board -->
      <template v-if="phase === 'board'">
        <template v-if="myRow && !hostView">
          <span v-if="myRow.rank === 1" class="pq-verdict ok">
            <Trophy :stroke-width="2.6" />
            <span>
              You lead<template v-if="runnerUp">
                by {{ (myRow.score - runnerUp.score).toLocaleString() }}
              </template>
            </span>
          </span>
          <template v-else>
            <span class="pq-verdict neutral">
              <span>You are #{{ myRow.rank }} of {{ run.total }}</span>
            </span>
            <span v-if="ahead" class="pq-note">
              {{ (ahead.score - myRow.score).toLocaleString() }} behind
              {{ ahead.name }}
            </span>
          </template>
          <span v-if="myRow.prevRank - myRow.rank > 0" class="pq-chip mint">
            <ArrowUp :stroke-width="2.6" />Up {{ myRow.prevRank - myRow.rank }}
          </span>
        </template>
        <template v-else-if="rows[0]">
          <span class="pq-verdict ok">
            <Trophy :stroke-width="2.6" />
            <span>
              {{ rows[0].you ? "You lead" : rows[0].name + " leads" }} with
              {{ rows[0].score.toLocaleString() }}
            </span>
          </span>
          <span v-if="climber" class="pq-chip mint">
            <ArrowUp :stroke-width="2.6" />{{
              climber.you ? "You" : climber.name
            }}
            climbed {{ climber.prevRank - climber.rank }}
          </span>
        </template>
      </template>

      <!-- the answer is out -->
      <template v-else-if="phase === 'reveal'">
        <span v-if="paused" class="pq-verdict neutral">
          <Pause :stroke-width="2.6" /><span>Paused</span>
        </span>
        <template v-else-if="hostView && !picked.length">
          <template v-if="view.survey">
            <span class="pq-verdict neutral">
              <span>The room has voted</span>
            </span>
            <span class="pq-note">
              {{ votes }} {{ votes === 1 ? "vote" : "votes" }} counted.
            </span>
          </template>
          <template v-else>
            <span class="pq-verdict ok">
              <Check :stroke-width="3" /><span>{{ rightText }}</span>
            </span>
            <span v-if="roomTotal" class="pq-note">
              {{ rightCount }} of {{ roomTotal }} got it right
            </span>
          </template>
        </template>
        <template v-else-if="view.survey">
          <span v-if="picked.length" class="pq-verdict ok">
            <span
              >Thanks for voting<template v-if="run.gain > 0">
                +{{ run.gain.toLocaleString() }}</template
              ></span
            >
          </span>
          <span v-else class="pq-verdict neutral">
            <span>No vote counted</span>
          </span>
        </template>
        <template v-else-if="!picked.length">
          <span class="pq-verdict neutral">
            <Clock :stroke-width="2.6" /><span>Time is up</span>
          </span>
          <span class="pq-note">The answer was {{ rightText }}.</span>
        </template>
        <span v-else-if="gotIt" class="pq-verdict ok">
          <Check :stroke-width="3" />
          <span
            >Correct<template v-if="run.gain > 0">
              +{{ run.gain.toLocaleString() }}</template
            ></span
          >
        </span>
        <template v-else>
          <span class="pq-verdict no">
            <X :stroke-width="3" /><span>Not this time</span>
          </span>
          <span class="pq-note">The answer was {{ rightText }}.</span>
        </template>
      </template>

      <!-- the question is open -->
      <span v-else-if="submitted" class="pq-status" role="status">
        <b>Locked in.</b>
        {{ solo ? "Checking" : "Waiting for the room"
        }}<span class="pq-dots" aria-hidden="true"><i></i><i></i><i></i></span>
      </span>
      <template v-else-if="canAnswer && view.multiple">
        <span class="pq-status">
          <b>More than one is right.</b> Pick every one that applies.
        </span>
        <StageButton
          size="sm"
          :disabled="!picked.length"
          data-lock
          @click="lockIn"
        >
          <Check class="size-[1.1em]" :stroke-width="3" />
          {{
            picked.length
              ? `Lock in ${picked.length} ${picked.length === 1 ? "answer" : "answers"}`
              : "Lock in"
          }}
        </StageButton>
      </template>
      <span v-else-if="canAnswer" class="pq-status">
        Tap an answer<span class="max-[899px]:hidden"
          >, or press <kbd>1</kbd> to <kbd>{{ view.options.length }}</kbd></span
        >
      </span>
      <span v-else class="pq-status">Players answer on their phones.</span>
    </template>

    <template #right>
      <template v-if="phase === 'board'">
        <template v-if="hostView">
          <span class="pq-barctl">
            <QuizPlayHostControls
              phase="board"
              compact
              :paused="paused"
              :terminating="terminating"
              @pause="$emit('togglePause')"
              @end="$emit('endQuiz')"
            />
          </span>
          <StageButton
            size="sm"
            :disabled="moving"
            title="Press Enter to move on"
            @click="next"
          >
            {{ isLast ? "Final results" : "Next question" }}
            <ArrowRight class="size-[1.1em]" :stroke-width="2.4" />
          </StageButton>
        </template>
        <span v-else class="pq-note">
          {{ isLast ? "Final results coming up" : "Next question coming up" }}
        </span>
      </template>
      <template v-else-if="plays">
        <span v-if="run.streak >= 2" class="pq-chip coral">
          <Zap :stroke-width="2.4" />{{ run.streak }} in a row
        </span>
        <span v-if="!solo && run.rank" class="pq-chip lav">
          <Trophy :stroke-width="2.4" />Rank #{{ run.rank }}
        </span>
        <span class="pq-score pq-num">
          {{ run.score.toLocaleString() }} pts
        </span>
      </template>
    </template>
  </QuizPlayHud>
</template>

<script setup>
import { useEventListener, useRafFn } from "@vueuse/core";
import { storeToRefs } from "pinia";
import { usePush } from "notivue";
import {
  ArrowRight,
  ArrowUp,
  Check,
  Clock,
  Pause,
  Trophy,
  Volume2,
  VolumeX,
  X,
  Zap,
} from "lucide-vue-next";
import { useMusicStore } from "~~/store/music";
import { useUserThatSubmittedAnswer } from "~/store/userSubmittedAnswer";
import { useKeyboardShortcuts } from "~~/composables/useKeyboardShortcuts";
import { usePlayRun } from "~~/composables/usePlayRun";
import { useStage, useStageUi } from "@/composables/useStage";
import { avatarColorFor } from "@/lib/stage/avatar";
import QuizPlayHud from "@/components/Quiz/PlayHud.vue";
import QuizPlayCard from "@/components/Quiz/PlayCard.vue";
import QuizPlayHostRail from "@/components/Quiz/PlayHostRail.vue";
import StageAvatar from "@/components/landing/stage/StageAvatar.vue";
import StageButton from "@/components/landing/stage/StageButton.vue";
import StageEyebrow from "@/components/landing/stage/StageEyebrow.vue";

/* A live game, from "get ready" to the rank board, for the host and for a player.
   The page hands over every message from the room (`data`); this component turns it into the
   show: the countdown, the question on the stage with its clock, the reveal and the rank board.
   The stage draws the question; the frame around it (QuizPlayHud) says who you are, how you
   are doing and, for the host, runs the room. */
const props = defineProps({
  data: { type: Object, required: true, default: () => ({}) },
  /* the host's screen, with the panel and the controls */
  isAdmin: { type: Boolean, default: false },
  /* the host also answers */
  hostParticipates: { type: Boolean, default: false },
  solo: { type: Boolean, default: false },
  /* who this screen belongs to: the name the rank list knows them by, and the name to show */
  userName: { type: String, default: "" },
  displayName: { type: String, default: "" },
  quizTitle: { type: String, default: "" },
  code: { type: [String, Number], default: "" },
  /* an answer given before a reload, and the answer the server has accepted */
  restoredAnswer: { type: [Number, Array], default: 0 },
  selectedAnswer: { type: [Number, Array], default: 0 },
  /* goes up by one each time the room refuses an answer, so it can be given again */
  rejected: { type: Number, default: 0 },
  quizState: { type: String, default: "" },
  joined: { type: Number, default: 0 },
  terminating: { type: Boolean, default: false },
});
const emits = defineEmits([
  "sendAnswer",
  "askSkip",
  "askSkipTimer",
  "togglePause",
  "endQuiz",
]);

const LETTERS = "ABCDEF";
const TYPE_NAMES = {
  1: "Multiple choice",
  2: "Survey",
  3: "Pick all that apply",
};
const REVEAL_MS = 4600; // how long the answer holds the stage before the ranks
const REVEAL_MIN_MS = 2200;

const app = useNuxtApp();
const toast = usePush();
const stage = useStage();
const stageUi = useStageUi();
const musicStore = useMusicStore();
const music = computed(() => musicStore.getMusic());
const toggleMusic = () => musicStore.setMusic(!music.value);
const { usersSubmittedAnswers } = storeToRefs(useUserThatSubmittedAnswer());
const { run, takeScore } = usePlayRun(props.code || "solo");

const hostView = computed(() => props.isAdmin);
/* someone on this screen answers: a player, or a host who plays along */
const plays = computed(() => !props.isAdmin || props.hostParticipates);
const paused = computed(() => props.quizState === app.$Pause);

/* ---- what the room has sent ---- */
const count = ref(null);
const question = ref(null);
const score = ref(null);
const stepShown = ref("count"); // count | question | score
const boardUp = ref(false);
const picked = ref([]);
const submitted = ref(false);
const moving = ref(false);
const rows = ref([]);
let counter = null;
let boardTimer = null;
let movingTimer = null;

const numbers = (value) =>
  []
    .concat(value || [])
    .map(Number)
    .filter(Boolean);

const view = computed(() => {
  const fromScore = stepShown.value === "score";
  const source = fromScore ? score.value : question.value;
  if (!source) return null;
  const options = Object.entries(source.options || {}).map(([key, value]) => ({
    key: Number(key),
    text: String(fromScore ? (value?.value ?? "") : (value ?? "")),
    right: fromScore ? !!value?.isAnswer : false,
  }));
  const asked = question.value || {};
  const type = Number(asked.question_type_id) || 0;
  const points = Number(asked.points);
  return {
    no: Number(source.no || source.question_no) || 1,
    total: Number(source.totalQuestions) || 1,
    text: String(source.question || ""),
    media: source.question_media || "text",
    resource: source.resource || "",
    optionsMedia: source.options_media || "text",
    options,
    multiple: fromScore
      ? options.filter((option) => option.right).length > 1 || type === 3
      : type === 3,
    survey: fromScore ? !options.some((option) => option.right) : type === 2,
    typeLabel: fromScore && !type ? "Answer" : TYPE_NAMES[type] || "Question",
    pointsLabel:
      !Number.isFinite(points) || points < 0 || !question.value
        ? ""
        : points === 0
          ? "Speed bonus only"
          : `${points} ${points === 1 ? "pt" : "pts"}`,
  };
});

const phase = computed(() => {
  if (stepShown.value === "count" || !view.value) return "count";
  if (stepShown.value === "score") return boardUp.value ? "board" : "reveal";
  return submitted.value ? "locked" : "ask";
});
const isLast = computed(
  () => !!view.value && view.value.no >= view.value.total
);
const canAnswer = computed(
  () => plays.value && phase.value === "ask" && !paused.value
);
const isPicked = (key) => picked.value.includes(Number(key));
const indexOfKey = (key) =>
  view.value ? view.value.options.findIndex((o) => o.key === Number(key)) : -1;

/* ---- the clock, kept in step with the server's ---- */
const timeLeft = ref(1);
const seconds = ref(0);
const hot = computed(
  () => seconds.value <= 5 && ["ask", "locked"].includes(phase.value)
);
let clockOffset = null;
/* reads the time that is left; false while no question is running */
const readClock = () => {
  const asked = question.value;
  if (!asked || stepShown.value !== "question") return false;
  const duration = Number(asked.duration) || 0,
    start = new Date(asked.start_time).getTime();
  if (!duration || !Number.isFinite(start)) return false;
  const elapsed = (Date.now() + (clockOffset || 0) - start) / 1000;
  timeLeft.value = Math.min(1, Math.max(0, 1 - elapsed / duration));
  seconds.value = Math.ceil(timeLeft.value * duration);
  return true;
};
const tick = () => {
  if (readClock() && on3d.value)
    stage.play("timer", {
      f: timeLeft.value,
      secs: seconds.value,
      hot: seconds.value <= 5,
    });
};
const clock = useRafFn(tick, { immediate: false });

/* ---- messages ---- */
const onCounter = (message) => {
  stepShown.value = "count";
  boardUp.value = false;
  clearTimeout(boardTimer);
  clock.pause();
  count.value = parseInt(message.data?.count) || 0;
  let sound = null;
  if (music.value) {
    sound = new Audio("/music/clock.mp3");
    sound.play().catch(() => {});
  }
  clearInterval(counter);
  counter = setInterval(() => {
    count.value -= 1;
    if (count.value <= 0) {
      clearInterval(counter);
      counter = null;
      count.value = "go";
      sound?.pause();
    }
  }, 1000);
};

const onQuestion = (message) => {
  clearInterval(counter);
  clearTimeout(boardTimer);
  question.value = message.data;
  score.value = null;
  boardUp.value = false;
  const restored = numbers(props.restoredAnswer);
  picked.value = restored;
  submitted.value = restored.length > 0;
  moving.value = false;
  timeLeft.value = 1;
  seconds.value = Number(message.data?.duration) || 0;
  stepShown.value = "question";
  /* a page opened in the middle of a question starts at the time that is left */
  readClock();
  clock.resume();
};

/* how this question went for the person on this screen */
const markOf = () => {
  if (!plays.value) return "done";
  if (!picked.value.length) return "skip";
  const right = view.value.options.filter((o) => o.right).map((o) => o.key);
  return view.value.survey || sameKeys(right, picked.value) ? "ok" : "bad";
};

const onScore = (message) => {
  clearInterval(counter);
  clock.pause();
  score.value = message.data;
  moving.value = false;
  const accepted = numbers(props.selectedAnswer);
  if (accepted.length) picked.value = accepted;
  stepShown.value = "score";
  boardUp.value = false;
  rows.value = takeScore({
    no: view.value.no,
    rankList: message.data?.rankList,
    total: message.data?.totalRanked,
    me: plays.value ? props.userName : "",
    mark: markOf(),
  });
  /* the answer holds the stage, then the ranks: both fit in the time the room gives */
  clearTimeout(boardTimer);
  if (props.solo || !rows.value.length) return;
  const whole = (Number(message.data?.duration) || 0) * 1000;
  const hold = Math.min(REVEAL_MS, Math.max(REVEAL_MIN_MS, whole - 6400 - 300));
  boardTimer = setTimeout(() => {
    boardUp.value = true;
  }, hold);
};

const sameKeys = (a, b) =>
  a.length === b.length && a.every((key) => b.includes(key));

watch(
  () => props.data,
  (message) => {
    if (!message) return;
    if (message.status == app.$Fail) {
      toast.error(message.data);
      return;
    }
    if (message.data?.server_time && clockOffset === null)
      clockOffset = new Date(message.data.server_time).getTime() - Date.now();
    if (message.event == app.$Counter) onCounter(message);
    else if (message.event == app.$GetQuestion) onQuestion(message);
    /* "next question" is only a question to the host's browser, answered in AdminOperations.
       It still carries the last score, so drawing it would put an old, empty answer up again
       for a moment before the next countdown or the final results. */
    else if (message.event == app.$NextQuestionAsk) return;
    else if (message.component === "Score") onScore(message);
  },
  { immediate: true }
);

/* the server has taken the answer (or a reload brought it back) */
watch(
  () => props.selectedAnswer,
  (value) => {
    const accepted = numbers(value);
    if (accepted.length && stepShown.value === "question") {
      picked.value = accepted;
      submitted.value = true;
    } else if (
      accepted.length &&
      stepShown.value === "score" &&
      !picked.value.length
    ) {
      /* given in another tab, and the room closed the question before this one heard of it */
      picked.value = accepted;
      if (view.value?.no > 0) run.value.marks[view.value.no - 1] = markOf();
    }
  }
);

watch(
  () => props.rejected,
  () => {
    if (stepShown.value !== "question") return;
    picked.value = [];
    submitted.value = false;
  }
);

/* ---- the results the frame talks about ---- */
const right = computed(() =>
  view.value ? view.value.options.filter((o) => o.right) : []
);
/* answers that are pictures or code are named by their letter */
const rightText = computed(() =>
  right.value
    .map((o) =>
      view.value.optionsMedia === "text" ? o.text : LETTERS[indexOfKey(o.key)]
    )
    .join(", ")
);
const gotIt = computed(() =>
  sameKeys(
    right.value.map((o) => o.key),
    picked.value
  )
);
/* how the room answered: the host is sent every answer, a player is not */
const counts = computed(() => {
  const list = score.value?.userResponses;
  if (!Array.isArray(list) || !view.value) return null;
  const tally = view.value.options.map(() => 0);
  list.forEach((response) => {
    const { String: text, Valid } = response?.answers || {};
    if (!Valid || !text) return;
    try {
      [].concat(JSON.parse(text)).forEach((key) => {
        const at = indexOfKey(key);
        if (at >= 0) tally[at] += 1;
      });
    } catch {
      /* an answer we cannot read is not counted */
    }
  });
  return tally;
});
const votes = computed(
  () =>
    (score.value?.userResponses || []).filter((r) => r?.answers?.Valid).length
);
const percents = computed(() => {
  if (!counts.value) return null;
  const base = view.value.multiple
    ? votes.value
    : counts.value.reduce((sum, n) => sum + n, 0);
  return base ? counts.value.map((n) => Math.round((n / base) * 100)) : null;
});
const rightCount = computed(() => {
  const keys = right.value.map((o) => o.key);
  return (score.value?.userResponses || []).filter((response) => {
    try {
      return sameKeys(
        keys,
        [].concat(JSON.parse(response?.answers?.String || "[]")).map(Number)
      );
    } catch {
      return false;
    }
  }).length;
});

const answeredCount = computed(() => usersSubmittedAnswers.value.length);
const roomTotal = computed(() =>
  Math.max(
    Number(question.value?.totalJoinUser) || 0,
    props.joined || 0,
    phase.value === "board" || phase.value === "reveal" ? run.value.total : 0
  )
);
const leaders = computed(() => run.value.rows.slice(0, 3));
const myRow = computed(() => rows.value.find((row) => row.you));
const runnerUp = computed(() => rows.value.find((row) => row.rank === 2));
const ahead = computed(() => {
  if (!myRow.value) return null;
  const sorted = rows.value.filter((row) => row.rank < myRow.value.rank);
  return sorted[sorted.length - 1] || null;
});
const climber = computed(
  () =>
    rows.value
      .filter((row) => row.prevRank - row.rank > 0)
      .sort((a, b) => b.prevRank - b.rank - (a.prevRank - a.rank))[0]
);
const myColor = computed(() =>
  avatarColorFor(props.displayName || props.userName)
);
const spacedCode = computed(() => {
  const text = String(props.code || "");
  return text.length === 6 ? `${text.slice(0, 3)} ${text.slice(3)}` : text;
});
const dotClass = (n) => {
  const mark = run.value.marks[n - 1];
  if (n === view.value.no && phase.value !== "reveal") return "cur";
  return mark || (n === view.value.no ? "cur" : "");
};

/* the whole room has answered: the host's screen closes the question, as before */
watch(
  [answeredCount, roomTotal, phase],
  () => {
    if (
      hostView.value &&
      ["ask", "locked"].includes(phase.value) &&
      roomTotal.value > 0 &&
      answeredCount.value >= roomTotal.value
    )
      emits("askSkip");
  },
  { immediate: true }
);

/* ---- answering ---- */
function choose(key) {
  if (!canAnswer.value) return;
  key = Number(key);
  if (indexOfKey(key) < 0) return;
  if (view.value.multiple) {
    picked.value = isPicked(key)
      ? picked.value.filter((k) => k !== key)
      : [...picked.value, key];
    return;
  }
  picked.value = [key];
  submitted.value = true;
  emits("sendAnswer", [key]);
}
function lockIn() {
  if (!canAnswer.value || !view.value.multiple || !picked.value.length) return;
  submitted.value = true;
  emits(
    "sendAnswer",
    [...picked.value].sort((a, b) => a - b)
  );
}
/* the host moves the room on; one press is enough */
const hold = () => {
  moving.value = true;
  clearTimeout(movingTimer);
  movingTimer = setTimeout(() => {
    moving.value = false;
  }, 2000);
};
function skip() {
  if (moving.value) return;
  hold();
  emits("askSkip");
}
function next() {
  if (moving.value) return;
  hold();
  emits("askSkipTimer");
}

useKeyboardShortcuts({
  onDigit: (key) => choose(key),
  onEnter: () => {
    if (hostView.value && ["ask", "locked"].includes(phase.value)) skip();
    else if (hostView.value && ["reveal", "board"].includes(phase.value))
      next();
    else if (view.value?.multiple) lockIn();
  },
});

/* ---- the stage ---- */
const ready = ref(false);
const picture = shallowRef(null);
const pictureFailed = ref(false);
/* the stage draws words; answers that are pictures or code stay on the page */
const on3d = computed(
  () =>
    ready.value &&
    !stageUi.value.noGl &&
    !!view.value &&
    view.value.optionsMedia === "text" &&
    view.value.options.length <= LETTERS.length &&
    !pictureFailed.value
);

/* a question's picture is drawn onto the slab, which the browser only allows when the picture's
   server permits it; if it does not, the page shows the question instead */
watch(
  () => (view.value?.media === "image" ? view.value.resource : ""),
  (src) => {
    picture.value = null;
    pictureFailed.value = false;
    if (!src || !import.meta.client) return;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (view.value?.resource === src) picture.value = img;
    };
    img.onerror = () => {
      if (view.value?.resource === src) pictureFailed.value = true;
    };
    img.src = src;
  },
  { immediate: true }
);

const showOnStage = () => {
  const v = view.value;
  if (!v) return;
  const o = {
    key: "q" + v.no,
    n: v.no,
    total: v.total,
    cat: v.typeLabel.toUpperCase(),
    text: v.text,
    opts: v.options.map((option) => option.text),
    survey: v.survey,
    tag: "YOU",
  };
  if (v.media === "code") o.code = v.resource;
  if (v.media === "image") o.img = picture.value;
  stage.play("show", o);
};

watchEffect(() => {
  if (!ready.value) return;
  const p = phase.value;
  if (p === "count") {
    /* the countdown needs no question, so the room turns for it from the very first one: the
       camera keeps its height and swings to the side of the stage, as it does before every
       later question. Only a browser without the stage stays out of it. */
    stage.play("phase", { p: "count", on: !stageUi.value.noGl });
    return;
  }
  if (!on3d.value) {
    /* the page shows the question; the room stays behind it */
    stage.play("card", { p: "count", on: false });
    return;
  }
  if (p === "board") {
    stage.play("board", { rows: rows.value });
    return;
  }
  showOnStage();
  const list = picked.value.map(indexOfKey).filter((i) => i >= 0);
  if (p === "ask") stage.play("select", { list });
  else if (p === "locked") stage.play("lock", { list });
  else if (p === "reveal")
    stage.play("reveal", {
      correct: right.value.map((o) => indexOfKey(o.key)),
      picks: list,
      pct: hostView.value ? percents.value : null,
      counts: hostView.value && percents.value ? counts.value : null,
      /* the host's screen always celebrates the reveal, a player's only when they got it */
      party: view.value.survey
        ? !plays.value || list.length > 0
        : !plays.value || !list.length
          ? hostView.value
          : gotIt.value,
    });
});

/* a tap or a click on a block answers; the pointer over one lifts it */
const overFrame = (event) =>
  !!event.target?.closest?.(
    ".pq-glass, .pq-side, button, a, input, [data-stage-ui]"
  );
useEventListener("pointermove", (event) => {
  if (!on3d.value || event.pointerType === "touch") return;
  const i =
    canAnswer.value && !overFrame(event)
      ? stage.playHit(event.clientX, event.clientY)
      : -1;
  stage.play("hover", { i });
  document.documentElement.style.cursor = i >= 0 ? "pointer" : "";
});
useEventListener("click", (event) => {
  if (!on3d.value || !canAnswer.value || overFrame(event)) return;
  const i = stage.playHit(event.clientX, event.clientY);
  if (i >= 0 && view.value.options[i]) choose(view.value.options[i].key);
});

onMounted(() => {
  stage.whenReady(() => {
    ready.value = true;
  });
});
onBeforeUnmount(() => {
  clearInterval(counter);
  clearTimeout(boardTimer);
  clearTimeout(movingTimer);
  document.documentElement.style.cursor = "";
  stage.whenReady(() => stage.play("phase", { p: "off", on: false }));
});
</script>

<style>
.pq-ready {
  position: fixed;
  inset: 0;
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 70px 16px 30px;
  pointer-events: none;
  font-family: var(--font-stage);
}
.pq-ready-n {
  font-family: var(--font-stage-display);
  font-weight: 800;
  font-size: clamp(7rem, 26vw, 15rem);
  line-height: 1;
  color: var(--jv-yellow);
  -webkit-text-stroke: 5px var(--jv-ink);
  text-shadow: 10px 10px 0 var(--jv-ink);
  animation: pq-pop 0.9s cubic-bezier(0.2, 1.4, 0.3, 1) both;
}
.pq-ready-n.is-word {
  font-size: clamp(4.5rem, 17vw, 10rem);
}
.pq-ready-t {
  max-width: min(90vw, 560px);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 0.5em 0.9em;
  font-weight: 700;
  color: var(--jv-ink);
  background: var(--jv-white);
  border: 2px solid var(--jv-ink);
  border-radius: 999px;
  box-shadow: 2px 2px 0 var(--jv-ink);
}
@keyframes pq-pop {
  from {
    transform: scale(0.2) rotate(-18deg);
    opacity: 0;
  }
  60% {
    opacity: 1;
  }
  to {
    transform: scale(1);
  }
}
@media (prefers-reduced-motion: reduce) {
  .pq-ready-n {
    animation: none;
  }
}
</style>
