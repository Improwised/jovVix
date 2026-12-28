<template>
  <span
    class="stage-avatar"
    :class="{ 'stage-avatar-lg': size === 'lg' }"
    :style="{ background: color }"
    aria-hidden="true"
  ></span>
</template>

<script setup>
// A player on the page: the same clay ball with two eyes that sits in the 3D crowd.
defineProps({
  color: { type: String, default: "var(--jv-lavender)" },
  size: { type: String, default: "md" },
});
</script>

<style scoped>
.stage-avatar {
  position: relative;
  display: inline-block;
  flex: none;
  width: 38px;
  height: 38px;
  vertical-align: middle;
  border: 2px solid var(--jv-ink);
  border-radius: 46% 54% 50% 50% / 56% 56% 44% 44%;
}

.stage-avatar-lg {
  width: 64px;
  height: 64px;
  border-width: 2.5px;
}

.stage-avatar::before,
.stage-avatar::after {
  content: "";
  position: absolute;
  top: 38%;
  width: 13%;
  height: 18%;
  border-radius: 50%;
  background: var(--jv-ink);
}

.stage-avatar::before {
  left: 28%;
}

.stage-avatar::after {
  right: 28%;
}
</style>
