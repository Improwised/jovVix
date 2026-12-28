<template>
  <!-- How latecomers get in -->
  <div class="pq-glass pq-join">
    <span class="pq-k">Join at</span>
    <b class="truncate">{{ displayUrl }}</b>
    <div class="pq-joinrow">
      <div class="flex flex-col gap-1">
        <span class="pq-k">Code</span>
        <span class="pq-joincode">{{ spacedCode }}</span>
      </div>
      <div v-if="code" class="pq-qr" aria-label="Join QR code">
        <QrCode :scan-u-r-l="joinUrl" :quiz-code="String(code)" :size="72" />
      </div>
    </div>
  </div>

  <!-- How the room is doing on this question -->
  <div v-if="phase !== 'board'" class="pq-glass">
    <span class="pq-k">Answered</span>
    <div class="pq-big pq-num">
      {{ Math.min(answered, total) }}<small> / {{ total }}</small>
    </div>
    <span
      class="pq-meter"
      :style="{
        '--w': (total ? (Math.min(answered, total) / total) * 100 : 0) + '%',
      }"
      ><i></i
    ></span>
    <span class="pq-note pq-ansnote" aria-live="polite">{{
      answeredNote
    }}</span>
  </div>

  <div v-if="leaders.length" class="pq-glass pq-top3">
    <span class="pq-k">Leading now</span>
    <div v-for="(row, index) in leaders" :key="row.key" class="pq-t3">
      <span class="pq-rk">{{ index + 1 }}</span>
      <StageAvatar :color="row.color" />
      <b>{{ row.name }}</b>
      <span class="pq-num">{{ row.score.toLocaleString() }}</span>
    </div>
  </div>

  <div class="pq-glass pq-ctl">
    <span class="pq-k">Host controls</span>
    <StageButton
      v-if="asking"
      size="sm"
      :disabled="busy"
      title="Press Enter to reveal"
      @click="$emit('reveal')"
    >
      Reveal answer now
    </StageButton>
    <StageButton
      v-else
      size="sm"
      :disabled="busy || phase === 'count'"
      :title="`Press Enter for ${last ? 'the final results' : 'the next question'}`"
      @click="$emit('next')"
    >
      <Trophy v-if="last" :stroke-width="2.4" />
      {{ last ? "Final results" : "Next question" }}
      <ArrowRight v-if="!last" :stroke-width="2.4" />
    </StageButton>
    <div class="pq-ctlrow">
      <QuizPlayHostControls
        :phase="phase"
        :paused="paused"
        :terminating="terminating"
        @pause="$emit('pause')"
        @end="$emit('end')"
      />
    </div>
    <span class="pq-note">
      <kbd>Enter</kbd> {{ asking ? "reveals the answer" : "moves on" }}
    </span>
  </div>
</template>

<script setup>
import { ArrowRight, Trophy } from "lucide-vue-next";
import StageAvatar from "@/components/landing/stage/StageAvatar.vue";
import StageButton from "@/components/landing/stage/StageButton.vue";

/* The host's panel during a game: the way in for latecomers, how many have answered, who
   leads, and the controls. It sits in the frame's side slot (QuizPlayHud). */
const props = defineProps({
  code: { type: [String, Number], default: "" },
  phase: { type: String, default: "ask" },
  answered: { type: Number, default: 0 },
  total: { type: Number, default: 0 },
  leaders: { type: Array, default: () => [] },
  last: { type: Boolean, default: false },
  paused: { type: Boolean, default: false },
  busy: { type: Boolean, default: false },
  terminating: { type: Boolean, default: false },
});
defineEmits(["reveal", "next", "pause", "end"]);

const { baseUrl } = useRuntimeConfig().public;
const joinUrl = computed(() => `${baseUrl}/join`);
const displayUrl = computed(() => joinUrl.value.replace(/^https?:\/\//, ""));
const spacedCode = computed(() => {
  const text = String(props.code || "");
  return text.length === 6 ? `${text.slice(0, 3)} ${text.slice(3)}` : text;
});

const asking = computed(() => ["ask", "locked"].includes(props.phase));
const answeredNote = computed(() => {
  const done = Math.min(props.answered, props.total);
  if (props.phase === "reveal") return "Answers are closed.";
  if (props.phase === "count") return "The question is on its way.";
  if (props.total && done >= props.total) return "Everyone has answered.";
  if (done) return `Still thinking: ${props.total - done}`;
  return "Waiting for the first answer.";
});
</script>
