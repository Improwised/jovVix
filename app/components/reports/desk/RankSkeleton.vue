<script setup>
import { Skeleton } from "@/components/ui/skeleton";

/* a board that is still loading, in the shape of RankRow */
defineProps({ label: { type: String, required: true } });
</script>

<template>
  <div>
    <p class="sr-only" role="status">{{ label }}</p>
    <div aria-hidden="true">
      <div class="rr-recap">
        <div class="w-full">
          <Skeleton class="h-6 w-1/2 bg-jv-ink/10 motion-reduce:animate-none" />
          <Skeleton
            class="mt-3 h-4 w-3/4 bg-jv-ink/10 motion-reduce:animate-none"
          />
        </div>
      </div>
      <div v-for="row in 8" :key="row" class="rr-row" :style="{ '--i': 0 }">
        <Skeleton
          class="mx-auto h-5 w-5 bg-jv-ink/10 motion-reduce:animate-none"
        />
        <Skeleton
          class="size-[34px] rounded-full bg-jv-ink/10 motion-reduce:animate-none"
        />
        <Skeleton class="h-5 w-2/3 bg-jv-ink/10 motion-reduce:animate-none" />
        <span class="rr-bar opacity-20"></span>
        <Skeleton
          class="ml-auto h-5 w-12 bg-jv-ink/10 motion-reduce:animate-none"
        />
      </div>
    </div>
  </div>
</template>
