<template>
  <nav class="rpt-pager" aria-label="Pagination">
    <StageButton
      v-if="page > 1"
      :to="to(page - 1)"
      variant="ghost"
      size="sm"
      aria-label="Previous page"
      ><ArrowLeft aria-hidden="true"
    /></StageButton>
    <StageButton
      v-else
      type="button"
      variant="ghost"
      size="sm"
      disabled
      aria-label="Previous page"
      ><ArrowLeft aria-hidden="true"
    /></StageButton>
    <template v-for="(p, i) in shown" :key="i">
      <span v-if="!p" class="rpt-gap" aria-hidden="true">…</span>
      <NuxtLink
        v-else
        :to="to(p)"
        class="rpt-pg"
        :class="{ far: Math.abs(p - page) > 1 }"
        :aria-label="`Page ${p}`"
        :aria-current="p === page ? 'page' : undefined"
        >{{ p }}</NuxtLink
      >
    </template>
    <StageButton
      v-if="page < pages"
      :to="to(page + 1)"
      variant="ghost"
      size="sm"
      aria-label="Next page"
      ><ArrowRight aria-hidden="true"
    /></StageButton>
    <StageButton
      v-else
      type="button"
      variant="ghost"
      size="sm"
      disabled
      aria-label="Next page"
      ><ArrowRight aria-hidden="true"
    /></StageButton>
  </nav>
</template>

<script setup>
import { ArrowLeft, ArrowRight } from "lucide-vue-next";
import StageButton from "@/components/landing/stage/StageButton.vue";

const props = defineProps({
  page: { type: Number, required: true },
  pages: { type: Number, required: true },
});
const route = useRoute();
const to = (page) => ({ path: route.path, query: { ...route.query, page } });

/* all of a short list of pages; of a long one the first, the last and those around this one */
const shown = computed(() => {
  const { page, pages } = props;
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const keep = [1, page - 1, page, page + 1, pages].filter(
    (p, i, list) => p >= 1 && p <= pages && list.indexOf(p) === i
  );
  return keep.flatMap((p, i) => (i && p - keep[i - 1] > 1 ? [0, p] : [p]));
});
</script>
