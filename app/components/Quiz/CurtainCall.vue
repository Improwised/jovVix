<template>
  <QuizPlayHud ref="hud" :host="host" finale :phase="phase" data-game="finale">
    <template #top>
      <span class="pq-count pq-num">{{
        running ? "Curtain call" : "Final standings"
      }}</span>
      <span class="pq-note">{{ subtitle }}</span>
    </template>

    <div class="sr-only">
      <h2>Final results</h2>
      <ol>
        <li v-for="row in rows.slice(0, 3)" :key="row.key">
          {{ row.name }}: {{ row.score }} points
        </li>
      </ol>
      <p v-if="you">
        You finished {{ ordinal(you.rank) }} of {{ rows.length }} with
        {{ you.score }} points.
      </p>
    </div>

    <!-- Who the spotlight has found -->
    <div v-if="found" class="pq-peek pq-glass" role="status">
      <StageAvatar :color="found.color" />
      <div class="flex min-w-0 flex-1 flex-col gap-0.5">
        <b class="truncate">
          {{ found.name }}<template v-if="found.you"> (you)</template>
        </b>
        <span class="pq-note">
          {{
            found.rank <= 3 ? ordinal(found.rank) + " place" : "#" + found.rank
          }}
          of {{ rows.length }} · {{ found.score.toLocaleString() }} points
        </span>
      </div>
      <StageButton
        variant="ghost"
        size="sm"
        aria-label="Close"
        @click="find(-1)"
      >
        <X class="size-[1.1em]" :stroke-width="2.6" />
      </StageButton>
    </div>

    <template v-if="host" #rail>
      <div class="pq-glass pq-cc-list">
        <div class="flex items-center justify-between gap-2">
          <span class="pq-k">Standings</span>
          <span class="pq-note">
            {{ rows.length }} {{ rows.length === 1 ? "player" : "players" }}
          </span>
        </div>
        <input
          v-if="rows.length > 10"
          v-model="query"
          class="pq-find"
          list="pq-find-names"
          placeholder="Find a player in the room"
          aria-label="Find a player"
          autocomplete="off"
          @input="search(false)"
          @change="search(true)"
        />
        <datalist id="pq-find-names">
          <option
            v-for="row in rows.slice(0, 400)"
            :key="row.key"
            :value="row.name"
          ></option>
        </datalist>
        <div class="pq-cc-rows">
          <button
            v-for="(row, index) in rows.slice(0, 10)"
            :key="row.key"
            type="button"
            class="pq-cc-row"
            :data-rank="row.rank"
            @click="find(index)"
          >
            <span class="pq-rk">{{ row.rank }}</span>
            <StageAvatar :color="row.color" />
            <b>{{ row.name }}<template v-if="row.you"> (you)</template></b>
            <span class="pq-num">{{ row.score.toLocaleString() }}</span>
          </button>
          <span v-if="rows.length > 10" class="pq-note px-0.5 py-1">
            and {{ rows.length - 10 }} more. Type a name to find anyone.
          </span>
        </div>
      </div>
      <div class="pq-glass pq-ctl">
        <span class="pq-k">Host controls</span>
        <StageButton size="sm" @click="$emit('results')">
          Full scoreboard
          <ArrowRight :stroke-width="2.4" />
        </StageButton>
        <div class="pq-ctlrow pq-two">
          <StageButton variant="ghost" size="sm" @click="$emit('analysis')">
            <BarChart3 :stroke-width="2.4" />Analysis
          </StageButton>
          <StageButton variant="ghost" size="sm" @click="start">
            <Play :stroke-width="2.4" />Replay
          </StageButton>
        </div>
      </div>
    </template>

    <template #id>
      <template v-if="host">
        <span class="pq-chip sun">Host</span>
        <span class="pq-who">
          <b>{{ quizTitle || "Live quiz" }}</b>
          <span class="pq-note">
            {{ rows.length }} {{ rows.length === 1 ? "player" : "players" }}
          </span>
        </span>
      </template>
      <template v-else>
        <StageAvatar :color="you ? you.color : 'var(--jv-lavender)'" />
        <span class="pq-who">
          <b>{{ you ? you.name : "You" }}</b>
          <span v-if="quizTitle" class="pq-note">{{ quizTitle }}</span>
        </span>
      </template>
    </template>

    <template #status>
      <span v-if="phase === 'dim' || phase === ''" class="pq-status">
        <b>Lights down.</b> The spotlight is looking for the
        {{ rows.length === 1 ? "winner" : "winners" }}.
      </span>
      <template v-else-if="placeRow">
        <span class="pq-verdict" :class="placeRow.you ? 'ok' : 'neutral'">
          <Trophy :stroke-width="2.6" />
          <span>
            {{ ordinal(placeRow.rank) }}:
            {{ placeRow.you ? "that's you!" : placeRow.name }}
          </span>
        </span>
        <span class="pq-chip sun pq-num">
          {{ placeRow.score.toLocaleString() }} pts
        </span>
      </template>
      <span v-else-if="phase === 'reseat'" class="pq-status">
        <b>House lights up.</b> The results are in.
      </span>
      <template v-else-if="you && !host">
        <span v-if="you.rank <= 3" class="pq-verdict ok">
          <Trophy :stroke-width="2.6" />
          <span>{{ ordinal(you.rank) }} place!</span>
        </span>
        <template v-else>
          <span class="pq-verdict neutral">
            <span>You finished #{{ you.rank }} of {{ rows.length }}</span>
          </span>
          <span
            v-if="rows.length - you.rank > 0"
            class="pq-note max-[899px]:hidden"
          >
            ahead of {{ rows.length - you.rank }}
            {{ rows.length - you.rank === 1 ? "player" : "players" }}
          </span>
        </template>
        <span class="pq-chip sun pq-num">
          {{ you.score.toLocaleString() }} pts
        </span>
      </template>
      <template v-else-if="rows[0]">
        <span class="pq-verdict ok">
          <Trophy :stroke-width="2.6" />
          <span>
            {{ rows[0].you ? "You win" : rows[0].name + " wins" }} with
            {{ rows[0].score.toLocaleString() }}
          </span>
        </span>
        <span class="pq-chip">
          {{ rows.length }} {{ rows.length === 1 ? "player" : "players" }}
        </span>
      </template>
    </template>

    <template #right>
      <StageButton
        v-if="running"
        variant="ghost"
        size="sm"
        data-skip
        @click="stage.cc('skip')"
      >
        Skip
        <ArrowRight class="size-[1.1em]" :stroke-width="2.4" />
      </StageButton>
      <template v-else-if="!host">
        <StageButton
          variant="ghost"
          size="sm"
          class="!flex-none"
          title="Watch the ceremony again"
          aria-label="Replay"
          @click="start"
        >
          <Play class="size-[1.1em]" :stroke-width="2.4" />
        </StageButton>
        <StageButton size="sm" data-results @click="$emit('results')">
          My results
          <ArrowRight class="size-[1.1em]" :stroke-width="2.4" />
        </StageButton>
      </template>
    </template>
  </QuizPlayHud>
</template>

<script setup>
import { useIntervalFn } from "@vueuse/core";
import { ArrowRight, BarChart3, Play, Trophy, X } from "lucide-vue-next";
import { useQuizEndedAt, useStage } from "@/composables/useStage";
import QuizPlayHud from "@/components/Quiz/PlayHud.vue";
import StageAvatar from "@/components/landing/stage/StageAvatar.vue";
import StageButton from "@/components/landing/stage/StageButton.vue";

/* Curtain Call: the quiz ends the way an award night ends, in the same room. The house dims, a
   spotlight finds the three winners in their seats and lifts them onto the stage one by one,
   then the lights come up. The stage plays the ceremony; this frame says who is being called,
   how the viewer did and where to go next. Used on the host's and the player's result pages.
   `rows`: everyone, best first: [{ key, name, color, score, rank, you }]. */
const props = defineProps({
  rows: { type: Array, required: true },
  host: { type: Boolean, default: false },
  quizTitle: { type: String, default: "" },
});
defineEmits(["results", "analysis"]);

const stage = useStage();
const endedAt = useQuizEndedAt();
const hud = ref(null);
const phase = ref("");
const query = ref("");
const foundAt = ref(-1);

const youAt = computed(() => props.rows.findIndex((row) => row.you));
const you = computed(() => props.rows[youAt.value] || null);
const found = computed(() => props.rows[foundAt.value] || null);
const running = computed(() =>
  ["", "dim", "third", "second", "first"].includes(phase.value)
);
/* The podium is the first three of the list. A rank is not a place: tied players share a rank,
   so two of the three on the podium can both be "1st". */
const PLACE = { third: 2, second: 1, first: 0 };
const podium = computed(() =>
  props.rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => a.row.rank - b.row.rank || a.index - b.index)
    .slice(0, 3)
    .map((entry) => entry.row)
);
const placeRow = computed(() => podium.value[PLACE[phase.value]] || null);
const subtitle = computed(() => {
  const p = phase.value;
  if (placeRow.value) {
    /* the words follow the rank that is really being called: tied players are announced as joint */
    const rank = placeRow.value.rank;
    const word = ["First", "Second", "Third"][rank - 1] || "Next";
    if (podium.value.filter((row) => row.rank === rank).length > 1)
      return `Joint ${word.toLowerCase()} place`;
    return p === "first" ? "And the winner is…" : `${word} place`;
  }
  if (p === "reseat") return "The results are in";
  if (!running.value)
    return props.host
      ? "Tap a name to find a player"
      : [
          props.quizTitle,
          `${props.rows.length} ${props.rows.length === 1 ? "player" : "players"}`,
        ]
          .filter(Boolean)
          .join(" · ");
  return props.rows.length === 1
    ? "And the winner is…"
    : "And the winners are…";
});
const ordinal = (n) =>
  n +
  (n % 100 > 10 && n % 100 < 14
    ? "th"
    : ["th", "st", "nd", "rd"][n % 10] || "th");

/* the spotlight finds a seat the host names */
function find(index) {
  foundAt.value = index;
  if (index < 0) query.value = "";
  stage.cc("find", { i: index });
}
function search(strict) {
  const term = query.value.trim().toLowerCase();
  if (!term) return find(-1);
  const exact = props.rows.findIndex((row) => row.name.toLowerCase() === term);
  const index =
    exact >= 0 || strict
      ? exact
      : props.rows.findIndex((row) => row.name.toLowerCase().startsWith(term));
  if (index >= 0) {
    foundAt.value = index;
    stage.cc("find", { i: index });
  }
}

function start() {
  foundAt.value = -1;
  phase.value = "";
  /* seconds since the quiz ended on the server; only a ceremony that follows the quiz directly has it */
  const lead = endedAt.value ? (Date.now() - endedAt.value) / 1000 : 0;
  endedAt.value = 0;
  stage.whenReady(() => {
    /* the bars are measured first, so the stage is laid out for the part of the screen that is free */
    hud.value?.measure();
    stage.cc("start", {
      rows: props.rows.map((row) => ({ ...row })),
      you: youAt.value,
      host: props.host,
      key: (props.host ? "h" : "p") + props.rows.length,
      lead: lead > 0 && lead < 12 ? lead : 0,
    });
  });
}

useIntervalFn(() => {
  const now = stage.ccInfo().phase;
  if (now && now !== phase.value) phase.value = now;
}, 150);

onMounted(() => nextTick(start));
onBeforeUnmount(() => {
  stage.whenReady(() => {
    stage.cc("stop");
    stage.play("phase", { p: "off", on: false });
  });
});
</script>

<style>
.pq-peek {
  position: fixed;
  left: 14px;
  bottom: 96px;
  z-index: 3;
  width: min(320px, calc(100% - 28px));
  padding: 12px 14px;
  display: flex;
  align-items: center;
  gap: 10px;
  animation: pq-hudin 0.3s cubic-bezier(0.2, 1.2, 0.3, 1) both;
}
.pq-cc-list {
  flex: 1 1 auto;
  min-height: 0;
  overflow: hidden;
}
.pq-find {
  width: 100%;
  padding: 0.55em 0.8em;
  font: inherit;
  font-size: 0.86rem;
  border: 2px solid var(--jv-ink);
  border-radius: 11px;
  background: var(--jv-white);
}
.pq-cc-rows {
  display: flex;
  flex-direction: column;
  gap: 6px;
  overflow-y: auto;
  min-height: 0;
  scrollbar-width: thin;
  padding-right: 2px;
}
.pq-cc-row {
  display: grid;
  grid-template-columns: 26px 30px minmax(0, 1fr) auto;
  gap: 8px;
  align-items: center;
  width: 100%;
  padding: 4px 6px 4px 4px;
  border: 2px solid transparent;
  border-radius: 10px;
  background: none;
  font: inherit;
  font-size: 0.9rem;
  text-align: left;
  color: var(--jv-ink);
  cursor: pointer;
}
.pq-cc-row:hover,
.pq-cc-row:focus-visible {
  background: var(--jv-yellow-soft);
  border-color: var(--jv-ink);
  outline: none;
}
.pq-cc-row b {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pq-cc-row .pq-num {
  font-weight: 700;
  font-size: 0.82rem;
}
.pq .pq-cc-row .stage-avatar {
  width: 30px;
  height: 30px;
}
.pq-cc-row .pq-rk {
  width: 26px;
  height: 26px;
}
.pq-cc-row[data-rank="1"] .pq-rk {
  background: var(--jv-yellow);
}
.pq-cc-row[data-rank="2"] .pq-rk {
  background: var(--jv-salmon);
}
.pq-cc-row[data-rank="3"] .pq-rk {
  background: var(--jv-mint);
}
.pq-ctlrow.pq-two {
  grid-template-columns: 1fr 1fr;
}
@media (max-width: 899px) {
  .pq-peek {
    left: 10px;
    right: 10px;
    width: auto;
    bottom: auto;
    top: 58px;
  }
  .pq-cc-list {
    max-height: 30vh;
    padding: 10px;
    flex: none !important;
  }
  .pq-cc-rows {
    max-height: 18vh;
  }
}
</style>
