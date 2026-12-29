<template>
  <div class="rpt-h rpt-grid">
    <template v-for="column in columns" :key="column.key">
      <button
        v-if="column.sort !== false"
        type="button"
        :class="{ ctr: column.center }"
        :aria-label="`Sort by ${column.label}`"
        :aria-pressed="column.key === sort.key"
        @click="$emit('sort', column.key)"
      >
        {{ column.label }}
        <ChevronsUpDown v-if="column.key !== sort.key" aria-hidden="true" />
        <ChevronUp v-else-if="sort.dir === 'asc'" aria-label="ascending" />
        <ChevronDown v-else aria-label="descending" />
      </button>
      <span v-else :class="{ ctr: column.center }">{{ column.label }}</span>
    </template>
    <span></span>
  </div>
</template>

<script setup>
import { ChevronDown, ChevronUp, ChevronsUpDown } from "lucide-vue-next";

defineProps({
  columns: { type: Array, required: true },
  /* { key, dir: "asc" | "desc" } */
  sort: { type: Object, required: true },
});
defineEmits(["sort"]);
</script>
