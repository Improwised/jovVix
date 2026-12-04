<template>
  <article
    class="relative flex h-full w-full flex-col bg-jv-white p-3 text-left shadow-brutal-sm jv-border-rough transition-transform duration-150 hover:-translate-y-0.5 hover:scale-[1.01] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-jv-coral/40 disabled:cursor-wait disabled:opacity-70"
    :class="tiltClass"
    :aria-label="title"
  >
    <span
      class="absolute left-1/2 top-[-13px] h-4 w-8 -translate-x-1/2 rotate-[-2deg] bg-jv-salmon opacity-90"
      aria-hidden="true"
    ></span>

    <span class="relative block border border-jv-ink/20 bg-jv-slate p-2">
      <span class="block h-[118px] overflow-hidden sm:h-[128px]">
        <QuizCoverImage
          :src="image"
          :fallback="fallback"
          :alt="title"
          :width="240"
          :height="128"
          :eager="eager"
          class="size-full object-cover"
        />
      </span>
      <span
        v-if="starting"
        class="absolute inset-0 grid place-items-center bg-jv-ink/50 text-[13px] font-black uppercase tracking-[0.14em] text-jv-white"
      >
        Starting...
      </span>
    </span>

    <span
      class="mt-3 block flex-1 break-words font-body text-[15px] font-bold leading-tight text-jv-ink sm:text-[16px]"
    >
      {{ title }}
    </span>
    <div
      class="mt-4 grid grid-cols-[repeat(auto-fit,minmax(4.5rem,1fr))] gap-1"
    >
      <QuizModeAction
        label="Play solo"
        :disabled="starting || launchPending"
        @click="$emit('play-solo')"
      />
      <QuizModeAction
        label="Host Live"
        secondary
        :disabled="starting || launchPending"
        @click="$emit('start-quiz')"
      />
    </div>
  </article>
</template>

<script setup>
import QuizCoverImage from "@/components/QuizCoverImage.vue";

defineProps({
  title: {
    type: String,
    required: true,
  },
  image: {
    type: String,
    default: "",
  },
  fallback: {
    type: String,
    default: "",
  },
  tiltClass: {
    type: String,
    default: "",
  },
  starting: {
    type: Boolean,
    default: false,
  },
  launchPending: Boolean,
  eager: {
    type: Boolean,
    default: false,
  },
});

defineEmits(["start-quiz", "play-solo"]);
</script>
