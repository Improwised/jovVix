<template>
  <div
    class="absolute inset-x-4 top-4 z-20 hidden items-start justify-end gap-6 sm:inset-x-6 md:inset-x-8 md:top-5 lg:flex"
  >
    <NavigationLink
      url="/join"
      url-name="Enter Code"
      class="bg-jv-coral text-white font-[500] py-2"
    />
  </div>
</template>

<script setup>
import NavigationLink from "@/components/common/NavigationLink.vue";
</script>
