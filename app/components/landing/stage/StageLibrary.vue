<template>
  <!-- The public quizzes page: every quiz on one wall. The wall is one flat plane: a normal
       grid in which every card faces the reader squarely and none overlaps its neighbour.
       The cards are real DOM, so text stays sharp and every button works. -->
  <section data-stage-section class="pb-24 pt-[clamp(108px,14vh,150px)]">
    <div class="stage-wrap">
      <StageHeading
        class="mb-[26px]"
        tag="h1"
        eyebrow="The full library"
        title="Every quiz, on one wall."
      />

      <div
        ref="bar"
        class="sticky top-[88px] z-20 mb-[30px] flex flex-wrap items-center justify-between gap-3.5 rounded-[14px] border-[2.5px] border-jv-ink bg-jv-white px-3.5 py-3 shadow-brutal max-[860px]:static"
      >
        <div
          class="flex flex-[1_1_520px] flex-wrap gap-[7px] max-[640px]:flex-nowrap max-[640px]:overflow-x-auto max-[640px]:overscroll-x-contain max-[640px]:pb-1"
          role="group"
          aria-label="Filter quizzes by category"
        >
          <button
            v-for="option in categoryOptions"
            :key="option.value ?? 'all'"
            type="button"
            class="flex-none cursor-pointer rounded-full border-2 border-jv-ink px-[.8em] py-[.55em] text-[.78rem] font-semibold leading-none text-jv-ink"
            :class="
              option.value === selectedCategory ? 'bg-jv-yellow' : 'bg-jv-white'
            "
            :aria-pressed="option.value === selectedCategory"
            @click="pickCategory(option.value)"
          >
            {{ option.name }}
            <span class="ml-[.25em] text-[.68rem] tabular-nums opacity-60">{{
              option.count
            }}</span>
          </button>
        </div>
        <label class="flex flex-[1_1_240px] items-center gap-2.5">
          <span
            class="whitespace-nowrap text-[.82rem] font-semibold text-jv-muted"
            role="status"
          >
            {{ shown }} quiz{{ shown === 1 ? "" : "zes" }}
          </span>
          <span class="sr-only">Search quizzes</span>
          <input
            v-model="searchQuery"
            type="search"
            class="h-10 min-w-0 flex-1 rounded-[11px] border-2 border-jv-ink bg-jv-white px-3 text-[.9rem] text-jv-ink outline-none placeholder:text-jv-muted focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-jv-ink"
            placeholder="Search title or category"
          />
        </label>
      </div>

      <p
        v-if="error"
        class="rounded-[14px] border-[2.5px] border-jv-ink bg-jv-white p-[clamp(18px,2.4vw,28px)] text-jv-muted shadow-brutal"
      >
        Public quizzes are unavailable right now.
      </p>
      <template v-else>
        <p v-if="categoryError" class="mb-4 text-[.86rem] text-jv-muted">
          Some categories could not be loaded. Showing the quizzes we could
          find.
        </p>
        <div ref="wall" class="stage-wall">
          <div
            v-for="quiz in publicQuizzes"
            :key="quiz.id"
            class="stage-wall-cell"
            :data-id="quiz.id"
          >
            <StageQuizCard
              flat
              :title="quiz.title"
              :category="categoryOf(quiz)"
              :color="colorOf(quiz)"
              :questions="quiz.total_questions || 0"
              :image="quiz.has_cover_image ? coverUrl(quiz) : ''"
              :starting="startingQuizId === quiz.id"
              :busy="!!startingQuizId"
              @play-solo="startQuiz(quiz, true)"
              @host-live="startQuiz(quiz)"
            />
          </div>
          <p
            v-if="!shown"
            class="col-span-full rounded-[14px] border-[2.5px] border-jv-ink bg-jv-white p-[clamp(18px,2.4vw,28px)] text-jv-muted shadow-brutal"
            role="status"
          >
            {{ emptyMessage }}
          </p>
        </div>
      </template>

      <div
        class="mt-10 flex flex-wrap items-center justify-between gap-4 rounded-[14px] border-[2.5px] border-jv-ink bg-jv-white p-[clamp(18px,2.4vw,28px)] shadow-brutal"
      >
        <div class="flex flex-col gap-1.5">
          <h2
            class="font-stage-display text-[1.15rem] font-semibold leading-tight text-jv-ink"
          >
            Have your own questions?
          </h2>
          <span class="text-jv-muted">
            Sign in to write a quiz, import a CSV or generate one with AI.
          </span>
        </div>
        <StageButton to="/admin">Create a quiz</StageButton>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed, nextTick, onMounted, ref, watch } from "vue";
import StageButton from "@/components/landing/stage/StageButton.vue";
import StageHeading from "@/components/landing/stage/StageHeading.vue";
import StageQuizCard from "@/components/landing/stage/StageQuizCard.vue";
import { nullableString } from "@/composables/cover_image";
import { usePublicQuizStart } from "@/composables/public_quiz_start";
import { useQuizCover } from "@/composables/quiz_cover";
import { useStageCue } from "@/composables/useStageSound";
import { stageData } from "@/lib/stage/data";

const { apiUrl } = useRuntimeConfig().public;
const { data, error } = await useFetch(`${apiUrl}/quizzes/public`, {
  method: "GET",
  credentials: "include",
});
const { data: categories, error: categoryError } = await useFetch(
  `${apiUrl}/categories`
);

const publicQuizzes = computed(() => data.value?.data || []);
const { coverUrl } = useQuizCover();
const { startingQuizId, startQuiz } = usePublicQuizStart();
const categoryOf = (quiz) => nullableString(quiz.category_name) || "Other";
const colorOf = (quiz) =>
  stageData.catColor[categoryOf(quiz)] || stageData.catColor.Other;

// Search and categories, as the page always had them.
const searchQuery = ref("");
const selectedCategory = ref(null);
const categoryOptions = computed(() => {
  const counts = new Map();
  (categories.value?.data || []).forEach(({ name }) => counts.set(name, 0));
  for (const quiz of publicQuizzes.value) {
    const name = categoryOf(quiz);
    counts.set(name, (counts.get(name) || 0) + 1);
  }
  // Alphabetical, with the uncategorized "Other" group always last.
  const names = [...counts.keys()].sort((a, b) => {
    if (a === "Other") return 1;
    if (b === "Other") return -1;
    return a.localeCompare(b);
  });
  return [
    // `null` is the All filter, so a real category named "All" stays distinct.
    { name: "All", value: null, count: publicQuizzes.value.length },
    ...names.map((name) => ({ name, value: name, count: counts.get(name) })),
  ];
});
const matches = (quiz) => {
  const query = searchQuery.value.trim().toLowerCase();
  const category = categoryOf(quiz);
  if (selectedCategory.value !== null && category !== selectedCategory.value)
    return false;
  return (
    !query ||
    quiz.title.toLowerCase().includes(query) ||
    category.toLowerCase().includes(query)
  );
};
const shown = computed(() => publicQuizzes.value.filter(matches).length);
const emptyMessage = computed(() => {
  if (searchQuery.value.trim())
    return "No quiz matches that search. Try another word or category.";
  if (selectedCategory.value !== null)
    return "No public quizzes in this category yet.";
  return "No public quizzes yet.";
});

const cue = useStageCue();
const pickCategory = (value) => {
  if (value === selectedCategory.value) return;
  selectedCategory.value = value;
  cue("tick");
};
// Searching searches the whole catalog, so typing a query switches back to All.
watch(searchQuery, (value) => {
  if (value.trim()) selectedCategory.value = null;
});

/* The wall. Vue renders one cell for every quiz and never takes one away; which cells show,
   and how they come and go is done here, on the cells
   themselves, so a card that leaves can fall off the wall while the rest close the gap. */
const wall = ref(null);
const bar = ref(null);
let still = false;
let cells = [];

const allCells = () =>
  wall.value ? [...wall.value.querySelectorAll(".stage-wall-cell")] : [];

// The cells that are on the wall now, in reading order.
const measure = () => {
  cells = allCells()
    .filter((el) => !el.hidden && !el.classList.contains("stage-wall-leaving"))
    .map((el) => ({ el }));
};

const applyFilter = (animate) => {
  if (!wall.value) return;
  const byId = new Map(publicQuizzes.value.map((quiz) => [quiz.id, quiz]));
  const all = allCells();
  const before = new Map(
    all
      .filter((el) => !el.hidden)
      .map((el) => [el, [el.offsetLeft, el.offsetTop, el.offsetWidth]])
  );
  const fresh = new Set();
  all.forEach((el) => {
    const quiz = byId.get(el.dataset.id);
    const show = !!quiz && matches(quiz);
    if (!show && !el.hidden) {
      const was = before.get(el);
      const box = el.getBoundingClientRect();
      if (
        animate &&
        !still &&
        was &&
        box.top < window.innerHeight &&
        box.bottom > 0
      ) {
        // The cards that match stay; the rest let go of the wall and fall.
        el.classList.add("stage-wall-leaving");
        Object.assign(el.style, {
          position: "absolute",
          left: `${was[0]}px`,
          top: `${was[1]}px`,
          width: `${was[2]}px`,
        });
        el.animate(
          [
            { transform: "none", opacity: 1 },
            {
              transform: `translateY(${180 + Math.random() * 160}px) rotateZ(${
                (Math.random() - 0.5) * 50
              }deg) rotateX(-50deg)`,
              opacity: 0,
            },
          ],
          {
            duration: 420 + Math.random() * 180,
            easing: "cubic-bezier(.5,0,.9,.4)",
          }
        ).onfinish = () => {
          el.hidden = true;
          el.classList.remove("stage-wall-leaving");
          Object.assign(el.style, {
            position: "",
            left: "",
            top: "",
            width: "",
          });
        };
      } else el.hidden = true;
    } else if (show && el.hidden) {
      el.hidden = false;
      fresh.add(el);
    }
  });
  // A wall that just changed is read from its top.
  if (animate && bar.value) {
    const top =
      wall.value.getBoundingClientRect().top +
      window.scrollY -
      (88 + bar.value.offsetHeight + 26);
    if (window.scrollY > top) window.scrollTo({ top, behavior: "instant" });
  }
  measure();
  if (!animate || still) return;
  cells.forEach((cell, place) => {
    const card = cell.el.firstElementChild;
    const was = before.get(cell.el);
    if (fresh.has(cell.el))
      card.animate(
        [
          { transform: "translateY(60px) rotateX(-55deg)", opacity: 0 },
          { transform: "none", opacity: 1 },
        ],
        {
          duration: 480,
          delay: Math.min(place, 14) * 22,
          easing: "cubic-bezier(.2,1.2,.3,1)",
          fill: "backwards",
        }
      );
    else if (
      was &&
      (was[0] !== cell.el.offsetLeft || was[1] !== cell.el.offsetTop)
    )
      card.animate(
        [
          {
            transform: `translate(${was[0] - cell.el.offsetLeft}px, ${
              was[1] - cell.el.offsetTop
            }px)`,
          },
          { transform: "none" },
        ],
        { duration: 520, easing: "cubic-bezier(.2,.9,.2,1)" }
      );
  });
};

watch([searchQuery, selectedCategory], () => applyFilter(true), {
  flush: "post",
});
watch(publicQuizzes, () => nextTick(() => applyFilter(false)));

onMounted(() => {
  still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  applyFilter(false);
});
</script>

<style scoped>
.stage-wall {
  position: relative;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
  align-content: start;
  gap: 30px 22px;
  min-height: 60vh;
  padding: 14px 0 60px;
  perspective: 1250px;
}

/* Each cell is its own small stage, so a card that lifts comes straight towards the reader
   wherever it hangs on the wall. */
.stage-wall-cell {
  perspective: 1250px;
}

.stage-wall-cell[hidden] {
  display: none;
}

.stage-wall-leaving {
  z-index: 3;
  pointer-events: none;
}

.stage-wall-cell :deep(article) {
  height: 100%;
  transition:
    translate 0.28s cubic-bezier(0.2, 1.3, 0.3, 1),
    box-shadow 0.25s;
}

.stage-wall-cell :deep(h3) {
  font-size: 0.95rem;
}

.stage-wall-cell:hover,
.stage-wall-cell:focus-within {
  z-index: 5;
}

/* the card you point at comes off the wall towards you */
.stage-wall-cell:hover :deep(article),
.stage-wall-cell:focus-within :deep(article) {
  translate: 0 -8px 70px;
  box-shadow: 9px 11px 0 var(--jv-ink);
}

@media (max-width: 860px) {
  .stage-wall {
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    gap: 24px 14px;
  }

  .stage-wall-cell :deep([data-stage-ui]) {
    min-width: 0;
    padding: 0.6em 0.3em;
    font-size: 0.72rem;
  }
}
</style>
