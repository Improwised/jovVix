<template>
  <section id="public-quiz" class="scroll-mt-6">
    <template v-if="trending">
      <div
        class="mb-4 sm:mb-5 flex flex-wrap items-center justify-between gap-3 sm:gap-4"
      >
        <h2
          class="flex items-center gap-3 font-headings text-[22px] leading-[1.15] text-jv-ink sm:text-[26px] md:text-[30px]"
        >
          <span
            class="grid size-7 shrink-0 place-items-center rounded-full border-[3px] border-jv-coral text-jv-coral sm:size-8"
          >
            <Compass class="size-4 sm:size-[18px]" :stroke-width="2.6" />
          </span>
          <span>Trending quizzes</span>
        </h2>
        <NavigationLink
          url="/quizzes"
          url-name="See all quizzes"
          variant="result"
        />
      </div>

      <p v-if="error" class="text-jv-muted">
        Public quizzes are unavailable right now.
      </p>
      <p v-else-if="!publicQuizzes.length" class="text-jv-muted" role="status">
        No trending quizzes yet.
      </p>
      <Carousel
        v-else
        :opts="{ align: 'start', loop: false, slidesToScroll: 'auto' }"
        class="group"
      >
        <CarouselContent class="-ml-6 pb-3 pt-4 sm:-ml-8">
          <CarouselItem
            v-for="(quiz, quizIndex) in publicQuizzes"
            :key="quiz.id"
            class="basis-[85%] pl-6 min-[480px]:basis-1/2 sm:pl-8 md:basis-1/3 lg:basis-1/4 xl:basis-1/6"
          >
            <PublicQuizCard
              :title="quiz.title"
              :image="coverUrl(quiz)"
              :fallback="fallbackUrl(quiz)"
              :tilt-class="tiltClass(quiz)"
              :eager="quizIndex === 0"
              :starting="startingQuizId === quiz.id"
              :launch-pending="Boolean(startingQuizId)"
              @start-quiz="handleStartQuiz(quiz.id)"
              @play-solo="handleStartQuiz(quiz.id, true)"
            />
          </CarouselItem>
        </CarouselContent>
        <CarouselPrevious class="jv-carousel-nav !left-2" />
        <CarouselNext class="jv-carousel-nav !right-2" />
      </Carousel>
    </template>

    <template v-else>
      <header
        class="mb-6 flex flex-col gap-4 sm:mb-7 md:flex-row md:items-end md:justify-between"
      >
        <div class="min-w-0">
          <h1
            class="font-headings text-[38px] leading-none text-jv-ink min-[420px]:text-[44px] sm:text-[52px] md:text-[56px]"
          >
            Public Quizzes
          </h1>
          <div
            class="ml-1 mt-1 h-3 w-24 rounded-full border-b-[3px] border-jv-yellow sm:ml-2 sm:w-28"
            aria-hidden="true"
          ></div>
          <p
            class="mt-4 max-w-2xl text-[15px] font-semibold text-jv-muted sm:text-[16px]"
          >
            Browse by category, then play a quiz solo or host it live with your
            own room.
          </p>
        </div>
        <label
          class="flex h-11 w-full min-w-0 rotate-[1deg] items-center gap-2.5 jv-border-rough bg-jv-white px-3 shadow-brutal-sm focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-jv-ink sm:h-12 sm:gap-3 sm:px-4 md:max-w-sm"
        >
          <Search
            class="size-5 shrink-0 text-jv-ink/40"
            :stroke-width="2.4"
            aria-hidden="true"
          />
          <span class="sr-only">Search public quizzes</span>
          <input
            v-model="searchQuery"
            type="search"
            class="h-full min-w-0 flex-1 bg-transparent text-[15px] text-jv-ink outline-none placeholder:text-jv-ink/45 sm:text-[17px]"
            placeholder="Search by title or category"
          />
        </label>
      </header>

      <NuxtLink
        to="/"
        class="mb-5 inline-flex w-fit items-center gap-2 rounded-full border-2 border-jv-ink bg-jv-white px-5 py-2 font-bold text-jv-ink shadow-brutal-sm transition-transform hover:-rotate-1 active:shadow-none"
        ><ArrowLeft class="size-4" />Back to home</NuxtLink
      >

      <div
        v-if="categoryOptions.length > 1"
        class="mb-5 flex flex-wrap gap-2 sm:mb-6 sm:gap-3 max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:overscroll-x-contain max-sm:pb-1"
        role="group"
        aria-label="Filter quizzes by category"
      >
        <button
          v-for="option in categoryOptions"
          :key="option.value ?? 'all'"
          type="button"
          class="shrink-0 rounded-full border-2 border-jv-ink bg-jv-white px-4 py-1.5 font-body text-[14px] font-bold text-jv-ink shadow-brutal-sm transition-transform hover:-rotate-1 sm:text-[15px]"
          :class="option.value === selectedCategory ? 'bg-jv-yellow' : ''"
          :aria-pressed="option.value === selectedCategory"
          @click="selectedCategory = option.value"
        >
          {{ option.name }}
        </button>
      </div>

      <p v-if="error" class="text-jv-muted">
        Public quizzes are unavailable right now.
      </p>
      <template v-else>
        <p v-if="categoryError" class="mb-4 text-jv-muted">
          Some categories could not be loaded. Showing the quizzes we could
          find.
        </p>
        <p v-if="!filteredQuizzes.length" class="text-jv-muted" role="status">
          {{ emptyMessage }}
        </p>
        <div
          v-else
          class="grid grid-cols-2 gap-x-4 gap-y-7 pt-4 sm:grid-cols-3 sm:gap-x-6 md:grid-cols-4 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6"
        >
          <PublicQuizCard
            v-for="(quiz, quizIndex) in filteredQuizzes"
            :key="quiz.id"
            :title="quiz.title"
            :image="coverUrl(quiz)"
            :fallback="fallbackUrl(quiz)"
            :tilt-class="tiltClass(quiz)"
            :eager="quizIndex === 0"
            :starting="startingQuizId === quiz.id"
            :launch-pending="Boolean(startingQuizId)"
            @start-quiz="handleStartQuiz(quiz.id)"
            @play-solo="handleStartQuiz(quiz.id, true)"
          />
        </div>
      </template>
    </template>
  </section>
</template>

<script setup>
import { usePush } from "notivue";
import { computed, ref, watch } from "vue";
import { ArrowLeft, Compass, Search } from "lucide-vue-next";
import PublicQuizCard from "@/components/landing/PublicQuizCard.vue";
import NavigationLink from "@/components/common/NavigationLink.vue";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "@/components/ui/carousel";
import {
  handleConsentRequired,
  isConsentRequired,
} from "@/composables/apiError";
import { useListUserstore } from "~/store/userlist";
import { useSessionStore } from "~~/store/session";
import { useUsersStore } from "~~/store/users";
const props = defineProps({ trending: Boolean });

const toast = usePush();
const router = useRouter();
const { apiUrl } = useRuntimeConfig().public;
const listUserStore = useListUserstore();
const sessionStore = useSessionStore();
const usersStore = useUsersStore();
const startingQuizId = ref("");
const searchQuery = ref("");
const normalizedSearch = computed(() => searchQuery.value.trim().toLowerCase());
const { data, error } = await useFetch(`${apiUrl}/quizzes/public`, {
  method: "GET",
  credentials: "include",
  query: props.trending ? { sort: "trending" } : undefined,
});

const { data: categories, error: categoryError } = props.trending
  ? { data: ref(null), error: ref(null) }
  : await useFetch(`${apiUrl}/categories`);

const publicQuizzes = computed(() => data.value?.data || []);

const { coverUrl, fallbackUrl, tiltClass } = useQuizCover();

const categoryNames = computed(() => {
  const names = new Set((categories.value?.data || []).map(({ name }) => name));
  for (const quiz of publicQuizzes.value) {
    names.add(nullableString(quiz.category_name) || "Other");
  }
  // Alphabetical, with the uncategorized "Other" group always last.
  return [...names].sort((a, b) => {
    if (a === "Other") return 1;
    if (b === "Other") return -1;
    return a.localeCompare(b);
  });
});

// `null` is the All filter, so a real category named "All" stays distinct.
const categoryOptions = computed(() => [
  { name: "All", value: null },
  ...categoryNames.value.map((name) => ({ name, value: name })),
]);
const selectedCategory = ref(null);

// Searching searches the whole catalog, so typing a query switches back to All.
watch(searchQuery, (value) => {
  if (value.trim()) selectedCategory.value = null;
});

const filteredQuizzes = computed(() => {
  const query = normalizedSearch.value;
  return publicQuizzes.value.filter((quiz) => {
    const category = nullableString(quiz.category_name) || "Other";
    if (
      selectedCategory.value !== null &&
      category !== selectedCategory.value
    ) {
      return false;
    }
    return (
      !query ||
      quiz.title.toLowerCase().includes(query) ||
      category.toLowerCase().includes(query)
    );
  });
});

const emptyMessage = computed(() => {
  if (normalizedSearch.value) return "No quizzes match your search.";
  if (selectedCategory.value !== null) {
    return "No public quizzes in this category yet.";
  }
  return "No public quizzes yet.";
});

// Logged-in visitors host immediately. Guests are routed to the host lobby with
// a sentinel session_id ("new") so the lobby can show the name-entry modal
// before creating their guest user and the public session.
const handleStartQuiz = async (quizId, solo = false) => {
  if (startingQuizId.value) return;
  startingQuizId.value = quizId;
  const startedQuiz = publicQuizzes.value.find((q) => q.id === quizId);
  if (startedQuiz?.title) {
    sessionStore.setActiveQuizTitle(startedQuiz.title);
  }
  try {
    let isLoggedIn = false;
    try {
      const who = await $fetch(`${apiUrl}/user/who`, {
        method: "GET",
        credentials: "include",
      });
      if (who?.data) {
        usersStore.setUserData({
          role: who.data.role,
          avatar: who.data.avatar,
          firstname: who.data.firstname,
          username: who.data.username,
          email: who.data.email,
          canCreatePublicQuiz: !!who.data.can_create_public_quiz,
        });
        isLoggedIn = who.data.role && who.data.role !== "guest-user";
      }
    } catch {
      // Not authenticated; treat as guest and let the host page collect a name.
    }

    if (!isLoggedIn) {
      await router.push(
        `/admin/arrange/new?public=1&quiz_id=${encodeURIComponent(quizId)}${solo ? "&mode=solo" : ""}`
      );
      return;
    }

    const response = await $fetch(
      `${apiUrl}/quizzes/${quizId}/public_session${solo ? "?mode=solo" : ""}`,
      {
        method: "POST",
        credentials: "include",
        headers: {
          Accept: "application/json",
        },
      }
    );

    const sessionId = response?.data;
    if (!sessionId) {
      toast.error("Error while starting quiz.");
      return;
    }

    listUserStore.removeAllUsers();
    setSocketObject(null);
    sessionStore.setSession(sessionId);
    // `public=1` preserves the public-session flow for a guest host.
    await router.push(
      `/admin/arrange/${sessionId}?public=1${solo ? "&mode=solo" : ""}`
    );
  } catch (error) {
    // A signed-in user who has not agreed to the current policy version
    // (consent flow on) goes to the consent page, then back here.
    if (isConsentRequired(error)) {
      handleConsentRequired(true);
      return;
    }
    toast.error(
      error?.data?.message || error?.message || "Error while starting quiz."
    );
  } finally {
    startingQuizId.value = "";
  }
};
</script>
