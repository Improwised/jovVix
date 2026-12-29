<template>
  <Popover v-model:open="open">
    <PopoverTrigger as-child>
      <button
        type="button"
        class="an-of an-jump"
        :aria-label="`Jump to a question, ${questions.length} in all`"
      >
        of {{ questions.length }}<ChevronUp aria-hidden="true" />
      </button>
    </PopoverTrigger>
    <PopoverContent
      side="top"
      :side-offset="14"
      :collision-padding="12"
      class="an-grid-box"
      aria-label="Jump to a question"
      @open-auto-focus="focusCurrent"
      @keydown="move"
    >
      <p class="an-grid-h">Jump to a question</p>
      <div ref="grid" class="an-grid">
        <button
          v-for="question in questions"
          :key="question.no"
          type="button"
          :class="markOf(question)"
          :aria-current="question.no === chapter ? 'step' : undefined"
          :aria-label="`Question ${question.no}`"
          @click="pick(question.no)"
        >
          {{ question.no }}
        </button>
      </div>
    </PopoverContent>
  </Popover>
</template>

<script setup>
import { ChevronUp } from "lucide-vue-next";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

/* Every question of a long quiz in rows of ten, one press away. `markOf` gives the class that says
   how the followed player did. */
const props = defineProps({
  questions: { type: Array, required: true },
  chapter: { type: Number, required: true },
  markOf: { type: Function, required: true },
});
const emit = defineEmits(["go"]);

const open = ref(false),
  grid = ref(null);
const pick = (no) => {
  open.value = false;
  emit("go", no);
};
/* opens on the question being read */
const focusCurrent = (event) => {
  event.preventDefault();
  const k = Math.min(Math.max(props.chapter, 1), props.questions.length);
  grid.value?.children[k - 1]?.focus();
};
const STEPS = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -10, ArrowDown: 10 };
const move = (event) => {
  const step = STEPS[event.key];
  if (!step) return;
  /* and not the page's own arrows, which turn the chapters */
  event.preventDefault();
  event.stopPropagation();
  const at = [...grid.value.children].indexOf(document.activeElement);
  grid.value.children[at + step]?.focus();
};
</script>
