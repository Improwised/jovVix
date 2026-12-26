<script setup>
import { teamInfo } from "~~/composables/teams";

defineProps({
  teams: { type: Array, required: true },
  title: { type: String, default: "Team ranks" },
  myTeam: { type: Number, default: 0 },
});
</script>

<template>
  <section v-if="teams.length" :aria-label="title" class="text-jv-ink">
    <h3 class="font-headings text-[20px] sm:text-[24px]">{{ title }}</h3>
    <ol class="mt-3 flex flex-col gap-3">
      <li
        v-for="team in teams"
        :key="team.team"
        class="flex items-center gap-3 border-[2px] border-jv-ink px-3 py-2.5 font-body font-black shadow-brutal-sm sm:px-4"
        :class="teamInfo(team.team).bg"
      >
        <span class="min-w-6 text-center font-feature text-[18px]">
          {{ team.rank }}
        </span>
        <span class="min-w-0 flex-1">
          {{ teamInfo(team.team).name }}
          <span v-if="team.team === myTeam">(your team)</span>
          <span class="block break-words text-[13px] font-bold">
            {{
              team.members?.join(", ") ||
              `${team.players} player${team.players === 1 ? "" : "s"}`
            }}
          </span>
        </span>
        <span class="font-feature text-[18px]">{{ team.score }}</span>
      </li>
    </ol>
  </section>
</template>
