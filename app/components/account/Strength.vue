<template>
  <div class="ac-strength" :data-score="score">
    <span v-for="n in 4" :key="n" :class="{ on: n <= score }" />
    <p aria-live="polite">
      <template v-if="score">
        <span class="sr-only">Password strength: </span>{{ NAMES[score - 1] }}
      </template>
    </p>
  </div>
</template>

<script setup>
import { computed } from "vue";

/* How many of the password rules (composables/user_password_rules.js) are met. Only a password that
   meets all of them is called strong, and only that one is accepted. */
const props = defineProps({
  password: { type: String, default: "" },
  errors: { type: Array, required: true },
});
const NAMES = ["Weak", "Fair", "Nearly", "Strong"];
const score = computed(() =>
  props.password ? Math.max(1, 4 - props.errors.length) : 0
);
</script>
