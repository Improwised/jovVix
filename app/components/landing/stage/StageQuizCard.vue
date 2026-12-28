<template>
  <article
    ref="card"
    class="relative flex flex-col rounded-[14px] border-[2.5px] border-jv-ink bg-jv-white shadow-brutal before:absolute before:left-1/2 before:top-[-11px] before:z-[2] before:-ml-[27px] before:h-5 before:w-[54px] before:-rotate-3 before:bg-jv-salmon before:opacity-[.92] before:content-['']"
    :class="{ 'stage-tilt': !flat }"
    @pointermove="tilt"
    @pointerleave="level"
  >
    <div
      class="stage-cover relative grid aspect-[16/10] place-items-center overflow-hidden rounded-t-[11px] border-b-[2.5px] border-jv-ink"
      :style="{ background: color }"
    >
      <span
        class="absolute left-2.5 top-2.5 z-[1] inline-flex items-center whitespace-nowrap rounded-full border-[1.5px] border-jv-ink bg-jv-white px-[.75em] py-[.5em] text-[.74rem] font-semibold leading-none text-jv-ink"
      >
        {{ category }}
      </span>
      <img
        v-if="image && !imageFailed"
        :src="image"
        :alt="title"
        loading="lazy"
        decoding="async"
        class="absolute inset-0 size-full object-cover"
        @error="imageFailed = true"
      />
      <b
        v-else
        class="font-stage-display text-[clamp(2.2rem,4vw,3rem)] font-extrabold leading-none tracking-[-.06em] text-jv-ink [transform:translateZ(40px)_rotate(-6deg)]"
        aria-hidden="true"
      >
        {{ monogram }}
      </b>
    </div>
    <div class="flex flex-1 flex-col gap-3 p-3.5">
      <h3
        class="font-stage-display text-[1.05rem] font-semibold leading-[1.08] tracking-[-0.01em] text-balance text-jv-ink"
      >
        {{ title }}
      </h3>
      <span class="text-[.82rem] text-jv-muted">
        {{ questions }} question{{ questions === 1 ? "" : "s" }}
      </span>
      <div class="mt-auto flex items-center gap-3">
        <StageButton
          variant="coral"
          size="sm"
          class="flex-1"
          :disabled="busy"
          @click="$emit('play-solo')"
        >
          Play solo
        </StageButton>
        <StageButton
          size="sm"
          class="flex-1"
          :disabled="busy"
          @click="$emit('host-live')"
        >
          {{ starting ? "Starting..." : "Host live" }}
        </StageButton>
      </div>
    </div>
  </article>
</template>

<script setup>
import { computed, ref } from "vue";
import StageButton from "@/components/landing/stage/StageButton.vue";

const props = defineProps({
  title: { type: String, required: true },
  category: { type: String, default: "Other" },
  color: { type: String, default: "#f1f5f9" },
  questions: { type: Number, default: 0 },
  // A real cover image when the quiz has one; otherwise the monogram is drawn.
  image: { type: String, default: "" },
  starting: { type: Boolean, default: false },
  busy: { type: Boolean, default: false },
  // A card that something else moves (the wheel, the library wall) does not lean by itself.
  flat: { type: Boolean, default: false },
});

defineEmits(["play-solo", "host-live"]);

const imageFailed = ref(false);

// Two letters, as on the design's cards: "Mythology & Fine Arts" -> MF, "TMKOC" -> TM
const monogram = computed(() => {
  const words = props.title.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const letters =
    words.length > 1 ? words[0][0] + words[1][0] : (words[0] || "").slice(0, 2);
  return letters.toUpperCase();
});

// The card leans toward the pointer, like a card held in the hand.
const card = ref(null);
const tilt = (event) => {
  if (props.flat || event.pointerType === "touch") return;
  const box = card.value.getBoundingClientRect();
  const ry = ((event.clientX - box.left) / box.width - 0.5) * 16;
  const rx = (0.5 - (event.clientY - box.top) / box.height) * 14;
  card.value.style.setProperty("--ry", `${ry}deg`);
  card.value.style.setProperty("--rx", `${rx}deg`);
};
const level = () => {
  card.value.style.removeProperty("--rx");
  card.value.style.removeProperty("--ry");
};
</script>

<style scoped>
.stage-tilt {
  transform: perspective(900px) rotateX(var(--rx, 0deg))
    rotateY(var(--ry, 0deg)) translateZ(0);
  transition: transform 0.18s ease-out;
  transform-style: preserve-3d;
  will-change: transform;
}

.stage-cover::after {
  content: "";
  position: absolute;
  inset: 0;
  background: radial-gradient(rgba(45, 45, 45, 0.22) 1px, transparent 1.4px) 0
    0 / 14px 14px;
}

@media (prefers-reduced-motion: reduce) {
  .stage-tilt {
    transform: none;
  }
}
</style>
