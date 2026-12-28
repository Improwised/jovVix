<template>
  <!-- After the show: six studio screens stay lit on the stage, one per feature. The section
       is pinned while it scrolls; each scroll step lights the next screen. -->
  <section
    data-stage-section
    class="h-[300vh] [@media(max-height:520px)]:h-auto"
  >
    <div
      ref="pin"
      class="sticky top-0 flex h-screen items-center max-[980px]:h-dvh max-[980px]:items-end max-[980px]:pb-3 [@media(max-height:520px)]:static [@media(max-height:520px)]:h-auto [@media(max-height:520px)]:py-[8vh]"
    >
      <div
        class="stage-wrap grid grid-cols-[minmax(0,1fr)_minmax(0,clamp(560px,40vw,640px))] items-center gap-[clamp(20px,5vw,80px)] max-[980px]:grid-cols-[minmax(0,1fr)]"
      >
        <div class="max-[980px]:hidden" aria-hidden="true"></div>
        <div
          ref="copy"
          class="flex flex-col gap-4 rounded-[14px] border-[2.5px] border-jv-ink bg-jv-white p-[clamp(18px,2.2vw,28px)] shadow-brutal max-[980px]:min-w-0 max-[980px]:gap-2.5 max-[980px]:p-3.5"
        >
          <StageEyebrow class="max-[980px]:text-[.64rem]">
            After the last question
          </StageEyebrow>
          <h2
            class="font-stage-display text-[clamp(1.5rem,2.9vw,2.3rem)] font-bold leading-[1.08] tracking-[-0.02em] text-balance text-jv-ink max-[980px]:text-[1.25rem]"
          >
            The show ends. The data stays.
          </h2>
          <div
            ref="tiles"
            role="group"
            aria-label="What stays after a quiz. Each one lights its screen on the stage."
            class="grid grid-cols-2 gap-2.5 max-[980px]:gap-[7px]"
          >
            <button
              v-for="(feature, k) in features"
              :key="feature.title"
              type="button"
              data-stage-ui
              :aria-pressed="k === active"
              class="flex cursor-pointer items-start gap-[11px] rounded-xl border-2 border-jv-ink p-[11px] text-left text-jv-ink [transition:background-color_.2s,transform_.15s,box-shadow_.15s] max-[980px]:items-center max-[980px]:gap-2 max-[980px]:px-2 max-[980px]:py-[7px]"
              :class="
                k === active
                  ? '-translate-x-0.5 -translate-y-0.5 bg-jv-yellow-soft shadow-brutal'
                  : 'bg-jv-white'
              "
              @click="pick(k)"
              @mouseenter="pick(k)"
              @focus="pick(k)"
            >
              <span
                class="grid size-9 flex-none place-items-center rounded-[10px] border-2 border-jv-ink text-[1.02rem] transition-colors duration-200 max-[980px]:size-7 max-[980px]:rounded-lg max-[980px]:text-[.86rem]"
                :class="k === active ? 'bg-jv-yellow' : 'bg-jv-white'"
              >
                <StageIcon :name="feature.icon" />
              </span>
              <span>
                <b
                  class="mb-0.5 block text-[.93rem] font-bold leading-[1.25] max-[980px]:m-0 max-[980px]:text-[.8rem]"
                  >{{ feature.title }}</b
                >
                <span
                  class="block text-[.82rem] leading-[1.35] text-jv-muted max-[980px]:hidden"
                  >{{ feature.note }}</span
                >
              </span>
            </button>
          </div>
          <p
            aria-live="polite"
            class="flex min-h-[2.9em] items-center rounded-xl bg-jv-ink px-3.5 py-2.5 text-left text-[.88rem] font-semibold text-jv-canvas max-[980px]:min-h-[3.4em] max-[980px]:px-3 max-[980px]:py-2 max-[980px]:text-[.8rem]"
          >
            {{ features[active].caption }}
          </p>
          <div class="flex flex-wrap items-center gap-3 max-[980px]:hidden">
            <!-- <StageButton to="/admin/reports">See a sample report</StageButton> -->
            <span class="text-[.82rem] text-jv-muted">
              Scroll to walk the screens, or pick one.
            </span>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from "vue";
// import StageButton from "@/components/landing/stage/StageButton.vue";
import StageEyebrow from "@/components/landing/stage/StageEyebrow.vue";
import StageIcon from "@/components/landing/stage/StageIcon.vue";
import { useStage } from "@/composables/useStage";

const features = [
  {
    icon: "chart",
    title: "Reports dashboard",
    note: "Every session with participants, accuracy and timing.",
    caption:
      "Every session lands here: who played, how they scored, how long they took.",
  },
  {
    icon: "users",
    title: "Per-player analysis",
    note: "Open any participant to see each response.",
    caption: "Open one player and read every answer they gave.",
  },
  {
    icon: "grid",
    title: "Combined reports",
    note: "Merge sessions of one quiz into one leaderboard.",
    caption: "Two nights of the same quiz, merged into one leaderboard.",
  },
  {
    icon: "file",
    title: "PDF export",
    note: "Hand the recap to a teacher, a client or HR.",
    caption: "One click turns the report into a PDF you can hand over.",
  },
  {
    icon: "share",
    title: "Share with permissions",
    note: "Invite co-hosts by email, each with a role.",
    caption: "Send it to co-hosts, each with their own level of access.",
  },
  {
    icon: "room",
    title: "Multi-quiz rooms",
    note: "Quiz after quiz under one code, scores carried.",
    caption: "One room, several quizzes, one running total.",
  },
];

const stage = useStage();
const pin = ref(null);
const copy = ref(null);
const tiles = ref(null);
const active = ref(0);

// Plain state for the scroll path: it runs every frame and must not be reactive.
let lock = 0;
let pinned = false;
let step = -1;
let timer = 0;

const show = (k, byUser) => {
  if (byUser) lock = Date.now();
  if (active.value === k && stage.dataK === k) return;
  active.value = k;
  stage.dataK = k;
};
const pick = (k) => show(k, true);

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

/* Called by the page with the scroll progress. This is section 5 of the page: scrolling
   through its pin steps the six screens, then the camera moves on. */
const onProgress = (f) => {
  if (!pin.value) return;
  pinned = getComputedStyle(pin.value).position === "sticky";
  if (pinned && f > 4.4 && f < 6) {
    // How far down the view the stage should centre the screen, measured from the card.
    const top = copy.value.getBoundingClientRect().top;
    stage.dataC =
      (84 + clamp(top, 200, window.innerHeight)) / 2 / window.innerHeight;
  }
  if (pinned && f >= 5 && f < 6) {
    // The pin lasts two of the section's three screens.
    const next = Math.floor(clamp((f - 5) / 0.64, 0, 0.999) * 6);
    if (next !== step) {
      step = next;
      show(next);
    }
  } else if (f < 5) {
    step = -1;
  }
};

defineExpose({ onProgress });

onMounted(() => {
  stage.dataK = active.value;
  // Where the section cannot pin (very short windows) the screens take turns by
  // themselves while it is on screen.
  timer = setInterval(() => {
    if (pinned || Date.now() - lock < 7000 || !tiles.value) return;
    const box = tiles.value.getBoundingClientRect();
    if (box.bottom > 80 && box.top < window.innerHeight - 80) {
      show((active.value + 1) % 6);
    }
  }, 3200);
});

onBeforeUnmount(() => {
  clearInterval(timer);
});
</script>
