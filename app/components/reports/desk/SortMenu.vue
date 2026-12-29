<template>
  <!-- A narrow sheet has no column headings: the same sorting, as a menu. -->
  <span class="rpt-f rpt-sortsel" title="Sort by">
    <ChevronsUpDown aria-hidden="true" />
    <select
      aria-label="Sort by"
      :value="`${sort.key} ${sort.dir}`"
      @change="choose"
    >
      <template v-for="column in columns" :key="column.key">
        <template v-if="column.sort !== false">
          <option :value="`${column.key} asc`">{{ column.label }} ↑</option>
          <option :value="`${column.key} desc`">{{ column.label }} ↓</option>
        </template>
      </template>
    </select>
  </span>
</template>

<script setup>
import { ChevronsUpDown } from "lucide-vue-next";

defineProps({
  columns: { type: Array, required: true },
  sort: { type: Object, required: true },
});
const emit = defineEmits(["sort"]);
const choose = (event) => emit("sort", ...event.target.value.split(" "));
</script>
