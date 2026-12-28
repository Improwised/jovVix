<template>
  <div class="pq-flat">
    <!-- the rank board, as a list -->
    <article v-if="phase === 'board'" class="pq-card pq-glass" data-game-board>
      <div class="flex items-end justify-between gap-3">
        <div class="flex flex-col gap-1.5">
          <StageEyebrow>Rank board</StageEyebrow>
          <h2 class="pq-q">After question {{ view.no }}</h2>
        </div>
        <span v-if="totalRanked" class="pq-chip">
          {{ totalRanked }} {{ totalRanked === 1 ? "player" : "players" }}
        </span>
      </div>
      <ol class="pq-lb">
        <li
          v-for="row in rows"
          :key="row.key"
          class="pq-lb-r"
          :class="{ you: row.you }"
        >
          <i
            class="pq-lb-bar"
            :style="{ '--w': share(row) + '%' }"
            aria-hidden="true"
          ></i>
          <span class="pq-lb-rk" :data-rank="row.rank">{{ row.rank }}</span>
          <StageAvatar :color="row.color" />
          <span class="min-w-0 truncate font-bold">
            {{ row.name }}
            <span v-if="row.you" class="pq-chip sun ml-1">You</span>
          </span>
          <span v-if="row.gain > 0" class="pq-chip mint">
            +{{ row.gain.toLocaleString() }}
          </span>
          <span class="pq-lb-sc pq-num">{{ row.score.toLocaleString() }}</span>
        </li>
      </ol>
    </article>

    <!-- the question -->
    <article v-else class="pq-card pq-glass">
      <div
        class="pq-timer"
        :class="{ hot, done: phase === 'reveal' }"
        role="timer"
        :aria-label="`${seconds} seconds left`"
      >
        <div class="pq-tbar">
          <i :style="{ transform: `scaleX(${timeLeft})` }"></i>
        </div>
        <span class="pq-sec pq-num">{{ seconds }}<small>s</small></span>
      </div>
      <div class="flex flex-col gap-3.5">
        <h2 class="pq-q" data-game-question>{{ view.text }}</h2>
        <div v-if="view.media === 'image'" class="pq-media">
          <NuxtImg :src="view.resource" :alt="view.text" />
        </div>
        <CodeBlockComponent
          v-else-if="view.media === 'code'"
          :code="view.resource"
        />
      </div>
      <div
        class="pq-ans"
        :class="{ 'is-pictures': view.optionsMedia === 'image' }"
      >
        <component
          :is="canAnswer ? 'button' : 'div'"
          v-for="(option, index) in view.options"
          :key="option.key"
          :type="canAnswer ? 'button' : undefined"
          class="pq-a"
          :class="stateOf(option)"
          :style="{ '--c': COLORS[index % COLORS.length], '--i': index }"
          :data-answer="option.key"
          :aria-pressed="
            canAnswer && multiple ? isPicked(option.key) : undefined
          "
          @click="canAnswer && $emit('choose', option.key)"
        >
          <i
            v-if="phase === 'reveal' && percents"
            class="pq-a-fill"
            :style="{ '--p': percents[index] + '%' }"
          ></i>
          <span class="pq-a-k">
            <Check
              v-if="multiple && isPicked(option.key) && phase !== 'reveal'"
              class="size-[1.1em]"
              :stroke-width="3.4"
            />
            <template v-else>{{ LETTERS[index] }}</template>
          </span>
          <span v-if="view.optionsMedia === 'image'" class="pq-a-pic">
            <NuxtImg :src="option.text" :alt="`Option ${LETTERS[index]}`" />
          </span>
          <CodeBlockComponent
            v-else-if="view.optionsMedia === 'code'"
            class="pq-a-txt"
            :code="option.text"
          />
          <span v-else class="pq-a-txt">{{ option.text }}</span>
          <span
            v-if="isPicked(option.key) && (locked || phase === 'reveal')"
            class="pq-a-tag"
          >
            {{ phase === "reveal" ? "You" : "Your answer" }}
          </span>
          <span v-if="phase === 'reveal' && percents" class="pq-a-pct pq-num">
            <template v-if="counts">{{ counts[index] }} · </template
            >{{ percents[index] }}%
          </span>
          <span
            v-if="phase === 'reveal' && !survey && option.right"
            class="pq-a-mark ok"
            title="Correct answer"
          >
            <Check class="size-4" :stroke-width="3.2" />
          </span>
          <span
            v-else-if="phase === 'reveal' && !survey && isPicked(option.key)"
            class="pq-a-mark no"
            title="Incorrect"
          >
            <X class="size-4" :stroke-width="3.2" />
          </span>
        </component>
      </div>
    </article>
  </div>
</template>

<script setup>
import { Check, X } from "lucide-vue-next";
import StageAvatar from "@/components/landing/stage/StageAvatar.vue";
import StageEyebrow from "@/components/landing/stage/StageEyebrow.vue";

/* The question as a card on the page, for when the stage cannot show it: no WebGL, or answers
   that are pictures or code. It stands between the frame's bars (QuizPlayHud, `flat`) and keeps
   the stage's colours, letters and marks. */
const props = defineProps({
  phase: { type: String, default: "ask" },
  view: { type: Object, required: true },
  timeLeft: { type: Number, default: 1 },
  seconds: { type: Number, default: 0 },
  hot: { type: Boolean, default: false },
  canAnswer: { type: Boolean, default: false },
  picked: { type: Array, default: () => [] },
  locked: { type: Boolean, default: false },
  multiple: { type: Boolean, default: false },
  survey: { type: Boolean, default: false },
  percents: { type: Array, default: null },
  counts: { type: Array, default: null },
  rows: { type: Array, default: () => [] },
  totalRanked: { type: Number, default: 0 },
  solo: { type: Boolean, default: false },
});
defineEmits(["choose"]);

const LETTERS = "ABCDEF";
const COLORS = [
  "var(--jv-coral)",
  "var(--jv-yellow)",
  "var(--jv-mint)",
  "var(--jv-lavender)",
  "#f2a57c",
  "#bcd9ee",
];
const isPicked = (key) => props.picked.includes(Number(key));
const stateOf = (option) => {
  const mine = isPicked(option.key),
    out = props.phase === "reveal" && !props.survey;
  return {
    show: !props.canAnswer,
    picked: mine,
    right: out && option.right,
    wrong: out && mine && !option.right,
    dim: (out && !option.right && !mine) || (props.phase === "locked" && !mine),
  };
};
const top = computed(() => Math.max(1, ...props.rows.map((row) => row.score)));
const share = (row) => Math.round((row.score / top.value) * 100);
</script>

<style>
.pq-flat {
  position: fixed;
  inset: 0;
  overflow-y: auto;
  display: grid;
  place-items: center;
  padding: calc(var(--pq-top, 60px) + 10px) calc(var(--pq-right, 0px) + 16px)
    calc(var(--pq-bottom, 90px) + 10px) 16px;
  pointer-events: auto;
}
.pq-card {
  width: min(760px, 100%);
  display: flex;
  flex-direction: column;
  gap: clamp(14px, 2.2vh, 22px);
  padding: clamp(16px, 2.6vw, 30px);
  box-shadow: 8px 8px 0 var(--jv-ink);
  animation: pq-in 0.5s cubic-bezier(0.2, 1.2, 0.3, 1) both;
}
.pq-timer {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 12px;
  align-items: center;
}
.pq-tbar {
  height: 16px;
  border-radius: 99px;
  background: var(--jv-white);
  border: 2px solid var(--jv-ink);
  overflow: hidden;
}
.pq-tbar i {
  display: block;
  height: 100%;
  background: var(--jv-yellow);
  border-right: 2px solid var(--jv-ink);
  transform-origin: left center;
  transition: background 0.3s;
}
.pq-sec {
  min-width: 3.1em;
  text-align: center;
  font-weight: 800;
  font-size: 1.2rem;
  line-height: 1;
  padding: 0.42em 0.35em;
  border: 2px solid var(--jv-ink);
  border-radius: 10px;
  background: var(--jv-yellow);
  box-shadow: 2px 2px 0 var(--jv-ink);
  transition:
    background 0.3s,
    color 0.3s;
}
.pq-sec small {
  font-size: 0.6em;
  font-weight: 700;
  margin-left: 1px;
}
.pq-timer.hot .pq-tbar i {
  background: var(--jv-coral);
}
.pq-timer.hot .pq-sec {
  background: var(--jv-coral);
  color: #fff;
  animation: pq-beat 1s infinite;
}
.pq-timer.done {
  opacity: 0.45;
}
.pq-timer.done .pq-sec {
  animation: none;
}
@keyframes pq-beat {
  0%,
  100% {
    transform: none;
  }
  12% {
    transform: scale(1.12);
  }
}
.pq-q {
  font-family: var(--font-stage-display);
  font-size: clamp(1.2rem, 2.4vw, 1.9rem);
  font-weight: 700;
  line-height: 1.18;
  overflow-wrap: anywhere;
}
.is-host .pq-q {
  font-size: clamp(1.4rem, 3vw, 2.5rem);
}
.pq-media {
  align-self: center;
  max-width: 100%;
  border: 2px solid var(--jv-ink);
  border-radius: 12px;
  overflow: hidden;
  background: #fff;
}
.pq-media img {
  display: block;
  max-width: 100%;
  max-height: min(34vh, 320px);
  object-fit: contain;
}
.pq-ans {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.pq-a {
  --c: var(--jv-coral);
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 64px;
  padding: 14px;
  border-radius: 14px;
  border: 2.5px solid var(--jv-ink);
  background: var(--jv-white);
  box-shadow: 0 5px 0 var(--jv-ink);
  text-align: left;
  font: inherit;
  font-weight: 600;
  color: var(--jv-ink);
  transition:
    transform 0.08s,
    box-shadow 0.08s,
    background 0.15s,
    opacity 0.2s;
}
button.pq-a {
  cursor: pointer;
}
button.pq-a:hover {
  background: var(--jv-yellow-soft);
}
button.pq-a:active,
button.pq-a.picked {
  transform: translateY(4px);
  box-shadow: 0 1px 0 var(--jv-ink);
}
.pq-a.show {
  box-shadow: 2px 2px 0 var(--jv-ink);
}
.pq-a.picked {
  background: var(--jv-yellow-soft);
}
.pq-a.dim {
  opacity: 0.55;
}
.pq-a.right {
  background: var(--jv-mint);
  box-shadow:
    0 0 0 3px var(--jv-accent-green),
    2px 2px 0 var(--jv-ink);
}
.pq-a.wrong {
  background: var(--jv-salmon);
  animation: pq-shake 0.4s;
}
@keyframes pq-shake {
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
.pq-a > * {
  position: relative;
}
.pq-a-k {
  width: 36px;
  height: 36px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: 9px;
  background: var(--c);
  border: 2px solid var(--jv-ink);
  font-family: var(--font-stage-display);
  font-weight: 800;
  font-size: 0.95rem;
  line-height: 1;
}
.pq-a-txt {
  flex: 1 1 6ch;
  min-width: 0;
  overflow-wrap: anywhere;
}
.pq-a-pic {
  flex: 1 1 auto;
  min-width: 0;
  display: grid;
  place-items: center;
}
.pq-a-pic img {
  max-width: 100%;
  max-height: min(22vh, 170px);
  object-fit: contain;
  border-radius: 8px;
  border: 2px solid var(--jv-ink);
  background: #fff;
}
.pq-a-tag {
  font-weight: 700;
  font-size: 0.66rem;
  line-height: 1;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  padding: 0.5em 0.6em;
  border: 1.5px solid var(--jv-ink);
  border-radius: 99px;
  background: var(--jv-white);
  white-space: nowrap;
}
.pq-a-fill {
  position: absolute !important;
  inset: 0 auto 0 0;
  width: var(--p);
  background: var(--c);
  opacity: 0.38;
  border-right: 2px solid var(--jv-ink);
  animation: pq-fill 0.9s cubic-bezier(0.2, 0.9, 0.2, 1) both;
}
.pq-a.right .pq-a-fill {
  background: var(--jv-accent-green);
  opacity: 0.28;
}
@keyframes pq-fill {
  from {
    width: 0;
  }
}
.pq-a-pct {
  font-weight: 800;
  font-size: 0.95em;
  white-space: nowrap;
}
.pq-a-mark {
  width: 30px;
  height: 30px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: 50%;
  border: 2px solid var(--jv-ink);
  color: #fff;
}
.pq-a-mark.ok {
  background: var(--jv-accent-green);
}
.pq-a-mark.no {
  background: var(--jv-accent-red);
}

/* rank list */
.pq-lb {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.pq-lb-r {
  position: relative;
  overflow: hidden;
  display: grid;
  grid-template-columns: 34px 42px minmax(0, 1fr) auto auto;
  gap: 12px;
  align-items: center;
  padding: 8px 14px 8px 8px;
  border-radius: 12px;
  background: var(--jv-white);
  border: 2px solid var(--jv-ink);
  box-shadow: 2px 2px 0 var(--jv-ink);
}
.pq-lb-r > * {
  position: relative;
}
.pq-lb-r.you {
  background: var(--jv-lavender);
}
.pq-lb-bar {
  position: absolute !important;
  inset: 0 auto 0 0;
  width: var(--w, 0%);
  background: var(--jv-yellow-soft);
  opacity: 0.55;
  animation: pq-fill 0.9s cubic-bezier(0.2, 0.9, 0.2, 1) both;
}
.pq-lb-rk {
  width: 30px;
  height: 30px;
  display: grid;
  place-items: center;
  border-radius: 8px;
  border: 2px solid var(--jv-ink);
  background: var(--jv-white);
  font-family: var(--font-stage-display);
  font-weight: 700;
  font-size: 0.9rem;
  line-height: 1;
}
.pq-lb-rk[data-rank="1"] {
  background: var(--jv-yellow);
}
.pq-lb-rk[data-rank="2"] {
  background: var(--jv-salmon);
}
.pq-lb-rk[data-rank="3"] {
  background: var(--jv-mint);
}
.pq-lb-sc {
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
@media (max-width: 640px) {
  .pq-ans {
    grid-template-columns: minmax(0, 1fr);
  }
  .pq-ans.is-pictures {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .pq-ans.is-pictures .pq-a {
    flex-direction: column;
    align-items: flex-start;
  }
  .pq-flat {
    padding-left: 10px;
    padding-right: calc(var(--pq-right, 0px) + 10px);
    place-items: start center;
  }
  .pq-card {
    box-shadow: 4px 4px 0 var(--jv-ink);
  }
  .pq-lb-r {
    grid-template-columns: 30px 32px minmax(0, 1fr) auto;
    gap: 8px;
  }
  .pq-lb-r .pq-chip.mint {
    display: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .pq-card,
  .pq-a.wrong,
  .pq-a-fill,
  .pq-lb-bar,
  .pq-timer.hot .pq-sec {
    animation: none;
  }
}
</style>
