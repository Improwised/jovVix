<template>
  <QuizPlayHud
    ref="hud"
    :host="host"
    class="is-sheet"
    :class="{ 'is-nogl': noGl }"
    data-game="results"
  >
    <template #top>
      <span class="pq-count pq-num">Final scoreboard</span>
      <span v-if="quizTitle" class="pq-note">{{ quizTitle }}</span>
    </template>

    <section class="pq-sheet" data-pq-inset aria-label="Final standings">
      <div class="pq-sheet-head">
        <div class="pq-sheet-title">
          <template v-if="you && !host">
            <span class="pq-rankbadge" :data-rank="you.rank">
              <Trophy :stroke-width="2.4" />{{ place(you.rank) }}
            </span>
            <h2>{{ you.score.toLocaleString() }} points</h2>
          </template>
          <h2 v-else>Final standings</h2>
          <input
            v-if="view === 'quiz' && rows.length > 6"
            v-model="query"
            class="pq-find"
            placeholder="Find a player"
            aria-label="Find a player"
            autocomplete="off"
          />
        </div>
        <div class="pq-sheet-sub">
          <div class="pq-sheet-meta" :aria-busy="statsPending">
            <span v-for="stat in meta" :key="stat.k" class="pq-stat">
              <b class="pq-num">{{ stat.v }}</b> {{ stat.k }}
            </span>
          </div>
          <div
            v-if="tabs.length > 1"
            class="pq-tabs"
            role="group"
            aria-label="Results view"
          >
            <button
              v-for="tab in tabs"
              :key="tab.id"
              type="button"
              :aria-pressed="view === tab.id"
              @click="$emit('update:view', tab.id)"
            >
              {{ tab.label }}
            </button>
          </div>
        </div>
        <p v-if="$slots.note && view === 'quiz'" class="pq-sheet-note">
          <slot name="note" />
        </p>
      </div>

      <!-- every player in one ruled list, the top three as the three colours of the podium -->
      <div v-if="view === 'quiz'" ref="list" class="pq-sheet-rows">
        <button
          v-for="(row, index) in rows"
          v-show="matches(row)"
          :key="row.key"
          type="button"
          class="pq-sr"
          :class="[
            row.rank <= 3 ? 'p' + row.rank : '',
            { you: row.you, flash: flashed === index },
          ]"
          :style="{ '--i': Math.min(index, 16), '--w': width(row) }"
          :aria-pressed="canFind ? foundAt === index : undefined"
          :title="canFind ? 'Show this player on the stage' : undefined"
          :data-row="index"
          @click="find(index)"
        >
          <span class="pq-sr-rk">{{ row.rank }}</span>
          <StageAvatar :color="row.color" />
          <b>
            {{ row.name }}
            <span v-if="row.you" class="pq-chip sun">You</span>
          </b>
          <span class="pq-sr-bar"><i></i></span>
          <span class="pq-sr-sc pq-num">{{ shown(row, index) }}</span>
        </button>
        <p v-if="!rows.length" class="pq-sheet-empty">
          Nobody finished this quiz, so there is no ranking to show.
        </p>
        <p v-else-if="!anyMatch" class="pq-sheet-empty">
          No player matches that name.
        </p>
      </div>
      <div v-else class="pq-sheet-body">
        <slot :name="view" />
      </div>

      <!-- a player's own result stays in view however long the list is -->
      <div v-if="you && !host && view === 'quiz'" class="pq-sheet-pin">
        <span class="pq-k">Your result</span>
        <button
          type="button"
          class="pq-sr"
          :style="{ '--i': 0, '--w': width(you) }"
          title="Show me in the list"
          @click="showMe"
        >
          <span class="pq-sr-rk">{{ you.rank }}</span>
          <StageAvatar :color="you.color" />
          <b>
            {{ you.name }}
            <small>{{ aheadLine }}</small>
          </b>
          <span class="pq-sr-bar"><i></i></span>
          <span class="pq-sr-sc pq-num">{{ you.score.toLocaleString() }}</span>
        </button>
      </div>
    </section>

    <template #id>
      <template v-if="host">
        <span class="pq-chip sun">Host</span>
        <span class="pq-who">
          <b>{{ quizTitle || "Live quiz" }}</b>
          <span class="pq-note">{{ playersLine }}</span>
        </span>
      </template>
      <template v-else>
        <StageAvatar :color="you ? you.color : 'var(--jv-lavender)'" />
        <span class="pq-who">
          <b>{{ you ? you.name : "You" }}</b>
          <span class="pq-note">
            {{ [quizTitle, playersLine].filter(Boolean).join(" · ") }}
          </span>
        </span>
      </template>
    </template>

    <template #status><slot name="status" /></template>

    <template #right>
      <div class="pq-sheet-acts">
        <StageButton
          v-if="canReplay"
          variant="ghost"
          size="sm"
          aria-label="Replay the ceremony"
          data-replay
          @click="$emit('replay')"
        >
          <Play :stroke-width="2.4" />
          <span>Replay ceremony</span>
        </StageButton>
        <slot name="actions" />
      </div>
    </template>
  </QuizPlayHud>
</template>

<script setup>
import { Play, Trophy } from "lucide-vue-next";
import { useStage, useStageUi } from "@/composables/useStage";
import QuizPlayHud from "@/components/Quiz/PlayHud.vue";
import StageAvatar from "@/components/landing/stage/StageAvatar.vue";
import StageButton from "@/components/landing/stage/StageButton.vue";

/* The results of a quiz: one sheet beside the winners' stage. The sheet is the only thing in
   front: every player in one ruled list, the top three as the three colours of the podium and
   one quiet line of numbers above it. Everything that can be done next lives in the bar at
   the bottom. A host comes here to read the ranking and decide what happens next; a player
   comes for their own result, which stays pinned under the list.
   `rows`: everyone, best first: [{ key, name, color, score, rank, you }].
   `tabs`: [{ id, label }]; "quiz" is the ranking, any other id shows the slot of that name.
   Slots: `status` and `actions` for the bottom bar, `note` for one line under the numbers
   that says what the points are, plus one per extra tab. */
const props = defineProps({
  rows: { type: Array, required: true },
  host: { type: Boolean, default: false },
  quizTitle: { type: String, default: "" },
  /* the line of numbers under the title: [{ v, k }] */
  meta: { type: Array, default: () => [] },
  statsPending: { type: Boolean, default: false },
  tabs: { type: Array, default: () => [] },
  view: { type: String, default: "quiz" },
  canReplay: { type: Boolean, default: false },
});
defineEmits(["update:view", "replay"]);

const stage = useStage();
const stageUi = useStageUi();
const noGl = computed(() => stageUi.value.noGl);
const hud = ref(null);
const list = ref(null);
const query = ref("");
const foundAt = ref(-1);
const flashed = ref(-1);

const you = computed(() => props.rows.find((row) => row.you) || null);
const top = computed(() => props.rows[0]?.score || 1);
const width = (row) =>
  Math.max(2, Math.round((row.score / top.value) * 100)) + "%";
const term = computed(() => query.value.trim().toLowerCase());
const matches = (row) =>
  !term.value || row.name.toLowerCase().includes(term.value);
const anyMatch = computed(() => props.rows.some(matches));
const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const playersLine = computed(() => count(props.rows.length, "player"));
const aheadLine = computed(() => {
  const behind = props.rows.filter((r) => r.rank > you.value.rank).length;
  return behind ? "ahead of " + count(behind, "player") : "thanks for playing";
});
const place = (n) =>
  n +
  (n % 100 > 10 && n % 100 < 14
    ? "th"
    : ["th", "st", "nd", "rd"][n % 10] || "th") +
  " place";

/* scores count up once, with the rows, for the part of the list that is on screen */
const COUNTED = 16;
const clock = ref(1e9);
const shown = (row, index) => {
  if (index >= COUNTED) return row.score.toLocaleString();
  const u = Math.min(1, Math.max(0, (clock.value - 250 - index * 45) / 700));
  return Math.round(row.score * (1 - Math.pow(1 - u, 3))).toLocaleString();
};
let raf = 0;
function countUp() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const t0 = performance.now();
  clock.value = 0;
  const step = (now) => {
    clock.value = now - t0;
    if (clock.value < 250 + COUNTED * 45 + 720)
      raf = requestAnimationFrame(step);
    else clock.value = 1e9;
  };
  raf = requestAnimationFrame(step);
}

/* the stage behind the sheet stands on the finished ceremony: winners on their steps, lights up */
const SEATS = 156;
const staged = ref(false);
const canFind = computed(() => !noGl.value && staged.value);
function setStage() {
  if (!props.rows.length) return;
  stage.whenReady(() => {
    hud.value?.measure();
    const key = (props.host ? "h" : "p") + props.rows.length;
    if (stage.ccKey?.() !== key)
      stage.cc("start", {
        rows: props.rows.map((row) => ({ ...row })),
        you: props.rows.findIndex((row) => row.you),
        host: props.host,
        key,
      });
    stage.cc("final");
    staged.value = true;
  });
}
/* a row asks the spotlight to find that player in the room */
function find(index) {
  if (!canFind.value || index >= SEATS) return;
  foundAt.value = foundAt.value === index ? -1 : index;
  stage.cc("find", { i: foundAt.value });
}
function showMe() {
  query.value = "";
  const index = props.rows.findIndex((row) => row.you);
  nextTick(() => {
    const box = list.value;
    const row = box?.querySelector(`[data-row="${index}"]`);
    if (!row) return;
    box.scrollTo({
      top: row.offsetTop - box.clientHeight / 2 + row.offsetHeight / 2,
      behavior: "smooth",
    });
    flashed.value = -1;
    requestAnimationFrame(() => (flashed.value = index));
  });
}

watch(
  () => props.view,
  () => nextTick(() => hud.value?.measure())
);
onMounted(() => {
  countUp();
  nextTick(setStage);
});
onBeforeUnmount(() => {
  cancelAnimationFrame(raf);
  stage.whenReady(() => {
    stage.cc("find", { i: -1 });
    stage.cc("stop");
  });
});
</script>

<style>
/* ---------- the results sheet beside the winners' stage ---------- */
.pq.is-sheet .pq-bot {
  right: 14px;
  grid-template-columns: minmax(0, 1fr) auto auto;
}
.pq.is-sheet .pq-left {
  justify-content: flex-start;
}
.pq-sheet {
  position: fixed;
  top: 74px;
  right: 14px;
  bottom: calc(var(--pq-bar, 84px) + 12px);
  width: min(720px, 52vw);
  display: flex;
  flex-direction: column;
  background: var(--jv-white);
  border: 2.5px solid var(--jv-ink);
  border-radius: 20px;
  box-shadow: 8px 8px 0 var(--jv-ink);
  overflow: hidden;
  animation: pq-sheetin 0.6s cubic-bezier(0.2, 1, 0.3, 1) both;
}
@keyframes pq-sheetin {
  from {
    opacity: 0;
    transform: translateX(28px);
  }
}
.pq-sheet-head {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 20px 24px 16px;
  border-bottom: 2.5px solid var(--jv-ink);
  background: var(--jv-canvas);
  flex: none;
}
.pq-sheet-title {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 44px;
}
.pq-sheet-title h2 {
  font-family: var(--font-stage-display, "Unbounded", sans-serif);
  font-weight: 800;
  font-size: clamp(1.25rem, 1.9vw, 1.7rem);
  line-height: 1.1;
  margin: 0;
  white-space: nowrap;
}
.pq-sheet-title .pq-find {
  margin-left: auto;
  width: min(210px, 40%);
  padding: 0.6em 0.85em;
  font: inherit;
  font-size: 0.88rem;
  border: 2px solid var(--jv-ink);
  border-radius: 11px;
  background: var(--jv-white);
}
.pq-rankbadge {
  display: inline-flex;
  align-items: center;
  gap: 0.45em;
  font-family: var(--font-stage-display, "Unbounded", sans-serif);
  font-weight: 800;
  font-size: 0.9rem;
  line-height: 1;
  padding: 0.6em 0.8em;
  border: 2.5px solid var(--jv-ink);
  border-radius: 12px;
  background: var(--jv-lavender);
  white-space: nowrap;
}
.pq-rankbadge svg {
  width: 1.1em;
  height: 1.1em;
}
.pq-rankbadge[data-rank="1"] {
  background: var(--jv-yellow);
}
.pq-rankbadge[data-rank="2"] {
  background: var(--jv-salmon);
}
.pq-rankbadge[data-rank="3"] {
  background: #a5e6c4;
}
.pq-sheet-sub {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 16px;
}
.pq-sheet-meta {
  flex: 1 1 200px;
  display: flex;
  flex-wrap: wrap;
  gap: 4px 0;
  font-size: 0.86rem;
  color: var(--jv-muted);
}
.pq-stat {
  white-space: nowrap;
}
.pq-stat b {
  color: var(--jv-ink);
  font-size: 0.9rem;
}
.pq-stat + .pq-stat::before {
  content: "·";
  margin: 0 0.7em;
}
.pq-sheet-note {
  font-size: 0.82rem;
  line-height: 1.4;
  color: var(--jv-muted);
}
.pq-sheet-note a {
  color: var(--jv-ink);
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 3px;
}
.pq-tabs {
  flex: none;
  display: flex;
  gap: 4px;
  padding: 4px;
  border: 2px solid var(--jv-ink);
  border-radius: 12px;
  background: var(--jv-white);
}
.pq-tabs button {
  padding: 0.5em 0.8em;
  border: 0;
  border-radius: 8px;
  background: none;
  font: inherit;
  font-weight: 600;
  font-size: 0.8rem;
  line-height: 1;
  color: var(--jv-ink);
  cursor: pointer;
  white-space: nowrap;
}
.pq-tabs button:hover {
  background: var(--jv-slate);
}
.pq-tabs button[aria-pressed="true"] {
  background: var(--jv-yellow);
}
.pq-sheet-rows,
.pq-sheet-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  scrollbar-width: thin;
  overscroll-behavior: contain;
  position: relative;
}
.pq-sheet-body {
  padding: 22px 24px 28px;
}
/* a panel that brings its own frame sits flat inside the sheet */
.pq-sheet-body > section {
  border: 0;
  border-radius: 0;
  box-shadow: none;
  padding: 0;
}
.pq-sr {
  display: grid;
  grid-template-columns: 40px 34px minmax(0, 1fr) minmax(70px, 22%) 74px;
  gap: 12px;
  align-items: center;
  width: 100%;
  padding: 9px 24px 9px 18px;
  border: 0;
  border-top: 1.5px solid rgb(45 45 45 / 0.14);
  background: var(--jv-white);
  font: inherit;
  color: var(--jv-ink);
  text-align: left;
  cursor: pointer;
  animation: pq-srow 0.45s cubic-bezier(0.2, 1, 0.3, 1) both;
  animation-delay: calc(0.22s + var(--i) * 0.045s);
}
.pq.is-nogl .pq-sheet-rows .pq-sr {
  cursor: default;
}
@keyframes pq-srow {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
}
.pq-sr:first-child {
  border-top: 0;
}
.pq-sr:hover,
.pq-sr:focus-visible,
.pq-sr[aria-pressed="true"] {
  background: var(--jv-slate);
  outline: none;
}
.pq-sr:focus-visible,
.pq-sr[aria-pressed="true"] {
  box-shadow: inset 0 0 0 2.5px var(--jv-ink);
}
.pq-sr-rk {
  font-family: var(--font-stage-display, "Unbounded", sans-serif);
  font-weight: 700;
  font-size: 0.92rem;
  line-height: 1;
  text-align: center;
  color: var(--jv-muted);
  font-variant-numeric: tabular-nums;
}
.pq .pq-sr .stage-avatar {
  width: 34px;
  height: 34px;
}
.pq-sr b {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.98rem;
}
.pq-sr b small {
  display: block;
  font-weight: 500;
  font-size: 0.78rem;
  line-height: 1.3;
  color: var(--jv-muted);
}
.pq-sr-sc {
  text-align: right;
  font-weight: 700;
  font-size: 0.95rem;
}
.pq-sr-bar {
  height: 10px;
  border-radius: 99px;
  background: var(--jv-white);
  border: 1.5px solid var(--jv-ink);
  overflow: hidden;
}
.pq-sr-bar i {
  display: block;
  height: 100%;
  width: var(--w);
  border-radius: 99px 0 0 99px;
  border-right: 1.5px solid var(--jv-ink);
  background: var(--jv-yellow);
  transform-origin: left center;
  animation: pq-sbar 0.8s cubic-bezier(0.2, 0.9, 0.2, 1) both;
  animation-delay: calc(0.3s + var(--i) * 0.045s);
}
@keyframes pq-sbar {
  from {
    transform: scaleX(0);
  }
}
.pq-sr.p1,
.pq-sr.p2,
.pq-sr.p3 {
  padding-top: 13px;
  padding-bottom: 13px;
  border-top: 2.5px solid var(--jv-ink);
}
.pq-sr.p1 {
  background: var(--jv-yellow);
}
.pq-sr.p1:first-child {
  border-top: 0;
}
.pq-sr.p2 {
  background: var(--jv-salmon);
}
.pq-sr.p3 {
  background: #a5e6c4;
}
.pq-sr.p3 + .pq-sr:not(.p3),
.pq-sr.p2 + .pq-sr:not(.p2):not(.p3),
.pq-sr.p1 + .pq-sr:not(.p1):not(.p2):not(.p3) {
  border-top: 2.5px solid var(--jv-ink);
}
.pq-sr.p1:hover,
.pq-sr.p2:hover,
.pq-sr.p3:hover {
  filter: brightness(1.04);
}
.pq-sr.p1 .pq-sr-rk,
.pq-sr.p2 .pq-sr-rk,
.pq-sr.p3 .pq-sr-rk {
  width: 36px;
  height: 36px;
  display: grid;
  place-items: center;
  margin: 0 auto;
  border-radius: 50%;
  background: var(--jv-white);
  border: 2px solid var(--jv-ink);
  color: var(--jv-ink);
  font-size: 1rem;
  font-weight: 800;
}
.pq-sr.p1 b,
.pq-sr.p2 b,
.pq-sr.p3 b {
  font-family: var(--font-stage-display, "Unbounded", sans-serif);
  font-weight: 800;
  font-size: 1.08rem;
  line-height: 1.2;
}
.pq-sr.p1 .pq-sr-sc,
.pq-sr.p2 .pq-sr-sc,
.pq-sr.p3 .pq-sr-sc {
  font-size: 1.08rem;
  font-weight: 800;
}
.pq-sr.p1 .pq-sr-bar i,
.pq-sr.p2 .pq-sr-bar i,
.pq-sr.p3 .pq-sr-bar i {
  background: var(--jv-ink);
}
.pq-sr.you:not(.p1):not(.p2):not(.p3) {
  background: var(--jv-lavender);
}
.pq-sr b .pq-chip {
  margin-left: 6px;
  vertical-align: middle;
  font-family: var(--font-stage, "Instrument Sans", sans-serif);
}
.pq-sr.flash {
  animation: pq-sflash 1s;
}
@keyframes pq-sflash {
  0%,
  60% {
    box-shadow: inset 0 0 0 3px var(--jv-ink);
  }
}
.pq-sheet-empty {
  padding: 22px 24px;
  color: var(--jv-muted);
}
.pq-sheet-pin {
  flex: none;
  border-top: 2.5px solid var(--jv-ink);
  background: var(--jv-lavender);
  display: flex;
  flex-direction: column;
}
.pq-sheet-pin .pq-k {
  padding: 10px 24px 0 20px;
  color: var(--jv-ink);
}
.pq-sheet-pin .pq-sr,
.pq-sheet-pin .pq-sr:hover,
.pq-sheet-pin .pq-sr:focus-visible {
  background: var(--jv-lavender);
  border-top: 0;
  animation: none;
  padding-top: 6px;
  padding-bottom: 11px;
}
.pq-sheet-pin .pq-sr-rk {
  color: var(--jv-ink);
  font-size: 1.05rem;
  font-weight: 800;
}
.pq-sheet-pin .pq-sr b {
  font-family: var(--font-stage-display, "Unbounded", sans-serif);
  font-weight: 800;
  font-size: 1.02rem;
  line-height: 1.2;
}
.pq-sheet-pin .pq-sr-sc {
  font-size: 1.05rem;
  font-weight: 800;
}
.pq-sheet-pin .pq-sr-bar i {
  background: var(--jv-accent-purple);
}

/* the bar at the bottom: every button is the same buzzer, whichever component brings it */
.pq-sheet-acts {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
}
/* a panel that brings its own row of buttons joins this row */
.pq-sheet-acts > div,
.pq-sheet-acts > div > div {
  display: contents;
}
.pq-sheet-acts p {
  order: -1;
  margin-right: 4px;
  font-size: 0.92rem;
  font-weight: 500;
  color: var(--jv-muted);
}
.pq-sheet-acts :is(a, button):not([data-stage-ui]) {
  height: auto;
  width: auto;
  gap: 0.55em;
  padding: 0.62em 0.9em;
  border: 2px solid var(--jv-ink);
  border-radius: 11px;
  box-shadow: 0 4px 0 var(--jv-ink);
  font-family: var(--font-stage, "Instrument Sans", sans-serif);
  font-weight: 600;
  font-size: 0.82rem;
  line-height: 1;
  transform: none;
}
.pq-sheet-acts :is(a, button):not([data-stage-ui]):active {
  transform: translateY(3px);
  box-shadow: 0 1px 0 var(--jv-ink);
}
.pq-sheet-acts :is(a, button):not([data-stage-ui]).bg-jv-mint {
  background: var(--jv-yellow);
  order: 9;
}
.pq-sheet-acts svg {
  width: 1.1em;
  height: 1.1em;
  flex: none;
}

/* no stage: the sheet is the page */
.pq.is-nogl .pq-sheet {
  right: auto;
  left: 50%;
  margin-left: max(-360px, calc(-50% + 14px));
  width: min(720px, calc(100% - 28px));
  animation: none;
}

@media (max-width: 1060px) {
  .pq.is-sheet .pq-bot {
    grid-template-columns: auto minmax(0, 1fr) auto;
  }
}
@media (max-width: 899px) {
  .pq.is-sheet .pq-top {
    right: 10px;
  }
  .pq.is-sheet .pq-bot,
  .pq.is-sheet.is-host .pq-bot {
    display: grid;
    position: fixed;
    top: auto;
    left: 10px;
    right: 10px;
    bottom: 10px;
    grid-template-columns: 1fr;
    grid-template-areas: "status" "right";
    gap: 8px;
    padding: 10px 12px;
  }
  .pq.is-sheet .pq-id {
    display: none;
  }
  .pq.is-sheet .pq-bot .pq-left {
    justify-content: center;
    min-height: 0;
    text-align: center;
  }
  .pq.is-sheet .pq-bot .pq-left:empty {
    display: none;
  }
  .pq.is-sheet .pq-bot .pq-right {
    display: block;
  }
  .pq-sheet-acts {
    justify-content: stretch;
    gap: 8px;
  }
  .pq-sheet-acts :is(a, button) {
    flex: 1 1 auto;
  }
  .pq-sheet-acts p {
    width: 100%;
    text-align: center;
    font-size: 0.84rem;
  }
  /* a phone gives the room to the list: the bar keeps the buttons, Replay is its icon */
  .pq.is-sheet .pq-bot .pq-left {
    display: none;
  }
  .pq-sheet-acts [data-replay] {
    flex: none;
  }
  .pq-sheet-acts [data-replay] > span {
    display: none;
  }
  .pq-sheet,
  .pq.is-nogl .pq-sheet {
    top: 34%;
    left: 10px;
    right: 10px;
    margin-left: 0;
    width: auto;
    border-width: 2px;
    border-radius: 16px;
    box-shadow: 4px 4px 0 var(--jv-ink);
  }
  .pq.is-nogl .pq-sheet {
    top: 60px;
  }
  @keyframes pq-sheetin {
    from {
      opacity: 0;
      transform: translateY(24px);
    }
  }
  .pq-sheet-head {
    padding: 12px 14px 10px;
    gap: 8px;
    border-bottom-width: 2px;
  }
  .pq-sheet-title {
    gap: 8px;
    min-height: 36px;
  }
  .pq-sheet-title h2 {
    font-size: 1.05rem;
  }
  .pq-rankbadge {
    font-size: 0.8rem;
    padding: 0.5em 0.7em;
    border-width: 2px;
  }
  .pq-sheet-title .pq-find {
    width: 40%;
    padding: 0.5em 0.7em;
    font-size: 0.8rem;
  }
  .pq-sheet-meta {
    font-size: 0.76rem;
  }
  .pq-stat b {
    font-size: 0.78rem;
  }
  .pq-stat + .pq-stat::before {
    margin: 0 0.45em;
  }
  .pq-tabs button {
    font-size: 0.74rem;
    padding: 0.5em 0.65em;
  }
  .pq-sheet-body {
    padding: 14px 12px 20px;
  }
  .pq-sr {
    grid-template-columns: 30px 28px minmax(0, 1fr) auto;
    gap: 9px;
    padding: 7px 14px 7px 10px;
  }
  .pq-sr .pq-sr-bar {
    display: none;
  }
  .pq .pq-sr .stage-avatar {
    width: 28px;
    height: 28px;
  }
  .pq-sr b {
    font-size: 0.92rem;
  }
  .pq-sr-sc {
    font-size: 0.88rem;
  }
  .pq-sr.p1,
  .pq-sr.p2,
  .pq-sr.p3 {
    padding-top: 9px;
    padding-bottom: 9px;
    border-top-width: 2px;
  }
  .pq-sr.p1 .pq-sr-rk,
  .pq-sr.p2 .pq-sr-rk,
  .pq-sr.p3 .pq-sr-rk {
    width: 28px;
    height: 28px;
    font-size: 0.82rem;
  }
  .pq-sr.p1 b,
  .pq-sr.p2 b,
  .pq-sr.p3 b,
  .pq-sr.p1 .pq-sr-sc,
  .pq-sr.p2 .pq-sr-sc,
  .pq-sr.p3 .pq-sr-sc {
    font-size: 0.95rem;
  }
  .pq-sheet-pin {
    border-top-width: 2px;
  }
  .pq-sheet-pin .pq-k {
    padding: 8px 14px 0 12px;
  }
  .pq-sheet-pin .pq-sr {
    padding-top: 4px;
    padding-bottom: 8px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .pq-sheet,
  .pq-sr,
  .pq-sr-bar i {
    animation: none;
  }
}
</style>
