<script setup>
import { Skeleton } from "@/components/ui/skeleton";

defineProps({
  label: { type: String, required: true },
  /* the table's columns: "q" for quizzes, "r" for rooms */
  kind: { type: String, default: "q" },
});
</script>

<template>
  <div>
    <p class="sr-only" role="status">{{ label }}</p>
    <div aria-hidden="true">
      <div v-for="row in 5" :key="row" class="rl-r rl-g" :class="kind">
        <div class="rl-name">
          <Skeleton
            class="h-5 w-full max-w-52 bg-jv-ink/10 motion-reduce:animate-none"
          />
        </div>
        <Skeleton
          v-for="cell in 5"
          :key="cell"
          class="h-5 w-2/3 bg-jv-ink/10 motion-reduce:animate-none"
        />
      </div>
    </div>
  </div>
</template>
