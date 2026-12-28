<template>
  <section class="rv" aria-labelledby="rv-title">
    <header class="rv-head">
      <div class="rv-headline">
        <span class="pq-k">Question review</span>
        <h3 id="rv-title">Your answers</h3>
      </div>
      <p v-if="!locked && questions.length" class="rv-tally" role="status">
        <span
          v-for="part in tally"
          :key="part.k"
          class="pq-chip"
          :class="part.c"
        >
          <b class="pq-num">{{ part.v }}</b> {{ part.k }}
        </span>
      </p>
    </header>

    <!-- a guest's answers are kept for members -->
    <div v-if="locked" class="rv-gate">
      <span class="rv-lock" aria-hidden="true">
        <Lock :stroke-width="2.4" />
      </span>
      <p>
        Your answer-by-answer breakdown is saved for members. Log in or create a
        free account to unlock it. Your results stay right here.
      </p>
      <div class="rv-gate-acts">
        <StageButton
          size="sm"
          :to="loginUrl"
          aria-label="Log in to view your question review"
        >
          <LogIn :stroke-width="2.4" />Log in
        </StageButton>
        <StageButton
          variant="ghost"
          size="sm"
          :to="signUpUrl"
          aria-label="Create a free account"
        >
          <UserPlus :stroke-width="2.4" />Sign up
        </StageButton>
      </div>
    </div>

    <ol v-else-if="questions.length" class="rv-list">
      <li
        v-for="(item, index) in questions"
        :key="item.id"
        class="rv-q"
        :style="{ '--i': Math.min(index, 10) }"
      >
        <div class="rv-q-top">
          <b class="rv-q-text">
            <span class="rv-no pq-num">{{ index + 1 }}</span>
            <span>{{ item.text }}</span>
          </b>
          <span class="pq-chip rv-result" :class="item.result.c">
            <component :is="item.result.icon" :stroke-width="2.8" />
            {{ item.result.label }}
          </span>
        </div>

        <img
          v-if="item.image"
          :src="item.image"
          alt="Question image"
          class="rv-img"
          loading="lazy"
        />
        <CodeBlockComponent
          v-if="item.code"
          :code="item.code"
          class="rv-code"
        />

        <ul class="rv-opts" :class="{ 'is-pictures': item.pictures }">
          <li
            v-for="(option, at) in item.options"
            :key="option.key"
            class="rv-opt"
            :class="{
              ok: option.right,
              miss: option.picked && !option.right && !item.survey,
              voted: option.picked && item.survey,
            }"
          >
            <span class="rv-key" :style="{ '--c': KEY_COLORS[at % 4] }">
              {{ LETTERS[at] || at + 1 }}
            </span>
            <img
              v-if="item.pictures && option.url"
              :src="option.url"
              :alt="`Option ${LETTERS[at] || at + 1}`"
              loading="lazy"
            />
            <span v-else class="rv-opt-text">{{ option.text }}</span>
            <span v-if="option.picked" class="pq-chip sun rv-pick">
              Your pick
            </span>
            <Check
              v-if="option.right"
              class="rv-right"
              :stroke-width="3"
              aria-label="Correct answer"
            />
          </li>
        </ul>

        <p v-if="item.time" class="rv-time">
          <Clock :stroke-width="2.4" />Answered in {{ item.time }}s
        </p>
      </li>
    </ol>

    <p v-else class="rv-empty">There are no answers to show for this quiz.</p>
  </section>
</template>

<script setup>
import {
  Check,
  CircleSlash,
  Clock,
  Lock,
  LogIn,
  UserPlus,
  X,
} from "lucide-vue-next";
import StageButton from "@/components/landing/stage/StageButton.vue";

/* A player's own answers after a quiz, question by question, in the results sheet: what was
   asked, what they picked, what was right. It reads like the game did: the same lettered
   keys in the same four colours, the right answer in mint.
   `data`: the rows of /analytics_board/user (rows that carry a rank are the summary, not a
   question). `locked`: the player is a guest, so the answers are shown the way in instead. */
const props = defineProps({
  data: { type: [Array, Object], default: () => [] },
  locked: { type: Boolean, default: false },
});

const LETTERS = "ABCDEF";
const KEY_COLORS = [
  "var(--jv-coral)",
  "var(--jv-yellow)",
  "var(--jv-mint)",
  "var(--jv-lavender)",
];

const route = useRoute();
const returnTo = computed(() => encodeURIComponent(route.fullPath));
const loginUrl = computed(() => `/account/login?returnTo=${returnTo.value}`);
const signUpUrl = computed(
  () => `/account/register?returnTo=${returnTo.value}`
);

/* answers arrive as a number, a list, or text such as "[1, 3]" */
const toSet = (value) => {
  if (value == null) return new Set();
  const list = Array.isArray(value)
    ? value
    : typeof value === "number"
      ? [value]
      : String(value)
          .replace(/[[\]\s]/g, "")
          .split(",")
          .filter(Boolean);
  return new Set(list.map(Number).filter(Number.isFinite));
};
const isUrl = (value) =>
  typeof value === "string" && /^(https?:|data:|blob:)/i.test(value.trim());

const RESULTS = {
  right: { label: "Correct", c: "mint", icon: Check },
  wrong: { label: "Incorrect", c: "coral", icon: X },
  skipped: { label: "Skipped", c: "", icon: CircleSlash },
  survey: { label: "Answered", c: "lav", icon: Check },
};

const questions = computed(() => {
  if (!Array.isArray(props.data)) return [];
  return props.data
    .filter((row) => row && !Object.prototype.hasOwnProperty.call(row, "rank"))
    .map((row, index) => {
      const right = toSet(row.correct_answer);
      const picked = toSet(row.selected_answer?.String);
      const survey = row.question_type === "survey";
      const kind =
        !row.is_attend || !picked.size
          ? "skipped"
          : survey
            ? "survey"
            : picked.size === right.size &&
                [...picked].every((key) => right.has(key))
              ? "right"
              : "wrong";
      const pictures = row.options_media === "image";
      const seconds = Number(row.response_time) / 1000;
      return {
        id: row.question_id || index,
        text: String(row.question || ""),
        image:
          row.question_media === "image" && isUrl(row.resource)
            ? row.resource
            : "",
        code: row.question_media === "code" ? String(row.resource || "") : "",
        pictures,
        survey,
        kind,
        result: RESULTS[kind],
        time: seconds > 0 ? seconds.toFixed(1) : "",
        options: Object.entries(row.options || {}).map(([key, value]) => ({
          key,
          text: String(value ?? ""),
          url: pictures && isUrl(value) ? value : "",
          right: !survey && right.has(Number(key)),
          picked: picked.has(Number(key)),
        })),
      };
    });
});

const tally = computed(() => {
  const count = (kind) => questions.value.filter((q) => q.kind === kind).length;
  return [
    { k: "correct", v: count("right"), c: "mint" },
    { k: "incorrect", v: count("wrong"), c: "coral" },
    { k: "skipped", v: count("skipped"), c: "" },
  ].filter((part) => part.v > 0);
});
</script>

<style>
/* Lives inside the results sheet (.pq), so it uses the sheet's own chips and numbers. */
.pq .rv {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.pq .rv-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 10px 16px;
}
.pq .rv-headline {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.pq .rv-headline h3 {
  font-family: var(--font-stage-display, "Unbounded", sans-serif);
  font-size: 1.3rem;
  font-weight: 700;
  line-height: 1.1;
  letter-spacing: -0.01em;
}
.pq .rv-tally {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.pq .rv-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.pq .rv-q {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  border: 2px solid var(--jv-ink);
  border-radius: 14px;
  background: var(--jv-white);
  box-shadow: 0 4px 0 var(--jv-ink);
  animation: rv-in 0.4s cubic-bezier(0.2, 1, 0.3, 1) both;
  animation-delay: calc(var(--i) * 40ms);
}
@keyframes rv-in {
  from {
    opacity: 0;
    transform: translateY(12px);
  }
}
.pq .rv-q-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}
.pq .rv-q-text {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  min-width: 0;
  font-weight: 600;
  font-size: 1rem;
  line-height: 1.3;
  overflow-wrap: anywhere;
}
.pq .rv-no {
  flex: none;
  display: grid;
  place-items: center;
  min-width: 26px;
  height: 26px;
  padding: 0 5px;
  border: 2px solid var(--jv-ink);
  border-radius: 8px;
  background: var(--jv-yellow);
  font-family: var(--font-stage-display, "Unbounded", sans-serif);
  font-size: 0.72rem;
  font-weight: 700;
  line-height: 1;
}
.pq .rv-result {
  flex: none;
}
.pq .rv-result svg,
.pq .rv-time svg {
  width: 1.05em;
  height: 1.05em;
  flex: none;
}
.pq .rv-img {
  align-self: center;
  max-width: 100%;
  max-height: 200px;
  border: 2px solid var(--jv-ink);
  border-radius: 10px;
  object-fit: contain;
}
.pq .rv-code {
  max-width: 100%;
  overflow-x: auto;
}
.pq .rv-opts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.pq .rv-opt {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  padding: 9px 12px;
  border: 2px solid var(--jv-ink);
  border-radius: 10px;
  background: var(--jv-white);
}
.pq .rv-opt.ok {
  background: var(--jv-mint);
}
.pq .rv-opt.miss {
  background: color-mix(in srgb, var(--jv-salmon) 55%, var(--jv-white));
}
/* a survey has no wrong answer: the vote is only marked */
.pq .rv-opt.voted {
  background: var(--jv-lavender);
}
.pq .rv-key {
  flex: none;
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border: 1.5px solid var(--jv-ink);
  border-radius: 7px;
  background: var(--c);
  font-family: var(--font-stage-display, "Unbounded", sans-serif);
  font-size: 0.76rem;
  font-weight: 700;
  line-height: 1;
}
.pq .rv-opt-text {
  flex: 1 1 auto;
  min-width: 0;
  line-height: 1.25;
  overflow-wrap: anywhere;
}
.pq .rv-opt img {
  flex: 1 1 auto;
  min-width: 0;
  max-height: 110px;
  border-radius: 6px;
  object-fit: contain;
}
.pq .rv-pick {
  flex: none;
  margin-left: auto;
}
.pq .rv-right {
  flex: none;
  width: 18px;
  height: 18px;
}
.pq .rv-pick + .rv-right {
  margin-left: 0;
}
.pq .rv-opt-text + .rv-right,
.pq .rv-opt img + .rv-right {
  margin-left: auto;
}
.pq .rv-time {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 0.8rem;
  color: var(--jv-muted);
}
.pq .rv-empty {
  color: var(--jv-muted);
}

/* the way in for a guest */
.pq .rv-gate {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  padding: 26px 20px;
  border: 2px solid var(--jv-ink);
  border-radius: 14px;
  background: var(--jv-yellow-soft, #fff7d6);
  box-shadow: 0 4px 0 var(--jv-ink);
  text-align: center;
}
.pq .rv-gate p {
  max-width: 440px;
  color: var(--jv-ink);
}
.pq .rv-lock {
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  border: 2px solid var(--jv-ink);
  border-radius: 50%;
  background: var(--jv-yellow);
}
.pq .rv-lock svg {
  width: 22px;
  height: 22px;
}
.pq .rv-gate-acts {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px;
}
.pq .rv-gate-acts svg {
  width: 1.1em;
  height: 1.1em;
}

@media (max-width: 620px) {
  .pq .rv-opts {
    grid-template-columns: minmax(0, 1fr);
  }
  .pq .rv-q {
    padding: 13px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .pq .rv-q {
    animation: none;
  }
}
</style>
