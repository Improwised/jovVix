<script setup>
const bodyRef = ref();

const props = defineProps({
  fullScreenEnabled: {
    default: false,
    type: Boolean,
  },
});
const emits = defineEmits(["isFullScreen"]);

onMounted(() => {
  if (import.meta.client) {
    bodyRef.value = document.documentElement;

    addEventListener("fullscreenchange", () => {
      emits("isFullScreen", document.fullscreenElement != null ? true : false);
    });
  }
});

watch(
  () => props.fullScreenEnabled,
  () => {
    if (!bodyRef.value) {
      return;
    }

    if (document.fullscreenElement) {
      document.exitFullscreen();
      emits("isFullScreen", false);
    } else {
      bodyRef.value.requestFullscreen();
      emits("isFullScreen", true);
    }
  }
);
</script>

<template>
  <!-- A child marked data-fill-screen takes the height left in the window. -->
  <div
    class="full-screen has-[>[data-fill-screen]]:flex has-[>[data-fill-screen]]:min-h-screen has-[>[data-fill-screen]]:flex-col"
  >
    <slot></slot>
  </div>
</template>

<style scoped>
.full-screen {
  max-height: 100vh;
  width: 100%;
}
</style>
