<template>
  <!-- The quiz can be held between questions, while the answer and the ranks are up. -->
  <StageButton
    variant="ghost"
    size="sm"
    :aria-pressed="paused"
    :aria-label="compact ? (paused ? 'Resume quiz' : 'Pause quiz') : null"
    :disabled="!canPause"
    :title="
      canPause
        ? compact
          ? paused
            ? 'Resume'
            : 'Pause'
          : ''
        : 'The quiz can be paused between questions, once the answer is shown'
    "
    @click="$emit('pause')"
  >
    <Play v-if="paused" :stroke-width="2.4" />
    <Pause v-else :stroke-width="2.4" />
    <span :class="{ 'pq-ctl-word': compact }">
      {{ paused ? "Resume" : "Pause" }}
    </span>
  </StageButton>
  <StageButton
    variant="ghost"
    size="sm"
    :disabled="terminating"
    aria-label="End quiz for all players"
    @click="$emit('end')"
  >
    {{ terminating ? "Ending..." : "End quiz" }}
  </StageButton>
  <StageButton
    variant="ghost"
    size="sm"
    :title="isFullscreen ? 'Leave full screen' : 'Full screen'"
    :aria-label="isFullscreen ? 'Leave full screen' : 'Full screen'"
    @click="toggleFullscreen"
  >
    <Minimize v-if="isFullscreen" :stroke-width="2.4" />
    <Maximize v-else :stroke-width="2.4" />
  </StageButton>
</template>

<script setup>
import { useFullscreen } from "@vueuse/core";
import { Maximize, Minimize, Pause, Play } from "lucide-vue-next";
import StageButton from "@/components/landing/stage/StageButton.vue";

/* What the host can do to the game itself: hold it, end it, fill the screen. One set of
   buttons for both places it lives: the host's panel beside a question, and the bottom bar of
   the rank board, where the panel steps aside so the board has the whole room. */
const props = defineProps({
  phase: { type: String, default: "ask" },
  paused: { type: Boolean, default: false },
  terminating: { type: Boolean, default: false },
  /* in the bottom bar, on a narrow screen, Pause keeps its icon and drops its word */
  compact: { type: Boolean, default: false },
});
defineEmits(["pause", "end"]);

const canPause = computed(() => ["reveal", "board"].includes(props.phase));
const { isFullscreen, toggle: toggleFullscreen } = useFullscreen();
</script>
