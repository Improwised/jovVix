<template>
  <div class="scr-bar">
    <span class="an-eyebrow">Your results</span>
    <span class="scr-hint"
      >Scroll to walk through the quiz <ArrowDown aria-hidden="true"
    /></span>
  </div>
  <div class="scr-body">
    <div class="scr-left">
      <div class="an-ph">
        <StageAvatar :color="me.color" size="lg" />
        <div>
          <h2 class="an-pn">{{ me.name }}</h2>
          <span class="pq-note"
            >See what you got right and where you slipped</span
          >
        </div>
      </div>
      <div class="an-badges">
        <div
          v-for="badge in badges"
          :key="badge.label"
          class="an-stat"
          :class="badge.tone"
        >
          <span class="k">{{ badge.label }}</span>
          <b class="pq-num">{{ badge.value }}</b>
        </div>
      </div>
    </div>
    <div class="scr-right" tabindex="0" aria-label="Question review">
      <div class="an-sec"><span class="pq-k">Question review</span></div>
      <button
        v-for="(question, k) in questions"
        :key="question.no"
        type="button"
        class="an-qr an-ar"
        :style="{ '--i': k }"
        @click="$emit('go', question.no)"
      >
        <span class="rk">Q{{ question.no }}</span>
        <b>{{ question.text }}</b>
        <span class="pq-num t">{{
          me.picks[k].answered ? `${me.picks[k].time.toFixed(2)}s` : "–"
        }}</span>
        <AnswerChip :question="question" :pick="me.picks[k]" />
      </button>
    </div>
  </div>
</template>

<script setup>
import { ArrowDown } from "lucide-vue-next";
import StageAvatar from "@/components/landing/stage/StageAvatar.vue";
import AnswerChip from "./AnswerChip.vue";

/* What the hanging results screen shows a player: their numbers and a way to every question. */
const props = defineProps({
  me: { type: Object, required: true },
  questions: { type: Array, required: true },
});
defineEmits(["go"]);

const badges = computed(() => [
  { label: "Accuracy", value: `${props.me.accuracy}%`, tone: "sun" },
  { label: "Score", value: props.me.score.toLocaleString(), tone: "mint" },
  { label: "Correct", value: props.me.right, tone: "mint" },
  { label: "Incorrect", value: props.me.wrong, tone: "coral" },
  { label: "Skipped", value: props.me.skipped, tone: "lav" },
]);
</script>
