<template>
  <header class="ch-h">
    <span class="ch-n">{{ question.no }}</span>
    <div class="an-col">
      <h2 class="an-eyebrow">Question {{ question.no }} of {{ total }}</h2>
      <div class="an-chips">
        <span class="pq-chip"
          ><Clock aria-hidden="true" />AVG. {{ question.avg.toFixed(2) }}s
          <small v-if="question.duration">/ {{ question.duration }}s</small>
        </span>
        <span class="pq-chip">{{ question.survey ? "Survey" : "M.C.Q." }}</span>
        <span v-if="!question.survey" class="pq-chip" :class="tone"
          >{{ question.percent }}% correct</span
        >
      </div>
    </div>
  </header>
  <div v-if="picked" class="ch-follow">
    <StageAvatar :color="picked.color" />
    <span class="ch-ft"
      ><b>{{ picked.name }}</b>
      <template v-if="pick.answered">
        answered <AnswerKey :at="pick.at" />
        <template v-if="question.optionsMedia === 'text'">
          <b>{{ pickText }}</b></template
        >
        in {{ pick.time.toFixed(1) }}s</template
      >
      <template v-else> did not answer</template></span
    >
    <AnswerChip :question="question" :pick="pick" />
  </div>
  <div class="ch-b">
    <!-- The stage shows the question itself. Where it cannot (a phone's card is too small to
         read, or the answers are pictures or code) the question is written out here. -->
    <QuestionText :question="question" :listed="listed" counted />
    <p v-if="note" class="pq-note" role="status">{{ note }}</p>
    <template v-else>
      <div class="an-cols">
        <section
          v-for="list in lists"
          :key="list.title"
          class="an-who"
          :class="list.tone"
        >
          <div class="an-whoh">
            <b>{{ list.title }}</b
            ><span class="pq-num">{{ list.players.length }}</span>
          </div>
          <div
            v-for="(player, j) in list.players.slice(
              0,
              open.has(list.tone) ? undefined : SHORT
            )"
            :key="player.username"
            class="an-u"
            :class="{ me: player === picked }"
            :style="{ '--i': Math.min(j, 10) }"
          >
            <StageAvatar :color="player.color" />
            <b :title="player.name">{{ player.name }}</b>
            <template v-if="player.picks[index].answered">
              <span><AnswerKey :at="player.picks[index].at" /></span>
              <span class="pq-num t"
                >{{ player.picks[index].time.toFixed(1) }}s</span
              >
            </template>
          </div>
          <p v-if="!list.players.length" class="pq-note">Nobody</p>
          <button
            v-if="list.players.length > SHORT && !open.has(list.tone)"
            type="button"
            class="an-more"
            @click="open.add(list.tone)"
          >
            +{{ list.players.length - SHORT }} more
          </button>
        </section>
      </div>
    </template>
  </div>
</template>

<script setup>
import { Clock } from "lucide-vue-next";
import StageAvatar from "@/components/landing/stage/StageAvatar.vue";
import AnswerChip from "./AnswerChip.vue";
import AnswerKey from "./AnswerKey.vue";
import QuestionText from "./QuestionText.vue";

/* One question's facts, beside the stage that replays it: how fast, how many, and who. */
const props = defineProps({
  question: { type: Object, required: true },
  total: { type: Number, required: true },
  players: { type: Array, required: true },
  /* the participant being followed through the quiz, if any */
  picked: { type: Object, default: null },
  /* write the question out here as well */
  listed: { type: Boolean, default: false },
  /* said instead of the lists while the players are loading, or when they cannot be loaded */
  note: { type: String, default: "" },
});

const SHORT = 10;
const open = reactive(new Set());
const index = computed(() => props.question.no - 1);
const pick = computed(() => props.picked?.picks[index.value]);
const pickText = computed(() =>
  pick.value.at.map((i) => props.question.options[i].text).join(", ")
);
const tone = computed(() => shareTone(props.question.percent));
const lists = computed(() => {
  const who = (test) =>
    props.players
      .filter((player) => test(player.picks[index.value]))
      .sort((a, b) => a.picks[index.value].time - b.picks[index.value].time);
  const all = props.question.survey
    ? [{ title: "Responses", tone: "ok", players: who((p) => p.answered) }]
    : [
        { title: "Answered correctly", tone: "ok", players: who((p) => p.ok) },
        {
          title: "Answered incorrectly",
          tone: "no",
          players: who((p) => p.answered && !p.ok),
        },
      ];
  const missed = who((p) => !p.answered);
  if (missed.length)
    all.push({ title: "Did not answer", tone: "sk", players: missed });
  return all;
});
</script>
