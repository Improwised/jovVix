<script setup>
import { useRoom } from "~~/composables/useRoom";

/* Keeps a player with their room while the winners' ceremony has the whole screen. The
   results bar (RoomPanel) does this on the results sheet, but it is not there during the
   ceremony: without this, a player still at the podium is left behind when the host starts
   the next quiz. It shows nothing until there is somewhere to go. */
const props = defineProps({
  participantId: { type: String, required: true },
});
const { movingToQuiz } = useRoom({ participantId: props.participantId });
</script>

<template>
  <div
    class="pointer-events-none fixed inset-x-4 top-[84px] z-40 flex justify-center"
    role="status"
    aria-live="polite"
  >
    <p
      v-if="movingToQuiz"
      class="rounded-[14px] border-[2.5px] border-jv-ink bg-jv-white px-4 py-2.5 text-center font-stage text-[.95rem] font-semibold text-jv-ink shadow-brutal"
    >
      The host selected {{ movingToQuiz }}. Moving to the lobby…
    </p>
  </div>
</template>
