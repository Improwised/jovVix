<template>
  <div
    role="alert"
    class="flex w-full flex-col gap-2.5 rounded-xl border-2 border-jv-ink bg-jv-white p-3.5"
  >
    <span class="text-[.82rem] font-semibold text-jv-ink">{{ error }}</span>
    <label
      :for="inputId"
      class="text-[.74rem] font-bold uppercase leading-[1.2] tracking-[.08em] text-jv-ink"
    >
      Your quiz name
    </label>
    <input
      :id="inputId"
      :value="modelValue"
      maxlength="12"
      autocomplete="off"
      class="w-full min-w-0 rounded-[10px] border-2 border-jv-ink bg-jv-white px-[.9em] py-[.75em] text-jv-ink focus-visible:outline-[3px] focus-visible:outline-offset-[3px] focus-visible:outline-jv-ink"
      @input="emit('update:modelValue', $event.target.value)"
      @keydown.enter.prevent.stop="retry"
    />
    <div
      v-if="suggestions.length"
      class="flex flex-wrap items-center gap-2 text-[.82rem]"
    >
      <span class="font-semibold">Try:</span>
      <button
        v-for="suggestion in suggestions"
        :key="suggestion"
        type="button"
        class="cursor-pointer rounded-full border-[1.5px] border-jv-ink bg-jv-white px-[.75em] py-[.5em] text-[.74rem] font-semibold leading-none text-jv-ink hover:bg-jv-yellow-soft"
        @click="emit('update:modelValue', suggestion)"
      >
        {{ suggestion }}
      </button>
    </div>
    <div class="flex flex-wrap items-center gap-2.5">
      <StageButton
        size="sm"
        type="button"
        :disabled="pending || !modelValue.trim()"
        @click="retry"
      >
        Play with this name
      </StageButton>
      <StageButton
        variant="ghost"
        size="sm"
        type="button"
        @click="emit('cancel')"
      >
        Cancel
      </StageButton>
    </div>
  </div>
</template>

<script setup>
import { useId } from "vue";
import StageButton from "@/components/landing/stage/StageButton.vue";

// The host wants to play too, but the name is taken in this room: pick another one.
// `v-model` is the name being typed.
const props = defineProps({
  modelValue: { type: String, default: "" },
  // What the room said about the name.
  error: { type: String, default: "" },
  // Free names the room offers instead.
  suggestions: { type: Array, default: () => [] },
  // True while the room is answering.
  pending: { type: Boolean, default: false },
});
const emit = defineEmits(["update:modelValue", "retry", "cancel"]);

const inputId = useId();
const retry = () => {
  if (props.pending || !props.modelValue.trim()) return;
  emit("retry", props.modelValue);
};
</script>
