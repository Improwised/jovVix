<template>
  <label
    v-if="config?.enabled"
    :for="id"
    class="flex items-start gap-2.5 font-body text-jv-ink text-xs sm:text-sm cursor-pointer select-none px-0.5"
  >
    <input
      :id="id"
      v-model="checked"
      type="checkbox"
      class="mt-0.5 size-4 shrink-0 accent-jv-coral cursor-pointer"
    />
    <span>
      <template v-for="(part, index) in parts" :key="index">
        <a
          v-if="part.type === 'link'"
          :href="part.href"
          target="_blank"
          rel="noopener noreferrer"
          class="text-jv-coral underline underline-offset-4 decoration-2 font-semibold"
          >{{ part.label }}</a
        >
        <template v-else>{{ part.text }}</template>
      </template>
    </span>
  </label>
</template>

<script setup>
import { computed } from "vue";
import { consentTextParts, DEFAULT_SIGNUP_TEXT } from "@/composables/consent";

const props = defineProps({
  config: {
    type: Object,
    default: () => ({ enabled: false }),
  },
  text: {
    type: String,
    default: "",
  },
  id: {
    type: String,
    default: "consent",
  },
  // Sentence used when the text setting is empty.
  defaultText: {
    type: String,
    default: DEFAULT_SIGNUP_TEXT,
  },
});

const checked = defineModel({ type: Boolean, default: false });

const parts = computed(() =>
  consentTextParts(props.text, props.config, props.defaultText)
);
</script>
