<template>
  <!-- The home page's invitation to play: tonight's picks on a wheel. The cards are real DOM in
       CSS 3D, standing on a ring around a vertical axis, so the text stays sharp and every
       button works. Dragging, the arrows, scrolling the page and "Spin for me" all turn it; left
       alone it settles on the nearest card, and only that card takes clicks. -->
  <section class="py-[9vh]">
    <div class="stage-wrap">
      <div
        class="mb-[30px] flex flex-wrap items-center justify-between gap-3.5"
      >
        <StageHeading
          eyebrow="Tonight's picks"
          title="Spin for tonight's quiz."
        />
        <StageButton to="/quizzes">See the full library</StageButton>
      </div>
      <p
        v-if="error || !picks.length"
        class="rounded-[14px] border-[2.5px] border-jv-ink bg-jv-white p-[clamp(18px,2.4vw,28px)] text-jv-muted shadow-brutal"
      >
        {{
          error
            ? "Tonight's picks could not be loaded."
            : "No public quizzes yet."
        }}
      </p>
    </div>

    <div v-if="!error && picks.length" class="relative overflow-hidden pb-6">
      <div
        ref="wheel"
        class="stage-wheel"
        tabindex="0"
        aria-roledescription="carousel"
        aria-label="Tonight's picks. Use left and right arrow keys to turn the wheel."
        @keydown.left.prevent="step(-1)"
        @keydown.right.prevent="step(1)"
        @pointerdown="grab"
        @pointermove="drag"
        @pointerup="release"
        @pointercancel="release"
      >
        <div ref="ring" class="stage-wheel-ring">
          <div
            v-for="(quiz, index) in slots"
            :key="index"
            class="stage-wheel-slot"
            :data-slot="index"
          >
            <StageQuizCard
              flat
              :title="quiz.title"
              :category="categoryOf(quiz)"
              :color="colorOf(quiz)"
              :questions="quiz.total_questions || 0"
              :image="quiz.has_cover_image ? coverUrl(quiz) : ''"
              :starting="startingQuizId === quiz.id"
              :busy="!!startingQuizId"
              @play-solo="startQuiz(quiz, true)"
              @host-live="startQuiz(quiz)"
            />
          </div>
        </div>
      </div>
      <div class="mb-3 mt-1 flex items-center justify-center gap-3">
        <StageButton
          variant="ghost"
          type="button"
          aria-label="Previous quiz"
          @click="step(-1)"
        >
          <ArrowLeft class="size-[1.15em]" :stroke-width="2.2" />
        </StageButton>
        <StageButton variant="coral" type="button" @click="spin">
          <Zap class="size-[1.15em]" :stroke-width="2.2" />
          Spin for me
        </StageButton>
        <StageButton
          variant="ghost"
          type="button"
          aria-label="Next quiz"
          @click="step(1)"
        >
          <ArrowRight class="size-[1.15em]" :stroke-width="2.2" />
        </StageButton>
      </div>
      <p class="flex justify-center px-4" aria-live="polite">
        <span
          class="rounded-full border-2 border-jv-ink bg-jv-white px-[1em] py-[.5em] text-center text-[.86rem] text-jv-muted"
        >
          <template v-if="spinning">Spinning...</template>
          <template v-else-if="landed">
            The wheel picked <b class="text-jv-ink">{{ landed }}</b
            >. Play it solo or host it live.
          </template>
          <template v-else>
            Drag the wheel, use the arrows, or let it choose.
          </template>
        </span>
      </p>
    </div>
  </section>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from "vue";
import { ArrowLeft, ArrowRight, Zap } from "lucide-vue-next";
import StageButton from "@/components/landing/stage/StageButton.vue";
import StageHeading from "@/components/landing/stage/StageHeading.vue";
import StageQuizCard from "@/components/landing/stage/StageQuizCard.vue";
import { nullableString } from "@/composables/cover_image";
import { usePublicQuizStart } from "@/composables/public_quiz_start";
import { useQuizCover } from "@/composables/quiz_cover";
import { useStage } from "@/composables/useStage";
import { useStageCue } from "@/composables/useStageSound";
import { stageData } from "@/lib/stage/data";

// How many picks the wheel holds, and the fewest cards a ring needs to read as a wheel.
const PICKS = 12;
const FEWEST = 8;

const { apiUrl } = useRuntimeConfig().public;
const { data, error } = await useFetch(`${apiUrl}/quizzes/public`, {
  method: "GET",
  credentials: "include",
  query: { sort: "trending" },
});
const picks = computed(() => (data.value?.data || []).slice(0, PICKS));
// A short list goes round the ring more than once.
const slots = computed(() => {
  const list = picks.value;
  if (!list.length) return [];
  const out = [...list];
  while (out.length < FEWEST) out.push(...list);
  return out.slice(0, Math.max(list.length, FEWEST));
});

const { coverUrl } = useQuizCover();
const { startingQuizId, startQuiz } = usePublicQuizStart();
const categoryOf = (quiz) => nullableString(quiz.category_name) || "Other";
const colorOf = (quiz) =>
  stageData.catColor[categoryOf(quiz)] || stageData.catColor.Other;

const stage = useStage();
const cue = useStageCue();
const wheel = ref(null);
const ring = ref(null);
const spinning = ref(false);
const landed = ref("");

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
// One angle, in degrees. `v` is what a drag or the page's scroll left it with, `target` an
// angle the arrows asked for, `turn` a "Spin for me" in flight.
const W = {
  a: 0,
  v: 0,
  R: 480,
  step: 30,
  target: null,
  turn: null,
  hold: null,
};
let els = [];
let raf = 0;
let still = false;
let lastY = 0;
let front = -1;

const size = () => {
  if (!wheel.value) return;
  const w = wheel.value.clientWidth;
  const cw = clamp(w * 0.2, 170, 236);
  W.R = Math.max(cw * 1.95, Math.min(w * 0.44, 560));
  wheel.value.style.setProperty("--cw", `${cw}px`);
  els.forEach((el, i) => {
    el.style.transform = `rotateY(${i * W.step}deg) translateZ(${W.R}px)`;
  });
};

const step = (dir) => {
  W.turn = null;
  spinning.value = false;
  W.target = Math.round(W.a / W.step + dir) * W.step;
  cue("tick");
};

const land = () => {
  const n = els.length;
  const i = (((Math.round(W.a / W.step) % n) + n) % n) % slots.value.length;
  landed.value = slots.value[i]?.title || "";
  spinning.value = false;
  stage.burst();
  cue("correct");
};

const spin = () => {
  const n = els.length;
  if (!n) return;
  const pick = Math.floor(Math.random() * n);
  const now = Math.round(W.a / W.step);
  const turns = n * 3 + ((((pick - now) % n) + n) % n);
  W.target = null;
  landed.value = "";
  if (still) {
    W.a = (now + turns) * W.step;
    land();
    return;
  }
  spinning.value = true;
  W.turn = {
    from: W.a,
    to: (now + turns) * W.step,
    t0: performance.now(),
    dur: 3000,
  };
};

// Dragging. A press on the front card's own buttons is theirs.
const grab = (event) => {
  if (
    event.target.closest("button,a") &&
    event.target.closest(".stage-wheel-front")
  )
    return;
  W.hold = {
    x: event.clientX,
    a: W.a,
    t: performance.now(),
    lx: event.clientX,
    moved: 0,
  };
  W.turn = null;
  W.target = null;
  spinning.value = false;
  wheel.value.setPointerCapture(event.pointerId);
};
const drag = (event) => {
  const h = W.hold;
  if (!h) return;
  const dx = event.clientX - h.x;
  h.moved = Math.max(h.moved, Math.abs(dx));
  W.a = h.a - (dx / W.R) * 57.3;
  const now = performance.now();
  W.v =
    (((-(event.clientX - h.lx) / W.R) * 57.3) / Math.max(1, now - h.t)) * 16;
  h.lx = event.clientX;
  h.t = now;
};
const release = (event) => {
  const h = W.hold;
  if (!h) return;
  W.hold = null;
  // A tap on a card at the side brings it to the front.
  if (h.moved >= 6) return;
  const slot = document
    .elementFromPoint(event.clientX, event.clientY)
    ?.closest(".stage-wheel-slot");
  if (!slot || slot.classList.contains("stage-wheel-front")) return;
  const n = els.length;
  const cur = Math.round(W.a / W.step);
  let d = (((+slot.dataset.slot - cur) % n) + n) % n;
  if (d > n / 2) d -= n;
  W.v = 0;
  W.target = (cur + d) * W.step;
};

// Scrolling the page past the wheel gives it a push.
const onScroll = () => {
  const y = window.scrollY;
  const box = wheel.value?.getBoundingClientRect();
  if (
    box &&
    !W.hold &&
    !W.turn &&
    W.target == null &&
    box.bottom > 0 &&
    box.top < window.innerHeight
  )
    W.v += clamp((y - lastY) * 0.012, -3, 3);
  lastY = y;
};

const loop = (now) => {
  raf = requestAnimationFrame(loop);
  const dt = Math.min(50, now - loop.last) / 16.67;
  loop.last = now;
  if (W.turn) {
    const u = clamp((now - W.turn.t0) / W.turn.dur, 0, 1);
    W.a = W.turn.from + (W.turn.to - W.turn.from) * (1 - Math.pow(1 - u, 4));
    if (u >= 1) {
      W.turn = null;
      land();
    }
  } else if (!W.hold) {
    if (W.target != null) {
      W.a += (W.target - W.a) * Math.min(1, 0.14 * dt);
      if (Math.abs(W.target - W.a) < 0.05) {
        W.a = W.target;
        W.target = null;
      }
    } else {
      W.a += W.v * dt;
      W.v *= Math.pow(0.94, dt);
      if (Math.abs(W.v) < 0.25) {
        const snap = Math.round(W.a / W.step) * W.step;
        W.a += (snap - W.a) * Math.min(1, 0.12 * dt);
      }
    }
  }
  ring.value.style.transform = `translateZ(${-W.R}px) rotateY(${-W.a}deg)`;
  const n = els.length;
  const f = W.a / W.step;
  let at = -1;
  els.forEach((el, i) => {
    let d = (((i - f) % n) + n) % n;
    if (d > n / 2) d -= n;
    const ad = Math.abs(d) * (W.step / 30);
    el.style.opacity = ad > 3.2 ? 0 : clamp(1.15 - ad * 0.3, 0.2, 1);
    el.style.visibility = ad > 3.2 ? "hidden" : "";
    const isFront = Math.abs(d) < 0.4 && !W.turn;
    if (isFront) at = i;
    el.classList.toggle("stage-wheel-front", isFront);
    // Only the card at the front can be used, with a pointer or with the keyboard.
    el.inert = !isFront;
  });
  if (at !== front && at >= 0 && front >= 0 && (W.turn || W.hold)) cue("tick");
  if (at >= 0) front = at;
};

onMounted(async () => {
  await nextTick();
  if (!wheel.value || !ring.value) return;
  still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  els = [...ring.value.querySelectorAll(".stage-wheel-slot")];
  W.step = 360 / els.length;
  size();
  lastY = window.scrollY;
  window.addEventListener("resize", size, { passive: true });
  window.addEventListener("scroll", onScroll, { passive: true });
  loop.last = performance.now();
  raf = requestAnimationFrame(loop);
});

onBeforeUnmount(() => {
  cancelAnimationFrame(raf);
  window.removeEventListener("resize", size);
  window.removeEventListener("scroll", onScroll);
});
</script>

<style scoped>
.stage-wheel {
  --cw: 230px;
  display: grid;
  place-items: center;
  height: calc(var(--cw) * 1.62 + 90px);
  cursor: grab;
  outline-offset: -6px;
  perspective: 1500px;
  perspective-origin: 50% 38%;
  touch-action: pan-y;
  user-select: none;
}

.stage-wheel:active {
  cursor: grabbing;
}

.stage-wheel-ring {
  position: relative;
  width: var(--cw);
  height: calc(var(--cw) * 1.5);
  transform-style: preserve-3d;
  will-change: transform;
}

.stage-wheel-slot {
  position: absolute;
  inset: 0;
  backface-visibility: hidden;
  transform-style: preserve-3d;
  transition: opacity 0.2s;
}

.stage-wheel-slot :deep(article) {
  height: 100%;
  backface-visibility: hidden;
  pointer-events: none;
  transition:
    translate 0.35s cubic-bezier(0.2, 1.3, 0.3, 1),
    box-shadow 0.3s;
}

.stage-wheel-slot :deep(h3) {
  font-size: 0.92rem;
}

/* the card the wheel has stopped on steps forward, and is the one that can be used */
.stage-wheel-front :deep(article) {
  translate: 0 -14px 46px;
  box-shadow: 8px 10px 0 var(--jv-ink);
  pointer-events: auto;
}

.stage-wheel-slot:not(.stage-wheel-front) :deep([data-stage-ui]) {
  opacity: 0.55;
}
</style>
