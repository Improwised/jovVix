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

// When the page is refreshed the browser drops the 3D canvas a moment before it shows the new
// page: one white frame. A still copy of the last picture stands in its place for that moment.
let still = null;
const holdStill = () => {
  const live = canvas.value;
  if (!handle || !live) return;
  handle.redraw();
  still?.remove();
  still = document.createElement("canvas");
  still.width = live.width;
  still.height = live.height;
  still.className = live.className;
  // kept in ordinary memory, so it does not go with the graphics card's
  still.getContext("2d", { willReadFrequently: true }).drawImage(live, 0, 0);
  live.after(still);
  // The page may stay after all (a download, or the visitor chose to).
  setTimeout(letGo, 4000);
};
const letGo = () => {
  still?.remove();
  still = null;
};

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
    window.addEventListener("beforeunload", holdStill);
    window.addEventListener("pageshow", letGo);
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
  window.removeEventListener("beforeunload", holdStill);
  window.removeEventListener("pageshow", letGo);
  letGo();
  if (handle) handle.dispose();
  handle = null;
});
</script>
