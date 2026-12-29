<template>
  <header class="ch-h">
    <span class="ch-n"><Users aria-hidden="true" /></span>
    <div class="an-col">
      <h2 class="an-eyebrow">Participants</h2>
      <span class="pq-note"
        >Pick a player to see every answer and follow them through the
        quiz.</span
      >
    </div>
    <input
      v-if="players.length"
      v-model="search"
      type="search"
      placeholder="Find a participant"
      aria-label="Find a participant"
      autocomplete="off"
    />
  </header>
  <div class="ch-b nop">
    <p v-if="note || !players.length" class="an-none" role="status">
      {{ note || "No participants found for this quiz." }}
    </p>
    <div
      v-for="{ player, k } in shown"
      :key="player.username"
      class="an-prow"
      :class="{ sel: k === selected, lit: selected < 0 && k === lit }"
      :data-player="k"
    >
      <button
        type="button"
        class="an-phead"
        :aria-expanded="k === selected"
        @click="$emit('select', k, $event.currentTarget)"
      >
        <span class="rk">{{ player.rank }}</span>
        <StageAvatar :color="player.color" />
        <span class="an-col">
          <b :title="player.name">{{ player.name }}</b>
          <span class="an-cnt">
            <span class="ok" title="Correct answers"
              ><Check aria-label="Correct:" />{{ player.right }}</span
            >
            <span class="no" title="Incorrect answers"
              ><X aria-label="Incorrect:" />{{ player.wrong }}</span
            >
            <span title="Skipped questions"
              ><Minus aria-label="Skipped:" />{{ player.skipped }}</span
            >
            <span v-if="player.surveys" title="Survey questions answered"
              ><ListChecks aria-label="Surveys answered:" />{{
                player.surveysAnswered
              }}/{{ player.surveys }}</span
            >
          </span>
        </span>
        <span class="an-acc pq-num" title="Accuracy"
          >{{ player.accuracy }}%</span
        >
        <span class="sc pq-num" title="Score">{{
          player.score.toLocaleString()
        }}</span>
        <ChevronDown class="an-chev" aria-hidden="true" />
      </button>
      <div
        v-if="k !== selected"
        class="an-tiles"
        :class="{ slim: questions.length > 8, many: questions.length > 20 }"
        aria-hidden="true"
        @click="$emit('select', k, $event.currentTarget)"
      >
        <span
          v-for="(pick, i) in player.picks"
          :key="i"
          class="an-tile"
          :class="answerStatus(questions[i], pick).tone"
          :style="{ '--i': i }"
          ><small>Q{{ i + 1 }}</small
          >{{
            pick.answered ? pick.at.map((a) => ANSWER_LETTERS[a]).join("") : "–"
          }}</span
        >
      </div>
      <div v-else class="an-pdet">
        <div class="an-pdh">
          <span class="pq-k">Every answer from {{ player.name }}</span>
          <span class="pq-note"
            >Replay puts a question back on the stage with this answer
            marked.</span
          >
        </div>
        <div v-for="(pick, i) in player.picks" :key="i" class="an-pl">
          <span class="rk">Q{{ i + 1 }}</span>
          <div class="an-col">
            <b>{{ questions[i].text }}</b>
            <span class="an-plr">
              <template v-if="pick.answered">
                <template v-for="a in pick.at" :key="a">
                  <AnswerKey :at="[a]" />
                  <AnswerText
                    :text="questions[i].options[a].text"
                    :media="questions[i].optionsMedia"
                  />
                </template>
                <span class="pq-num t">{{ pick.time.toFixed(1) }}s</span>
              </template>
              <template v-else>No answer</template>
            </span>
          </div>
          <AnswerChip :question="questions[i]" :pick="pick" />
          <StageButton
            type="button"
            variant="ghost"
            size="sm"
            class="an-rp"
            :aria-label="`Replay question ${i + 1} on the stage`"
            @click="$emit('go', i + 1)"
            ><Play aria-hidden="true" /><span>Replay</span></StageButton
          >
        </div>
      </div>
    </div>
    <p v-if="players.length && !shown.length" class="an-none" role="status">
      No participant matches that name.
    </p>
  </div>
</template>

<script setup>
import {
  Check,
  ChevronDown,
  ListChecks,
  Minus,
  Play,
  Users,
  X,
} from "lucide-vue-next";
import StageAvatar from "@/components/landing/stage/StageAvatar.vue";
import StageButton from "@/components/landing/stage/StageButton.vue";
import AnswerChip from "./AnswerChip.vue";
import AnswerKey from "./AnswerKey.vue";
import AnswerText from "./AnswerText.vue";

/* Everyone who played. A row is one thing to press: it opens to every answer of that player,
   whose ball is lit on the stage and whose pick is marked on every question. */
const props = defineProps({
  questions: { type: Array, required: true },
  players: { type: Array, required: true },
  selected: { type: Number, default: -1 },
  /* the row being read while nobody is picked: its player stands in the follow spot */
  lit: { type: Number, default: -1 },
  note: { type: String, default: "" },
});
defineEmits(["select", "go"]);

const search = ref("");
const shown = computed(() => {
  const text = search.value.trim().toLowerCase();
  return props.players
    .map((player, k) => ({ player, k }))
    .filter(({ player }) => player.name.toLowerCase().includes(text));
});
</script>
