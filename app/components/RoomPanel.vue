<script setup>
import StageButton from "@/components/landing/stage/StageButton.vue";
import { ArrowRight, Flag, LogOut } from "lucide-vue-next";
import { useRoom } from "~~/composables/useRoom";

/* The room's controls in the results bar: the way back to the room, leaving it, ending it.
   The room itself, between two quizzes, is its own page (QuizRoomLobby). Both keep in step
   with the server through useRoom. */
const props = defineProps({
  sessionId: { type: String, default: "" },
  participantId: { type: String, default: "" },
});
const emit = defineEmits(["room-state", "room-id", "room-host"]);
const {
  room,
  error,
  busy,
  movingToQuiz,
  leave,
  closeConfirmOpen,
  close,
  confirmClose,
} = useRoom({
  sessionId: props.sessionId,
  participantId: props.participantId,
  onState: (phase) => emit("room-state", phase),
  onId: (id) => emit("room-id", id),
  onHost: (isHost) => emit("room-host", isHost),
});
</script>
<template>
  <div
    v-if="room || error || $slots.actions"
    class="flex flex-wrap items-center justify-between gap-3"
  >
    <UtilsConfirmModal
      v-if="closeConfirmOpen"
      modal-title="End this room?"
      modal-message="This will end the room for everyone and disable its join code. Completed quiz results will remain available."
      model-positive-message="End room"
      @confirm-message="confirmClose"
    />
    <p v-if="error" role="alert" class="text-sm font-bold text-jv-muted">
      {{ error }}
    </p>
    <p
      v-if="movingToQuiz"
      role="status"
      aria-live="polite"
      class="text-sm font-bold text-jv-muted"
    >
      The host selected {{ movingToQuiz }}. Moving to the lobby…
    </p>
    <p
      v-else-if="room?.phase === 'closed'"
      role="status"
      class="text-sm font-bold text-jv-muted"
    >
      This room has ended. You can join another quiz.
    </p>
    <p
      v-else-if="room && !room.is_host"
      class="text-sm font-bold text-jv-muted"
      role="status"
    >
      {{
        room.host_online
          ? "Waiting for the host to choose the next quiz"
          : "Waiting for the host to return"
      }}
      <span
        v-if="room.host_online"
        class="waiting-dots ml-1 inline-flex gap-1"
        aria-hidden="true"
        ><i></i><i></i><i></i
      ></span>
    </p>
    <!-- The room's own controls live here, in the results bar, in the stage's buttons: the way
         back to the room first, the page's own actions, and ending the room last. -->
    <div
      class="ml-auto flex w-full min-w-0 max-w-full flex-wrap items-center justify-center gap-2.5 sm:w-auto sm:justify-end"
    >
      <StageButton
        v-if="room && room.phase !== 'closed' && room.is_host"
        variant="mint"
        size="sm"
        :to="`/room/${room.id}`"
        aria-label="Return to the room to choose the next quiz"
      >
        Return to room<ArrowRight :stroke-width="2.4" />
      </StageButton>
      <StageButton
        v-if="room && room.phase !== 'closed' && !room.is_host"
        variant="ghost"
        size="sm"
        type="button"
        :disabled="busy"
        @click="leave"
      >
        <LogOut :stroke-width="2.4" />Leave room
      </StageButton>
      <slot name="actions" />
      <StageButton
        v-if="room && room.phase !== 'closed' && room.is_host"
        variant="ghost"
        size="sm"
        type="button"
        :disabled="busy"
        @click="close"
      >
        <Flag :stroke-width="2.4" />End room
      </StageButton>
    </div>
  </div>
</template>
<style scoped>
.waiting-dots i {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: currentColor;
  animation: waiting-dot 1.2s infinite ease-in-out;
}
.waiting-dots i:nth-child(2) {
  animation-delay: 0.15s;
}
.waiting-dots i:nth-child(3) {
  animation-delay: 0.3s;
}
@keyframes waiting-dot {
  0%,
  60%,
  100% {
    opacity: 0.25;
    transform: translateY(0);
  }
  30% {
    opacity: 1;
    transform: translateY(-3px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .waiting-dots i {
    animation: none;
  }
}
</style>
