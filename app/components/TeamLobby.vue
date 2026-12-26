<script setup>
import { usePush } from "notivue";
import { teamInfo } from "~~/composables/teams";
import JvSelect from "@/components/ui/select/JvSelect.vue";

const props = defineProps({
  room: { type: Object, required: true },
});
const emit = defineEmits(["changed"]);
const { apiUrl } = useRuntimeConfig().public;
const toast = usePush();
const busy = ref(false);

const teams = computed(() =>
  Array.from({ length: props.room.team_count }, (_, i) => ({
    number: i + 1,
    ...teamInfo(i + 1),
    members: props.room.members.filter((member) => member.team === i + 1),
  }))
);
const uneven = computed(() => {
  const sizes = teams.value.map((team) => team.members.length);
  return Math.max(...sizes) - Math.min(...sizes) > 1;
});

const update = async (path, body) => {
  busy.value = true;
  try {
    await $fetch(`${apiUrl}/rooms/${props.room.id}/${path}`, {
      method: "PUT",
      credentials: "include",
      body,
    });
  } catch (error) {
    toast.error(error?.data?.data || "Could not update teams");
  } finally {
    busy.value = false;
    emit("changed");
  }
};
const teamOptions = [
  { value: "0", label: "Off" },
  ...Array.from({ length: 7 }, (_, i) => ({
    value: String(i + 2),
    label: `${i + 2} teams`,
  })),
];
const buttonClass =
  "cursor-pointer rounded-full border-2 border-jv-ink bg-jv-white px-4 py-1.5 font-bold shadow-brutal-sm disabled:cursor-not-allowed disabled:opacity-50";
</script>

<template>
  <section
    v-if="room.is_host || room.team_count"
    aria-label="Teams"
    class="font-body text-jv-ink"
  >
    <div v-if="room.is_host" class="flex flex-wrap items-center gap-3">
      <span class="font-bold">Team mode</span>
      <JvSelect
        :model-value="String(room.team_count)"
        :options="teamOptions"
        :disabled="busy"
        aria-label="Team mode"
        class="h-11 w-36 text-[16px]"
        @update:model-value="update('teams', { count: Number($event) })"
      />
      <button
        v-if="room.team_count"
        type="button"
        :disabled="busy"
        :class="buttonClass"
        @click="update('teams', { count: room.team_count })"
      >
        Shuffle
      </button>
    </div>
    <template v-if="room.team_count">
      <p class="mt-3 text-[14px] font-bold text-jv-muted">
        Everyone answers on their own device. The team with the highest total
        score wins.
      </p>
      <p v-if="uneven" class="mt-2 text-[14px] font-bold" role="status">
        Teams are uneven, so bigger teams can score more.
      </p>
      <ul class="mt-3 grid gap-3 sm:grid-cols-2">
        <li
          v-for="team in teams"
          :key="team.number"
          class="border-2 border-jv-ink p-3 shadow-brutal-sm"
          :class="team.bg"
        >
          <div class="flex items-center justify-between gap-2">
            <h3 class="font-headings text-[18px]">
              {{ team.name }} ({{ team.members.length }})
            </h3>
            <span v-if="room.team === team.number" class="font-black">
              Your team
            </span>
            <button
              v-else-if="room.team"
              type="button"
              :disabled="busy"
              :class="buttonClass"
              :aria-label="`Join ${team.name} team`"
              @click="update('team', { team: team.number })"
            >
              Join
            </button>
          </div>
          <p class="mt-1 break-words text-[15px]">
            {{ team.members.map((m) => m.name).join(", ") || "No players yet" }}
          </p>
        </li>
      </ul>
    </template>
  </section>
</template>
