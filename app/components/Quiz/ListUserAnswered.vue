<script setup>
import { useUserThatSubmittedAnswer } from "~/store/userSubmittedAnswer";
import { storeToRefs } from "pinia";
import { useNuxtApp } from "nuxt/app";
import { usePush } from "notivue";
import { Check, Users } from "lucide-vue-next";
import { getAvatarUrlByName } from "~~/composables/avatar";

const app = useNuxtApp();
const toast = usePush();

const usersThatSubmittedAnswer = useUserThatSubmittedAnswer();
const { usersSubmittedAnswers } = storeToRefs(usersThatSubmittedAnswer);
const totalUser = ref(0);

const emits = defineEmits(["autoSkip"]);

const props = defineProps({
  data: {
    default: () => {
      return {};
    },
    type: Object,
    required: true,
  },
  runningQuizJoinUser: {
    type: Number,
    required: false,
    default: 0,
  },
});

watch(
  () => props.data,
  (message) => {
    if (message.status == app.$Fail) {
      toast.error(message.data);
      return;
    }
    handleCountUser(message);
  },
  { deep: true, immediate: true }
);

function handleCountUser(message) {
  if (message.event == app.$GetQuestion) {
    totalUser.value = message.data.totalJoinUser;
  }
}

watch(
  [totalUser, usersSubmittedAnswers],
  () => {
    if (
      totalUser.value > 0 &&
      totalUser.value <= usersSubmittedAnswers.value.length
    ) {
      emits("autoSkip");
    }
  },
  { immediate: true, deep: true }
);

watch(
  () => props.runningQuizJoinUser,
  (message) => {
    if (message && totalUser.value < message) {
      totalUser.value = message;
    }
  },
  { deep: true, immediate: true }
);

const answeredCount = computed(() => usersSubmittedAnswers.value.length);
const chipAccents = [
  "bg-jv-yellow",
  "bg-jv-mint",
  "bg-jv-salmon",
  "bg-jv-white",
];
</script>

<template>
  <!-- Who has answered: the count, and a chip for each of them, along the bottom. -->
  <section
    class="pointer-events-none fixed inset-x-0 bottom-0 z-[5] flex items-end gap-3 px-3 pb-3 sm:px-5 sm:pb-4"
    data-game="answered"
  >
    <div
      class="pointer-events-auto inline-flex shrink-0 items-center gap-2.5 rounded-full border-[2.5px] border-jv-ink bg-jv-white py-1.5 pl-1.5 pr-4 font-stage shadow-[0_4px_0_var(--jv-ink)]"
      role="status"
    >
      <span
        class="grid size-9 place-items-center rounded-full border-2 border-jv-ink"
        :class="answeredCount ? 'bg-jv-accent-green text-white' : 'bg-jv-slate'"
      >
        <Users class="size-4" :stroke-width="2.4" />
      </span>
      <p
        v-if="answeredCount === 0"
        class="text-[.88rem] font-semibold text-jv-muted"
      >
        No one answered till now
      </p>
      <p v-else class="text-[.88rem] font-semibold text-jv-muted">
        <span
          class="font-stage-display text-[1rem] font-bold tabular-nums text-jv-ink"
        >
          {{ answeredCount }}<span class="text-jv-muted">/{{ totalUser }}</span>
        </span>
        players answered
      </p>
    </div>

    <ul
      v-if="answeredCount"
      class="game-names pointer-events-auto flex min-w-0 flex-1 items-center gap-2 overflow-x-auto pb-1 pt-1"
    >
      <li
        v-for="(user, index) in usersSubmittedAnswers"
        :key="user.UserId || user.username || index"
        class="game-name flex shrink-0 items-center gap-2 rounded-full border-2 border-jv-ink py-1 pl-1 pr-2.5 font-stage shadow-[0_3px_0_var(--jv-ink)]"
        :class="chipAccents[index % chipAccents.length]"
      >
        <span
          class="grid size-7 shrink-0 place-items-center overflow-hidden rounded-full border-2 border-jv-ink bg-jv-white"
        >
          <NuxtImg
            :src="getAvatarUrlByName(user?.img_key)"
            :alt="`${user?.first_name || 'Player'} avatar`"
            width="48"
            height="48"
            loading="lazy"
            class="size-full object-cover"
          />
        </span>
        <span
          class="max-w-[12ch] truncate text-[.82rem] font-bold leading-none"
        >
          {{ user.first_name }}
        </span>
        <Check
          class="size-3.5 shrink-0"
          :stroke-width="3"
          aria-label="Answered"
        />
      </li>
    </ul>
  </section>
</template>

<style scoped>
.game-names {
  scrollbar-width: none;
  mask-image: linear-gradient(to right, #000 calc(100% - 40px), transparent);
}
.game-names::-webkit-scrollbar {
  display: none;
}
.game-name {
  animation: game-name 0.35s cubic-bezier(0.34, 1.56, 0.64, 1) backwards;
}
@keyframes game-name {
  from {
    opacity: 0;
    transform: translateY(10px) scale(0.9);
  }
}
@media (prefers-reduced-motion: reduce) {
  .game-name {
    animation: none;
  }
}
</style>
