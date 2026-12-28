<template>
  <canvas
    ref="canvas"
    aria-hidden="true"
    class="fixed inset-0 z-0 block size-full"
  ></canvas>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from "vue";
import { useStage } from "@/composables/useStage";
import { stageData } from "@/lib/stage/data";

// The one WebGL canvas behind the home page. It mounts in the browser only, after the
// server-rendered text is already on screen, and frees the GPU when the page is left.
const emit = defineEmits(["fail"]);
const canvas = ref(null);
let handle = null;
let gone = false;

// The browser can take the WebGL context away (a GPU reset, too many tabs). It often gives
// it back within a moment, and three.js then carries on. If it does not, a blank canvas would
// cover the page for good, so the stage is reported as failed and the layout falls back to
// the same paper background it uses where WebGL never started.
let lostTimer = null;
const onContextLost = () => {
  clearTimeout(lostTimer);
  lostTimer = setTimeout(() => {
    if (gone) return;
    console.warn("3D stage lost its WebGL context and did not get it back");
    emit("fail");
  }, 3000);
};
const onContextRestored = () => clearTimeout(lostTimer);

// Labels are drawn into textures, so wait for the display face (briefly) before building.
const displayFaceReady = () =>
  Promise.race([
    document.fonts.load('800 40px "Unbounded"').catch(() => {}),
    new Promise((resolve) => setTimeout(resolve, 1400)),
  ]);

onMounted(async () => {
  try {
    const [THREE, { createStage }] = await Promise.all([
      import("three"),
      import("@/lib/stage/scene"),
      displayFaceReady(),
    ]);
    if (gone || !canvas.value) return;
    const stage = useStage();
    handle = createStage({
      canvas: canvas.value,
      THREE,
      stage,
      data: stageData,
      onFail: () => emit("fail"),
    });
    if (handle) stage.flushReady();
    canvas.value.addEventListener("webglcontextlost", onContextLost);
    canvas.value.addEventListener("webglcontextrestored", onContextRestored);
  } catch (error) {
    console.error("3D stage failed to start", error);
    emit("fail");
  }
});

onBeforeUnmount(() => {
  gone = true;
  clearTimeout(lostTimer);
  canvas.value?.removeEventListener("webglcontextlost", onContextLost);
  canvas.value?.removeEventListener("webglcontextrestored", onContextRestored);
  if (handle) handle.dispose();
  handle = null;
});
</script>
