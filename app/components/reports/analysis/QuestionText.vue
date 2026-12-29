<template>
  <div class="an-opts" :class="{ listed }">
    <b class="ch-qt">{{ question.text }}</b>
    <NuxtImg
      v-if="question.media === 'image' && question.resource"
      :src="question.resource"
      :alt="question.text"
      class="ch-pic"
    />
    <CodeBlockComponent
      v-else-if="question.media === 'code' && question.resource"
      :code="question.resource"
    />
    <div
      v-for="(option, i) in question.options"
      :key="option.key"
      class="an-opt"
      :class="{ ok: option.right, no: slipped(i) }"
    >
      <AnswerKey :at="[i]" />
      <b><AnswerText :text="option.text" :media="question.optionsMedia" /></b>
      <span v-if="option.right" class="an-mark"
        ><Check aria-label="Right answer"
      /></span>
      <span v-else-if="slipped(i)" class="an-mark no"
        ><X aria-label="Wrong answer"
      /></span>
      <span v-if="yours?.at.includes(i)" class="pq-chip sun">You</span>
      <span v-if="counted" class="an-n pq-num"
        ><Users aria-label="Players who chose this:" />{{
          question.counts[i]
        }}</span
      >
    </div>
  </div>
</template>

<script setup>
import { Check, Users, X } from "lucide-vue-next";
import CodeBlockComponent from "@/components/CodeBlockComponent.vue";
import AnswerKey from "./AnswerKey.vue";
import AnswerText from "./AnswerText.vue";

/* A question written out: its words, its picture or code, and every answer. */
const props = defineProps({
  question: { type: Object, required: true },
  /* shown on a wide window too, where the stage normally carries the question */
  listed: { type: Boolean, default: false },
  /* how many players chose each answer */
  counted: { type: Boolean, default: false },
  /* what the reader themself chose */
  yours: { type: Object, default: null },
});
const slipped = (i) =>
  !props.question.survey &&
  !props.question.options[i].right &&
  !!props.yours?.at.includes(i);
</script>
