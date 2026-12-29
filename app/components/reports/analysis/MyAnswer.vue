<template>
  <header class="ch-h">
    <span class="ch-n">{{ question.no }}</span>
    <div class="an-col">
      <h2 class="an-eyebrow">Question {{ question.no }} of {{ total }}</h2>
      <div class="an-chips">
        <span v-if="question.players" class="pq-chip"
          ><Clock aria-hidden="true" />ROOM AVG. {{ question.avg.toFixed(1) }}s
          <small v-if="question.duration">/ {{ question.duration }}s</small>
        </span>
        <span class="pq-chip">{{ question.survey ? "Survey" : "M.C.Q." }}</span>
        <span
          v-if="question.players && !question.survey"
          class="pq-chip"
          :class="shareTone(question.percent)"
          >{{ question.percent }}% of players got it</span
        >
        <span v-if="points" class="pq-chip mint">{{ points }}</span>
      </div>
    </div>
  </header>
  <div class="ch-b">
    <QuestionText :question="question" :listed="listed" :yours="pick" />
    <div class="an-mine">
      <span class="an-stamp" :class="status.tone"
        ><component :is="icon" aria-hidden="true" />{{ status.label }}</span
      >
      <dl class="an-dl">
        <div v-for="row in rows" :key="row.label">
          <dt>{{ row.label }}</dt>
          <dd v-if="row.at">
            <template v-for="i in row.at" :key="i">
              <AnswerKey :at="[i]" />
              <span
                ><AnswerText
                  :text="question.options[i].text"
                  :media="question.optionsMedia"
              /></span>
            </template>
          </dd>
          <dd v-else>{{ row.text }}</dd>
        </div>
      </dl>
    </div>
  </div>
</template>

<script setup>
import { Check, Clock, ListChecks, Minus, X } from "lucide-vue-next";
import AnswerKey from "./AnswerKey.vue";
import AnswerText from "./AnswerText.vue";
import QuestionText from "./QuestionText.vue";

/* One question as the reader played it: their answer, the right one, and their time. */
const props = defineProps({
  question: { type: Object, required: true },
  total: { type: Number, required: true },
  pick: { type: Object, required: true },
  listed: { type: Boolean, default: false },
});
const ICONS = { ok: Check, no: X, sv: ListChecks, sk: Minus };
const status = computed(() => answerStatus(props.question, props.pick));
const icon = computed(() => ICONS[status.value.tone]);
const points = computed(() =>
  props.pick.score ? `+${props.pick.score.toLocaleString()} points` : ""
);
const rows = computed(() => {
  const { question, pick } = props,
    right = question.options
      .map((option, i) => (option.right ? i : -1))
      .filter((i) => i >= 0),
    list = [
      pick.answered
        ? { label: "Your response", at: pick.at }
        : { label: "Your response", text: "No answer" },
    ];
  if (!question.survey && !pick.ok && right.length)
    list.push({ label: "Correct answer", at: right });
  list.push({
    label: "Your time",
    text: pick.answered ? `${pick.time.toFixed(2)}s` : "–",
  });
  return list;
});
</script>
