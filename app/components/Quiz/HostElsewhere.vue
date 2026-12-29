<template>
  <!-- The room is held by one tab at a time. This one says where it is and waits its turn. -->
  <div
    role="status"
    class="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-[14px] border-[2.5px] border-jv-ink bg-jv-white px-[18px] py-3.5 shadow-brutal"
  >
    <div class="min-w-[230px] flex-1">
      <b
        class="block font-stage-display text-[1.02rem] font-bold leading-[1.2] text-jv-ink"
      >
        This quiz is already open in another tab or window
      </b>
      <p class="mt-1 text-[.85rem] text-jv-muted">
        Host it from there. If you close it, the quiz opens here by itself in a
        few seconds.
      </p>
    </div>
    <StageButton type="button" size="sm" @click="emit('retry')">
      Try again now
    </StageButton>
  </div>
</template>

<script setup>
import StageButton from "@/components/landing/stage/StageButton.vue";

const emit = defineEmits(["retry"]);
</script>
