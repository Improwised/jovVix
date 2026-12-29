<template>
  <!-- One control: it shows the date it filters from, and pressing it opens the picker. -->
  <span class="rpt-f rpt-date" :class="{ set: from }">
    <Calendar aria-hidden="true" />
    <span aria-hidden="true">{{
      from ? `From ${from.day}, ${from.time}` : "From date"
    }}</span>
    <input
      type="datetime-local"
      :value="modelValue"
      :aria-label="label"
      @input="$emit('update:modelValue', $event.target.value)"
      @click="open"
      @keydown.enter.prevent="open"
    />
    <button
      v-if="from"
      type="button"
      class="rpt-x"
      aria-label="Clear the date filter"
      @click="$emit('update:modelValue', '')"
    >
      <X aria-hidden="true" />
    </button>
  </span>
</template>

<script setup>
import { Calendar, X } from "lucide-vue-next";
import { reportDay } from "@/composables/reportsDesk";

const props = defineProps({
  modelValue: { type: String, default: "" },
  label: { type: String, required: true },
});
defineEmits(["update:modelValue"]);

const from = computed(() => reportDay(props.modelValue));
const open = (event) => {
  try {
    event.target.showPicker();
  } catch {
    // An older browser: the field still takes typed digits.
  }
};
</script>
