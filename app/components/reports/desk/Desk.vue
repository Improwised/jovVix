<template>
  <div class="rp">
    <header ref="head" class="rp-head">
      <StageButton
        v-if="back"
        :to="back.to"
        variant="ghost"
        size="sm"
        class="rp-back"
        :aria-label="back.name || `Back to ${back.label.toLowerCase()}`"
        ><ArrowLeft aria-hidden="true" /><span>{{
          back.label
        }}</span></StageButton
      >
      <h1 :title="title">{{ title }}</h1>
      <span v-if="note" class="rp-note">{{ note }}</span>
    </header>
    <section ref="sheet" class="rp-sheet" :aria-label="title">
      <div v-if="$slots.bar" class="rpt-bar"><slot name="bar" /></div>
      <div
        ref="list"
        class="rpt-list"
        :aria-busy="busy || undefined"
        v-on="listeners"
      >
        <slot />
        <!-- Terms, Privacy and cookie settings, at the end of what this page scrolls. -->
        <AppFooter class="rp-legal" />
      </div>
      <div v-if="$slots.foot" class="rpt-foot"><slot name="foot" /></div>
    </section>
  </div>
</template>

<script setup>
import { ArrowLeft } from "lucide-vue-next";
import { useEventListener, useResizeObserver } from "@vueuse/core";
import AppFooter from "@/components/common/AppFooter.vue";
import StageButton from "@/components/landing/stage/StageButton.vue";
import { useReportChart } from "@/composables/reportChart";

/* The report of a room, or of several sessions of one quiz: one sheet on the right (below, on a
   phone), and beside it the bar chart on the stage (lib/stage/chart.js), one bar for each quiz.
   Sizes and places are the prototype's. */
const props = defineProps({
  /* the stage's name for the page: "room-report" or "combined" */
  place: { type: String, required: true },
  title: { type: String, required: true },
  note: { type: String, default: "" },
  back: { type: Object, default: null },
  busy: { type: Boolean, default: false },
  /* listeners for the scrolling part (see useDeskRow) */
  listeners: { type: Object, default: () => ({}) },
});

const { tell } = useReportChart(props.place);
const head = ref(null),
  sheet = ref(null),
  list = ref(null);
defineExpose({ list });

/* The chart stands in the middle of the part of the window the page leaves free. Places are read
   from the layout, not from the screen: the header and the sheet slide in, and the camera must
   not follow them. */
const fit = () => {
  if (!head.value || !sheet.value) return;
  const W = window.innerWidth,
    H = window.innerHeight,
    under = head.value.offsetTop + head.value.offsetHeight;
  tell(
    "inset",
    W >= 900
      ? {
          top: under + 8,
          right: W - sheet.value.offsetLeft + 4,
          left: 84,
          bottom: 16,
        }
      : {
          top: under + 4,
          bottom: H - sheet.value.offsetTop + 4,
          left: 0,
          right: 0,
        }
  );
};
useEventListener("resize", fit);
useResizeObserver(head, fit);

useHead({ htmlAttrs: { class: "rp-still" } });
onMounted(fit);
</script>

<style>
@import "@/assets/css/reports.css";
</style>
