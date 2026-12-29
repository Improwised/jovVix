<template>
  <li
    class="rr-row"
    :class="[rank <= 3 ? `p${rank}` : '', { you, cb: detail }]"
    :style="{ '--i': Math.min(index, 14), '--w': `${share}%` }"
  >
    <span class="rk" :aria-label="`Rank ${rank}`">{{ rank }}</span>
    <StageAvatar :color="avatarColorFor(name)" />
    <b
      ><span :title="name">{{ name }}</span
      ><em v-if="you">You</em><small v-if="detail">{{ detail }}</small></b
    >
    <span class="rr-bar" aria-hidden="true"><i></i></span>
    <span class="sc rp-num" :aria-label="`Score ${score}`">{{
      score.toLocaleString()
    }}</span>
  </li>
</template>

<script setup>
import StageAvatar from "@/components/landing/stage/StageAvatar.vue";
import { avatarColorFor } from "@/lib/stage/avatar";

const props = defineProps({
  index: { type: Number, required: true },
  rank: { type: Number, required: true },
  name: { type: String, default: "Player" },
  score: { type: Number, required: true },
  /* the best score on the board: the bars are drawn against it */
  top: { type: Number, required: true },
  detail: { type: String, default: "" },
  you: { type: Boolean, default: false },
});
const share = computed(() =>
  Math.max(2, Math.round((props.score / (props.top || 1)) * 100))
);
</script>
