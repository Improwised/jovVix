<template>
  <!-- eslint-disable vue/no-v-html -- static path data from the table below -->
  <svg
    viewBox="0 0 24 24"
    aria-hidden="true"
    class="size-[1.15em] flex-none fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:2]"
    v-html="paths[name]"
  ></svg>
</template>

<script setup>
// The stage's own line icons, drawn exactly as in the design.
defineProps({ name: { type: String, required: true } });

const paths = {
  chart: '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>',
  users:
    '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5M16 4.8a3.5 3.5 0 010 6.4M18.5 14.8c1.7.8 2.7 2.5 3 5.2"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  file: '<path d="M6 3h8l4 4v14H6zM14 3v4h4"/>',
  share:
    '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.2 11l7.6-4M8.2 13l7.6 4"/>',
  spark:
    '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  room: '<path d="M4 20V6l8-3 8 3v14M9 20v-6h6v6"/>',
};
</script>
