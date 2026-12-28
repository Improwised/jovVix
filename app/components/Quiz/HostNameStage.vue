<template>
  <!-- A guest says who they are before the room opens. It is the lobby one step early: the
       same studio, the seats still empty, and the same wall screen. The wall asks the question
       and spells the name out as it is typed; the page only adds the bar that takes it, where
       the lobby's own bar stands a moment later. Without the wall (no WebGL) the form carries
       the question itself. -->
  <main class="min-h-dvh" :aria-busy="submitting">
    <StageButton
      to="/quizzes"
      variant="ghost"
      size="sm"
      class="fixed left-3.5 top-3.5 z-30"
    >
      <ArrowLeft class="size-[1.15em]" :stroke-width="2.2" />
      Quizzes
    </StageButton>
    <div
      class="host-name-entry fixed inset-x-4 z-30 mx-auto"
      :class="
        onWall
          ? 'host-name-entry--wall max-w-[820px]'
          : 'top-1/2 max-w-[460px] -translate-y-1/2'
      "
    >
      <StageNameEntry
        :layout="onWall && roomy ? 'bar' : 'card'"
        :heading="heading"
        :hide-heading="onWall"
        :lede="
          onWall
            ? ''
            : solo
              ? 'Your score is saved under this name.'
              : 'Players see this name in the lobby and on the leaderboard.'
        "
        :submit-label="solo ? 'Play solo' : 'Open the lobby'"
        :busy-label="solo ? 'Starting…' : 'Opening the room…'"
        :submitting="submitting"
        :initial-name="initialName"
        :initial-avatar="initialAvatar"
        @typing="name = $event"
        @submit="emit('submit', $event)"
      />
    </div>
  </main>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { ArrowLeft } from "lucide-vue-next";
import StageButton from "@/components/landing/stage/StageButton.vue";
import StageNameEntry from "@/components/landing/stage/StageNameEntry.vue";
import { useStage, useStageUi } from "@/composables/useStage";

const props = defineProps({
  solo: { type: Boolean, default: false },
  submitting: { type: Boolean, default: false },
  quizTitle: { type: String, default: "" },
  // A returning guest who has to agree again opens the form with their own name and face.
  initialName: { type: String, default: "" },
  initialAvatar: { type: String, default: "" },
});
const emit = defineEmits(["submit"]);

const stage = useStage();
const stageUi = useStageUi();
// With the wall the question is up there; without it the form asks.
const onWall = computed(() => !stageUi.value.noGl);
// One row needs a wide window; a narrow one stacks the same form. A tall window sees only
// the middle of the wall, so the wall sets its picture smaller there.
const roomy = ref(true);
const tall = ref(false);
let roomyQuery = null;
let tallQuery = null;
const onWindowChange = () => {
  roomy.value = !roomyQuery || roomyQuery.matches;
  tall.value = !!tallQuery && tallQuery.matches;
};

const heading = computed(() =>
  props.solo ? "Who is playing?" : "Who is hosting?"
);
const name = ref("");

// What the wall says. Nobody is in the room yet, so the seats stay empty, as they are when
// the lobby opens.
const ask = () => {
  if (!onWall.value) return;
  stage.board({
    go: false,
    ask: {
      heading: heading.value,
      busyHeading: props.solo ? "Getting your quiz ready" : "Opening the room",
      label: "YOUR NAME",
      name: name.value,
      note: props.quizTitle ? `Up next: ${props.quizTitle}` : "",
      busy: props.submitting,
      narrow: tall.value,
    },
  });
};
watch(
  [name, heading, onWall, tall, () => props.submitting, () => props.quizTitle],
  () => stage.whenReady(ask)
);

onMounted(() => {
  roomyQuery = window.matchMedia("(min-width: 760px)");
  tallQuery = window.matchMedia("(max-aspect-ratio: 13/10)");
  roomyQuery.addEventListener("change", onWindowChange);
  tallQuery.addEventListener("change", onWindowChange);
  onWindowChange();
  stage.roster = [];
  stage.players = 0;
  stage.whenReady(ask);
});
onBeforeUnmount(() => {
  roomyQuery?.removeEventListener("change", onWindowChange);
  tallQuery?.removeEventListener("change", onWindowChange);
});
</script>

<style scoped>
/* On a wide window the bar stands where the lobby's bar will. On a narrow one it goes to the
   top, so the keyboard does not cover it and the wall stays in view under it. */
.host-name-entry--wall {
  top: 64px;
}

@media (min-width: 760px) {
  .host-name-entry--wall {
    top: auto;
    bottom: 24px;
  }
}

.host-name-entry {
  animation: host-name-in 0.45s cubic-bezier(0.2, 0.9, 0.2, 1) 0.35s backwards;
}

@keyframes host-name-in {
  from {
    opacity: 0;
    translate: 0 18px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .host-name-entry {
    animation: none;
  }
}
</style>
