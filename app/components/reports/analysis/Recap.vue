<template>
  <div class="scr-bar">
    <span class="an-eyebrow"><Zap aria-hidden="true" />Game recap</span>
    <span class="scr-hint"
      >Scroll to walk through the quiz <ArrowDown aria-hidden="true"
    /></span>
  </div>
  <div class="scr-body">
    <div class="scr-left">
      <h2 class="an-q">{{ message }}</h2>
      <div class="an-hero">
        <div class="an-ring" :style="{ '--c': ring }">
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <circle class="tr" cx="60" cy="60" r="50" />
            <circle class="tw" cx="60" cy="60" r="50" />
            <circle
              v-if="recap.score"
              class="fg"
              cx="60"
              cy="60"
              r="50"
              pathLength="100"
              :stroke-dasharray="`${score} 100`"
            />
          </svg>
          <div class="an-ringt">
            <b class="pq-num">{{
              recap.score === null ? "–" : `${Math.round(score * up(0))}%`
            }}</b>
            <span>answered correctly</span>
          </div>
        </div>
        <div class="an-stats">
          <div v-for="(stat, i) in stats" :key="stat.label" class="an-stat">
            <span class="k">{{ stat.label }}</span>
            <b class="pq-num"
              >{{ (stat.value * up(i + 1)).toFixed(stat.digits)
              }}{{ stat.unit }}</b
            >
          </div>
        </div>
      </div>
    </div>
    <div class="scr-right" tabindex="0" aria-label="Question by question">
      <div class="an-sec">
        <span class="pq-k">Question by question</span>
        <span class="pq-k">Answered correctly</span>
      </div>
      <button
        v-for="(q, k) in questions"
        :key="q.no"
        type="button"
        class="an-qr"
        :style="{ '--i': k }"
        @click="$emit('go', q.no)"
      >
        <span class="rk">Q{{ q.no }}</span>
        <b
          >{{ q.text
          }}<small
            >{{
              q.survey ? "Survey" : `${q.right} correct · ${q.wrong} incorrect`
            }}
            · avg {{ q.avg.toFixed(1) }}s</small
          ></b
        >
        <span
          class="an-meter"
          :style="{
            '--w': `${q.survey ? 100 : q.percent}%`,
            '--c': q.survey ? 'var(--jv-lavender)' : toneFor(q.percent),
          }"
          ><i></i
        ></span>
        <span class="sc pq-num"
          >{{ q.survey ? "Survey" : `${q.percent}%`
          }}<small>{{
            q.survey ? "no right answer" : "of players"
          }}</small></span
        >
      </button>
    </div>
  </div>
</template>

<script setup>
import { ArrowDown, Zap } from "lucide-vue-next";

/* What the hanging results screen shows: the quiz in one look, and a way to every question. */
const props = defineProps({
  message: { type: String, required: true },
  recap: { type: Object, required: true },
  questions: { type: Array, required: true },
});
defineEmits(["go"]);

const toneFor = (percent) =>
  percent >= 70
    ? "var(--jv-accent-green)"
    : percent >= 40
      ? "var(--jv-yellow)"
      : "var(--jv-coral)";
const score = computed(() => Math.round(props.recap.score || 0));
const ring = computed(() => toneFor(score.value));
const stats = computed(() => [
  {
    label: "Questions played",
    value: props.recap.questions,
    digits: 0,
    unit: "",
  },
  { label: "Total players", value: props.recap.players, digits: 0, unit: "" },
  {
    label: "Avg. answer time",
    value: props.recap.avgTime,
    digits: 2,
    unit: "s",
  },
]);

/* The numbers count up once the screen has come to rest on its cables. */
const clock = ref(Infinity);
const up = (k) => {
  const u = Math.min(1, Math.max(0, (clock.value - 1450 - k * 70) / 800));
  return 1 - Math.pow(1 - u, 3);
};
let raf = 0;
onMounted(() => {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const start = performance.now();
  const tick = (now) => {
    clock.value = now - start;
    raf = clock.value < 2600 ? requestAnimationFrame(tick) : 0;
  };
  tick(start);
});
onBeforeUnmount(() => cancelAnimationFrame(raf));
</script>
