<script setup>
import { Skeleton } from "@/components/ui/skeleton";

defineProps({ label: { type: String, required: true } });
</script>

<template>
  <div>
    <p class="sr-only" role="status">{{ label }}</p>
    <div class="flex flex-col gap-3" aria-hidden="true">
      <div
        class="hidden grid-cols-[2fr_1fr_1fr_1fr_1fr_1fr] gap-4 px-5 py-2 lg:grid"
      >
        <Skeleton
          v-for="column in 6"
          :key="column"
          class="h-4 w-2/3 max-w-24 bg-jv-ink/10 motion-reduce:animate-none"
          :class="{ 'mx-auto': column === 2 || column >= 5 }"
        />
      </div>
      <div
        v-for="row in 3"
        :key="row"
        class="jv-border-rough grid grid-cols-3 items-center gap-x-2 gap-y-2 bg-jv-white py-2.5 pl-3 pr-9 shadow-brutal-sm sm:pl-5 sm:pr-10 lg:grid-cols-[2fr_1fr_1fr_1fr_1fr_1fr] lg:gap-x-4 lg:py-4"
      >
        <Skeleton
          class="col-span-full h-6 w-3/4 max-w-44 bg-jv-ink/10 motion-reduce:animate-none lg:col-span-1 lg:h-7"
        />
        <Skeleton
          class="h-8 w-2/3 max-w-16 bg-jv-ink/10 motion-reduce:animate-none lg:mx-auto lg:h-5"
        />
        <div v-for="date in 2" :key="date" class="hidden space-y-1 lg:block">
          <Skeleton class="h-4 w-3/4 bg-jv-ink/10 motion-reduce:animate-none" />
          <Skeleton class="h-3 w-1/2 bg-jv-ink/10 motion-reduce:animate-none" />
        </div>
        <Skeleton
          class="h-8 w-2/3 max-w-16 bg-jv-ink/10 motion-reduce:animate-none lg:mx-auto lg:h-5"
        />
        <Skeleton
          class="h-8 w-3/4 max-w-20 rounded-full bg-jv-ink/10 motion-reduce:animate-none lg:mx-auto"
        />
      </div>
    </div>
  </div>
</template>
