<template>
  <div class="ac-field">
    <div
      ref="box"
      class="ac-box"
      :class="{ bad: error || wrong || $slots.error, code }"
    >
      <component :is="icon" aria-hidden="true" :stroke-width="2.2" />
      <span class="ac-line">
        <input
          :id="id"
          v-model="value"
          :aria-invalid="error || wrong ? true : undefined"
          :aria-describedby="
            error ? `${id}-error` : wrong ? 'ac-alert' : undefined
          "
          v-bind="$attrs"
          :type="secret ? (shown ? 'text' : 'password') : type"
        />
        <!-- It stands in the empty field and moves up to make room for what is typed. -->
        <label :for="id">{{ label }}</label>
      </span>
      <svg
        v-if="valid"
        class="ac-tick"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
      >
        <path d="M5 12.5l4.6 4.6L19 7.6" pathLength="1" />
      </svg>
      <button
        v-if="secret"
        type="button"
        :aria-label="shown ? 'Hide password' : 'Show password'"
        @click="shown = !shown"
      >
        <EyeOff v-if="shown" aria-hidden="true" :stroke-width="2.2" />
        <Eye v-else aria-hidden="true" :stroke-width="2.2" />
      </button>
    </div>
    <slot name="error">
      <p v-if="error" :id="`${id}-error`" class="ac-error">
        <AlertCircle aria-hidden="true" :stroke-width="2.2" />{{ error }}
      </p>
    </slot>
    <slot />
  </div>
</template>

<script setup>
import { computed, ref, watch } from "vue";
import { AlertCircle, Eye, EyeOff } from "lucide-vue-next";

/* One labelled field of an account form. A `secret` one can be shown and hidden, and an email gets a
   tick once it is complete. */
defineOptions({ inheritAttrs: false });
const props = defineProps({
  id: { type: String, required: true },
  label: { type: String, required: true },
  icon: { type: [Object, Function], required: true },
  type: { type: String, default: "text" },
  secret: { type: Boolean, default: false },
  code: { type: Boolean, default: false },
  error: { type: String, default: "" },
  /* wrong, with the reason said elsewhere on the card */
  wrong: { type: Boolean, default: false },
  /* goes up with every refused try, so the field shakes each time */
  tries: { type: Number, default: 0 },
});
const box = ref(null);
watch(
  () => [props.error, props.wrong, props.tries],
  () => {
    if (!props.error && !props.wrong) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    box.value?.animate?.(
      [0, -6, 5, -3, 0].map((x) => ({ transform: `translateX(${x}px)` })),
      360
    );
  }
);
const value = defineModel({ type: String, default: "" });
const shown = ref(false);
const valid = computed(
  () =>
    props.type === "email" &&
    !props.error &&
    /^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$/.test((value.value || "").trim())
);
</script>
