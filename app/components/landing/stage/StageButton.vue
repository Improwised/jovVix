<template>
  <component
    :is="tag"
    v-bind="linkProps"
    data-stage-ui
    :class="[base, sizes[size], variants[variant]]"
  >
    <slot />
  </component>
</template>

<script setup>
import { computed, resolveComponent } from "vue";

// A buzzer: a coloured cap on an ink base that travels down when pressed.
const props = defineProps({
  to: { type: [String, Object], default: "" },
  href: { type: String, default: "" },
  variant: { type: String, default: "sun" },
  size: { type: String, default: "md" },
});

const NuxtLink = resolveComponent("NuxtLink");
const tag = computed(() => (props.to ? NuxtLink : props.href ? "a" : "button"));
const linkProps = computed(() => {
  if (props.to) return { to: props.to };
  if (props.href) return { href: props.href };
  return {};
});

const base =
  "inline-flex cursor-pointer items-center justify-center gap-[.55em] whitespace-nowrap border-jv-ink font-stage font-semibold leading-none no-underline [transition:transform_.08s,box-shadow_.08s,filter_.15s] hover:brightness-[1.04] disabled:cursor-not-allowed disabled:opacity-45";
const sizes = {
  md: "rounded-[14px] border-[2.5px] px-[1.25em] py-[.9em] text-[.95rem] shadow-[0_5px_0_var(--jv-ink)] active:translate-y-1 active:shadow-[0_1px_0_var(--jv-ink)]",
  sm: "rounded-[11px] border-2 px-[.9em] py-[.62em] text-[.82rem] shadow-[0_4px_0_var(--jv-ink)] active:translate-y-[3px] active:shadow-[0_1px_0_var(--jv-ink)]",
};
const variants = {
  sun: "bg-jv-yellow text-jv-ink",
  coral: "bg-jv-coral text-white",
  mint: "bg-jv-mint text-jv-ink",
  ghost: "bg-jv-white text-jv-ink",
};
</script>
