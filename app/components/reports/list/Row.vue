<template>
  <div class="rl-r rl-g" :class="[quiz ? 'q' : 'r', { cur: current }]">
    <div class="rl-name">
      <a :href="href" class="rpt-link" @click="open"
        ><b :title="name">{{ name }}</b></a
      >
      <span v-if="report.description?.String" class="rp-note">{{
        report.description.String
      }}</span>
      <span v-if="report.sessions > 1" class="rpt-combs">
        <button
          type="button"
          class="rpt-comb"
          :aria-describedby="`combine-tip-${report.id}`"
          @click="$emit('combine')"
        >
          <Layers aria-hidden="true" />Combine {{ report.sessions }} sessions
        </button>
        <span :id="`combine-tip-${report.id}`" role="tooltip" class="rpt-tip"
          >Combine results from multiple sessions of this quiz into one
          leaderboard.</span
        >
      </span>
    </div>
    <DeskWhen :value="report.started" label="Started at" />
    <DeskWhen
      :value="report.finished"
      label="Ended at"
      :none="report.ended === false ? 'In progress' : '—'"
    />
    <span class="ctr" data-l="Participants"
      ><b class="rp-num">{{ report.participants }}</b></span
    >
    <template v-if="quiz">
      <span class="ctr" data-l="Questions"
        ><b class="rp-num">{{ report.questions }}</b></span
      >
      <DeskAccuracy :percent="report.accuracy ?? NaN" />
    </template>
    <template v-else>
      <span class="ctr" data-l="Completed quizzes"
        ><b class="rp-num">{{ report.rounds }}</b></span
      >
      <span data-l="Status"
        ><span class="rp-chip" :class="{ mint: !report.ended }">{{
          report.ended ? "Ended" : "Open"
        }}</span></span
      >
    </template>
    <span class="rpt-go"><ChevronRight aria-hidden="true" /></span>
  </div>
</template>

<script setup>
import { ChevronRight, Layers } from "lucide-vue-next";
import DeskAccuracy from "@/components/reports/desk/Accuracy.vue";
import DeskWhen from "@/components/reports/desk/When.vue";

/* One report of the list: a quiz that was hosted, or a room. */
defineProps({
  report: { type: Object, required: true },
  quiz: { type: Boolean, default: true },
  name: { type: String, required: true },
  href: { type: String, required: true },
  current: { type: Boolean, default: false },
});
const emit = defineEmits(["open", "combine"]);
const open = (event) => {
  // A new tab or window is the browser's to open.
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  emit("open");
};
</script>
