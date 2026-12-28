<script setup lang="js">
/* The app's one "are you sure?" dialog, in the stage's own material: a solid white card with the
   ink line and the hard shadow, the question in the display face, and the stage's buttons. The
   answer that goes ahead is on the right; the way out is beside it, on Esc and on the backdrop. */
import StageButton from "@/components/landing/stage/StageButton.vue";
import { useDialogFocus } from "@/composables/useDialogFocus";

const props = defineProps({
  modalTitle: {
    type: String,
    default: "This is a modal Title",
    required: true,
  },
  modalMessage: {
    type: String,
    default: "Hello this is a modal message",
    required: true,
  },
  modelPositiveMessage: {
    type: String,
    default: "Save",
    required: false,
  },
  modelNegativeMessage: {
    type: String,
    default: "Cancel",
    required: false,
  },
});

const emits = defineEmits(["confirmMessage"]);

const isSent = ref(false);
const visible = ref(false);
const card = ref(null);
useDialogFocus(card, visible);

const handleClose = (confirm) => {
  if (isSent.value) return;
  isSent.value = true;
  visible.value = false;
  emits("confirmMessage", confirm);
};

const onKeydown = (e) => {
  if (e.key === "Escape") handleClose(false);
};

onMounted(() => {
  visible.value = true;
  if (import.meta.client) {
    document.addEventListener("keydown", onKeydown);
    document.body.style.overflow = "hidden";
  }
});

onUnmounted(() => {
  if (import.meta.client) {
    document.removeEventListener("keydown", onKeydown);
    document.body.style.overflow = "";
  }
});
</script>

<template>
  <Teleport to="body">
    <Transition name="jv-modal">
      <div
        v-if="visible"
        class="fixed inset-0 z-[1000] flex items-center justify-center px-4 py-6"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="'confirmModalLabel'"
        aria-describedby="confirmModalText"
      >
        <button
          type="button"
          tabindex="-1"
          class="absolute inset-0 cursor-default bg-jv-ink/45"
          aria-label="Close"
          @click="handleClose(false)"
        ></button>

        <div
          ref="card"
          class="jv-modal-card relative z-10 flex w-full max-w-[460px] flex-col gap-3 rounded-[16px] border-[2.5px] border-jv-ink bg-jv-white p-5 shadow-[0_6px_0_var(--jv-ink)] sm:p-6"
        >
          <h2
            id="confirmModalLabel"
            class="font-stage-display text-[1.15rem] font-bold leading-[1.2] tracking-[-0.01em] text-balance text-jv-ink sm:text-[1.3rem]"
          >
            {{ props.modalTitle }}
          </h2>
          <p
            id="confirmModalText"
            class="font-stage text-[.95rem] leading-[1.5] text-jv-muted"
          >
            {{ props.modalMessage }}
          </p>

          <div
            class="mt-2 flex flex-col-reverse items-stretch gap-3 sm:flex-row sm:justify-end"
          >
            <StageButton
              variant="ghost"
              type="button"
              @click="handleClose(false)"
            >
              {{ props.modelNegativeMessage }}
            </StageButton>
            <StageButton
              variant="coral"
              type="button"
              @click="handleClose(true)"
            >
              {{ props.modelPositiveMessage }}
            </StageButton>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.jv-modal-enter-active,
.jv-modal-leave-active {
  transition: opacity 0.18s ease;
}
.jv-modal-enter-active .jv-modal-card,
.jv-modal-leave-active .jv-modal-card {
  transition:
    transform 0.22s cubic-bezier(0.2, 1.3, 0.4, 1),
    opacity 0.18s ease;
}
.jv-modal-enter-from,
.jv-modal-leave-to {
  opacity: 0;
}
.jv-modal-enter-from .jv-modal-card,
.jv-modal-leave-to .jv-modal-card {
  opacity: 0;
  transform: translateY(14px) scale(0.97);
}
@media (prefers-reduced-motion: reduce) {
  .jv-modal-enter-active .jv-modal-card,
  .jv-modal-leave-active .jv-modal-card {
    transition: opacity 0.18s ease;
  }
  .jv-modal-enter-from .jv-modal-card,
  .jv-modal-leave-to .jv-modal-card {
    transform: none;
  }
}
</style>
