<template>
  <section
    class="flex flex-col gap-3.5 rounded-[14px] border-[2.5px] border-jv-ink bg-jv-white p-[clamp(18px,2.4vw,28px)] shadow-brutal"
    aria-labelledby="stage-participants-title"
  >
    <div class="flex flex-wrap items-center justify-between gap-3.5">
      <h2
        id="stage-participants-title"
        class="font-stage-display text-[1.3rem] font-semibold leading-[1.08] tracking-[-0.01em] text-jv-ink"
      >
        <StageIcon name="users" class="inline-block align-baseline" />
        Participants
      </h2>
      <span
        class="inline-flex items-center whitespace-nowrap rounded-full border-[1.5px] border-jv-ink bg-jv-yellow px-[.75em] py-[.5em] font-stage-display text-[.74rem] font-semibold tabular-nums leading-none text-jv-ink"
        aria-label="Players in the room"
      >
        {{ total }}
      </span>
    </div>
    <ul
      class="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-2.5 p-0"
      aria-live="polite"
    >
      <li v-if="!players.length" class="col-span-full text-jv-muted">
        {{ emptyText }}
      </li>
      <li
        v-for="player in shown"
        :key="player.id"
        class="stage-player relative flex items-center gap-2.5 rounded-xl border-2 border-jv-ink bg-jv-white py-[7px] pl-[7px] pr-3 font-semibold shadow-brutal-sm"
      >
        <StageAvatar :color="player.color" />
        <span class="min-w-0 leading-[1.15] [overflow-wrap:anywhere]">
          {{ player.name }}
        </span>
        <!-- A corner tag, so it never takes room from the name. -->
        <span
          v-if="player.host"
          class="absolute -top-[9px] right-2 rounded-full border-[1.5px] border-jv-ink bg-jv-yellow px-[.6em] py-[.3em] text-[.6rem] font-bold uppercase leading-none tracking-[.08em] text-jv-ink"
        >
          Host
        </span>
      </li>
      <li
        v-if="hidden > 0"
        :key="'more'"
        class="flex min-h-[56px] items-center justify-center rounded-xl border-2 border-dashed border-jv-ink/55 bg-jv-yellow-soft px-3 font-semibold text-jv-ink"
      >
        + {{ hidden }} more
      </li>
    </ul>
  </section>
</template>

<script setup>
import { computed } from "vue";
import StageAvatar from "@/components/landing/stage/StageAvatar.vue";
import StageIcon from "@/components/landing/stage/StageIcon.vue";

// The lobby roster: every player lands as a chip that drops in from above.
const props = defineProps({
  // A list of { id, name, color, host? }.
  players: { type: Array, default: () => [] },
  // The whole room, when it is larger than the list.
  count: { type: Number, default: 0 },
  // A big room shows this many chips and counts the rest.
  max: { type: Number, default: 30 },
  emptyText: { type: String, default: "Waiting for participants..." },
});

const shown = computed(() => props.players.slice(0, props.max));
const total = computed(() => Math.max(props.count, props.players.length));
const hidden = computed(() => total.value - shown.value.length);
</script>

<style scoped>
.stage-player {
  animation: stage-drop 0.5s cubic-bezier(0.2, 1.5, 0.4, 1) both;
}

@keyframes stage-drop {
  from {
    opacity: 0;
    transform: translateY(-26px) scale(0.7);
  }
}

@media (prefers-reduced-motion: reduce) {
  .stage-player {
    animation: none;
  }
}
</style>
