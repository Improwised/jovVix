<script setup>
import { computed, ref, watch, watchEffect } from "vue";
import { onClickOutside } from "@vueuse/core";
import {
  ChevronDown,
  Filter,
  Image as ImageIcon,
  Search,
  Sparkles,
  X,
} from "lucide-vue-next";
import { usePush } from "notivue";
import { readApiError } from "@/composables/apiError";
import { useDialogFocus } from "@/composables/useDialogFocus";
import { useMenuKeyboard } from "@/composables/useMenuKeyboard";
import AdminQuizListCard from "@/components/quiz-list/AdminQuizListCard.vue";
import ShareQuizModal from "@/components/Quiz/ShareQuizModal.vue";
import GenerateWithAiModal from "@/components/Quiz/GenerateWithAiModal.vue";
import { useListUserstore } from "~/store/userlist";
import { useSessionStore } from "~~/store/session";
import { useUsersStore } from "~~/store/users";
import NavigationLink from "@/components/common/NavigationLink.vue";
import { Skeleton } from "@/components/ui/skeleton";

definePageMeta({
  layout: "empty",
  middleware: async (to) => {
    const { apiUrl } = useRuntimeConfig().public;
    const requestHeaders = useRequestHeaders(["cookie"]);

    try {
      const who = await $fetch(`${apiUrl}/user/who`, {
        method: "GET",
        credentials: "include",
        headers: requestHeaders,
      });

      const role = who?.data?.role;
      if (role && role !== "guest-user") {
        return;
      }
    } catch (error) {
      console.log("unauthenticated visitor on the quiz list", error.message);
    }

    return navigateTo(
      `/account/login?returnTo=${encodeURIComponent(to.fullPath)}`
    );
  },
});

useSeoMeta({
  title: "Quiz Library - jovVix",
  description: "Browse and manage all the quizzes you have created on jovVix.",
  robots: "noindex, nofollow",
});

const url = useRuntimeConfig().public;
const headers = useRequestHeaders(["cookie"]);
const toast = usePush();
const router = useRouter();
const route = useRoute();
const { pickCoverImage } = useCoverImage();
const sessionStore = useSessionStore();
const listUserStore = useListUserstore();
const usersStore = useUsersStore();

const canCreatePublicQuiz = computed(
  () => !!usersStore.userData?.canCreatePublicQuiz
);

const searchQuery = ref("");
const startingQuizId = ref("");
const shareModalOpen = ref(false);
const shareQuizId = ref("");
const deleteModalOpen = ref(false);
const quizPendingDelete = ref(null);
const createQuizOpen = ref(false);
const createQuizPanel = ref(null);
useDialogFocus(createQuizPanel, createQuizOpen);
const generateAiOpen = ref(false);
const createQuizPending = ref(false);
const coverImageName = ref("");
const processingCover = ref(false);
const createQuizForm = ref({
  title: "",
  description: "",
  is_public: false,
  category_id: "",
  cover_image: "",
});
const selectedFilter = ref("All Quiz");
const filterOpen = ref(false);
const filterMenuRef = ref(null);
const filterOptions = [
  "All Quiz",
  "My Quizzes",
  "Shared By Me",
  "Shared With Me",
];
const visibilityFilter = ref("Private");
const visibilityOptions = ["Private", "Public"];

const { coverUrl, fallbackUrl, tiltClass } = useQuizCover();
const quizGridClass =
  "grid items-start justify-items-center gap-7 sm:grid-cols-2 sm:gap-8 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 xl:gap-7";
const loadingCardVisibility = [
  "flex",
  "hidden sm:flex",
  "hidden lg:flex",
  "hidden xl:flex",
  "hidden 2xl:flex",
];

const emptyState = computed(() => {
  if (selectedFilter.value === "My Quizzes") {
    return {
      title: "No Quiz Created By You!",
      message: "Create your first quiz.",
      showCreateAction: true,
    };
  }

  if (selectedFilter.value === "Shared By Me") {
    return {
      title: "No Quiz Shared By You!",
      message: "Share your first quiz.",
      showCreateAction: false,
    };
  }

  if (selectedFilter.value === "Shared With Me") {
    return {
      title: "No Quiz Is Shared With You!",
      message: "Ask someone to share a quiz with you.",
      showCreateAction: false,
    };
  }

  return {
    title: "No Quizzes Yet!",
    message: "Create your first quiz, or ask someone to share one with you.",
    showCreateAction: true,
  };
});

const quizListOptions = {
  method: "GET",
  headers: headers,
  mode: "cors",
  credentials: "include",
};

const {
  data: ownQuizList,
  pending: ownPending,
  error: ownError,
  refresh: refreshOwn,
} = useFetch(`${url.apiUrl}/quizzes`, quizListOptions);

const {
  data: sharedByMeList,
  pending: sharedByMePending,
  error: sharedByMeError,
  refresh: refreshSharedByMe,
} = useFetch(`${url.apiUrl}/shared_quizzes?type=shared_by_me`, quizListOptions);

const {
  data: sharedWithMeList,
  pending: sharedWithMePending,
  error: sharedWithMeError,
  refresh: refreshSharedWithMe,
} = useFetch(
  `${url.apiUrl}/shared_quizzes?type=shared_with_me`,
  quizListOptions
);

const quizPending = computed(
  () => ownPending.value || sharedByMePending.value || sharedWithMePending.value
);

const quizError = computed(
  () => ownError.value || sharedByMeError.value || sharedWithMeError.value
);

const hasAnyQuiz = computed(() =>
  [ownQuizList, sharedByMeList, sharedWithMeList].some(
    (list) => list.value?.data?.length > 0
  )
);

const refresh = () =>
  Promise.all([refreshOwn(), refreshSharedByMe(), refreshSharedWithMe()]);

const { data: categoriesData } = useFetch(`${url.apiUrl}/categories`, {
  method: "GET",
  headers: headers,
  credentials: "include",
});
const categories = computed(() => categoriesData.value?.data || []);

// Category and cover image only apply to public quizzes; drop them if the
// admin unticks the checkbox after filling them in.
watch(
  () => createQuizForm.value.is_public,
  (isPublic) => {
    if (!isPublic) {
      createQuizForm.value.category_id = "";
      createQuizForm.value.cover_image = "";
      coverImageName.value = "";
    }
  }
);

watchEffect(() => {
  if (quizError.value?.data?.code === 401) {
    navigateTo(
      `/account/login?returnTo=${encodeURIComponent(route.fullPath)}`,
      { replace: true }
    );
  }
});

watchEffect(() => {
  if (route.query.create === "1") {
    createQuizOpen.value = true;
  }
});

watchEffect(() => {
  if (route.query.generate === "1") {
    generateAiOpen.value = true;
  }
});

const formatCreatedAt = (value) => {
  if (!value) return "Created recently";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Created recently";

  return `Created ${new Intl.DateTimeFormat("en", {
    month: "short",
    day: "2-digit",
    year: "numeric",
  }).format(date)}`;
};

const rawQuizzes = computed(() => {
  const own = ownQuizList.value?.data || [];
  const byMe = sharedByMeList.value?.data || [];
  const withMe = sharedWithMeList.value?.data || [];

  if (selectedFilter.value === "My Quizzes") return own;
  if (selectedFilter.value === "Shared By Me") return byMe;
  if (selectedFilter.value === "Shared With Me") return withMe;

  const seen = new Set();

  return [...own, ...byMe, ...withMe]
    .filter((quiz) => !seen.has(quiz.id) && seen.add(quiz.id))
    .sort(
      (a, b) =>
        new Date(b.created_at) - new Date(a.created_at) ||
        a.id.localeCompare(b.id)
    );
});

const quizzes = computed(() =>
  rawQuizzes.value.map((quiz) => ({
    id: quiz.id,
    title: quiz.title,
    description: quiz.description?.String || "",
    createdAt: formatCreatedAt(quiz.created_at),
    questionCount: quiz.total_questions || 0,
    image: coverUrl(quiz),
    fallback: fallbackUrl(quiz),
    tiltClass: tiltClass(quiz),
    viewUrl: `/admin/quiz/list-quiz/${quiz.id}`,
    isPublic: !!quiz.is_public,
  }))
);

const visibilityCounts = computed(() => {
  const list = quizzes.value;
  const publicCount = list.filter((quiz) => quiz.isPublic).length;

  return {
    Private: list.length - publicCount,
    Public: publicCount,
  };
});

const filteredQuizzes = computed(() => {
  const query = searchQuery.value.trim().toLowerCase();
  const isPublicWanted = visibilityFilter.value === "Public";

  return quizzes.value.filter((quiz) => {
    if (quiz.isPublic !== isPublicWanted) return false;
    if (!query) return true;

    return (
      quiz.title.toLowerCase().includes(query) ||
      quiz.description.toLowerCase().includes(query)
    );
  });
});

const noResultsMessage = computed(() => {
  if (searchQuery.value.trim()) return "No quizzes matched your search.";

  return visibilityFilter.value === "Public"
    ? "No public quizzes here yet."
    : "No private quizzes here yet.";
});

const handleStartQuiz = async (quizId) => {
  try {
    startingQuizId.value = quizId;
    const response = await $fetch(
      `${url.apiUrl}/quizzes/${quizId}/demo_session`,
      {
        method: "POST",
        credentials: "include",
        headers: {
          Accept: "application/json",
        },
      }
    );

    const activeQuizId = response?.data;
    if (!activeQuizId) {
      toast.error("Error while starting quiz.");
      return;
    }

    const startedQuiz = quizzes.value.find((q) => q.id === quizId);
    if (startedQuiz?.title) {
      sessionStore.setActiveQuizTitle(startedQuiz.title);
    }

    listUserStore.removeAllUsers();
    setSocketObject(null);
    router.push(`/admin/arrange/${activeQuizId}`);

    setTimeout(() => {
      sessionStore.setSession(activeQuizId);
    }, 1000);
  } catch (error) {
    toast.error(readApiError(error, "Error while starting quiz."));
  } finally {
    startingQuizId.value = "";
  }
};

const handleShareQuiz = (quiz) => {
  shareQuizId.value = quiz.id;
  shareModalOpen.value = true;
};

const deleteQuizMessage = computed(() => {
  const title = quizPendingDelete.value?.title;
  return `Deleting ${
    title ? `"${title}"` : "this quiz"
  } also removes its questions, every session hosted from it, and all player scores and responses. This cannot be undone.`;
});

const handleDeleteQuiz = (quiz) => {
  quizPendingDelete.value = quiz;
  deleteModalOpen.value = true;
};

const confirmDeleteQuiz = async () => {
  const quizId = quizPendingDelete.value?.id;
  if (!quizId) return;

  try {
    await $fetch(`${url.apiUrl}/quizzes/${quizId}`, {
      method: "DELETE",
      headers: headers,
      credentials: "include",
    });
    toast.success("Quiz deleted successfully.");
    refresh();
  } catch (error) {
    console.error("Failed to delete quiz", error);
    toast.error(
      error?.data?.message || error?.message || "Failed to delete quiz."
    );
  } finally {
    quizPendingDelete.value = null;
  }
};

const handleSelectFilter = (option) => {
  selectedFilter.value = option;
  filterOpen.value = false;
};

const closeFilter = () => {
  filterOpen.value = false;
};

onClickOutside(filterMenuRef, closeFilter);
const filterMenuKeys = useMenuKeyboard(filterMenuRef, filterOpen);

const closeCreateQuizModal = () => {
  createQuizOpen.value = false;
  createQuizForm.value = {
    title: "",
    description: "",
    is_public: false,
    category_id: "",
    cover_image: "",
  };
  coverImageName.value = "";
  if (route.query.create === "1") {
    router.replace({ path: route.path, query: {} });
  }
};

const setGenerateAiOpen = (open) => {
  generateAiOpen.value = open;
  if (!open && route.query.generate === "1") {
    const query = { ...route.query };
    delete query.generate;
    router.replace({ path: route.path, query });
  }
};

// Closed directly rather than through setGenerateAiOpen: its query strip is a
// router.replace on this route, which would cancel the push to the new quiz.
const onAiQuizCreated = (quizId) => {
  generateAiOpen.value = false;
  router.push(`/admin/quiz/list-quiz/${quizId}`);
};

const handleCoverImage = async (event) => {
  processingCover.value = true;
  const picked = await pickCoverImage(event).finally(() => {
    processingCover.value = false;
  });
  if (!picked) return;
  createQuizForm.value.cover_image = picked.dataUrl;
  coverImageName.value = picked.name;
};

const removeCoverImage = () => {
  createQuizForm.value.cover_image = "";
  coverImageName.value = "";
};

const handleCreateQuiz = async () => {
  try {
    createQuizPending.value = true;
    const response = await $fetch(`${url.apiUrl}/quizzes`, {
      method: "POST",
      headers: {
        Accept: "application/json",
      },
      body: createQuizForm.value,
      credentials: "include",
    });

    const quizId = response?.data;
    if (!quizId) {
      toast.error("Error while creating quiz.");
      return;
    }

    toast.success("Quiz created successfully.");
    closeCreateQuizModal();
    router.push(`/admin/quiz/list-quiz/${quizId}`);
  } catch (error) {
    toast.error(
      error?.data?.data ||
        error?.data?.message ||
        error?.message ||
        "Error while creating quiz."
    );
  } finally {
    createQuizPending.value = false;
  }
};
</script>

<template>
  <main
    class="flex min-h-screen flex-col gap-8 bg-jv-canvas px-4 py-5 sm:gap-10 sm:px-6 md:px-8 md:py-6"
  >
    <div
      class="flex flex-col gap-5 md:flex-row md:items-start md:justify-between"
    >
      <div class="min-w-0">
        <h1
          class="font-headings text-[38px] leading-none text-jv-ink min-[420px]:text-[44px] sm:text-[52px] md:text-[56px]"
        >
          Quiz List
        </h1>
        <div
          class="ml-1 mt-1 h-3 w-24 rounded-full border-b-[3px] border-jv-yellow sm:ml-2 sm:w-28"
          aria-hidden="true"
        ></div>
      </div>
      <div class="flex w-full flex-col gap-3 sm:w-fit sm:flex-row md:mt-1">
        <!-- A host with no quizzes is new; AI needs a provider key first. -->
        <NavigationLink
          v-if="hasAnyQuiz"
          url-name="Generate with AI"
          class="w-full bg-jv-yellow py-2 font-[500] sm:w-fit"
          @click="setGenerateAiOpen(true)"
        >
          <Sparkles class="size-[18px]" :stroke-width="2.4" />
        </NavigationLink>
        <NavigationLink
          url-name="Create Quiz"
          class="w-full bg-jv-coral py-2 font-[500] text-white sm:w-fit"
          @click="createQuizOpen = true"
        />
      </div>
    </div>

    <div
      class="grid gap-3 sm:gap-4 md:grid-cols-[minmax(0,1fr)_minmax(280px,448px)] md:items-center md:justify-between"
    >
      <div class="flex flex-wrap items-center gap-3">
        <div
          ref="filterMenuRef"
          class="relative w-full sm:w-fit"
          @keydown="filterMenuKeys.onKeydown"
          @focusout="filterMenuKeys.onFocusout"
        >
          <button
            type="button"
            class="inline-flex h-11 w-full rotate-[-1deg] items-center justify-between gap-2 jv-border-rough bg-jv-white px-3 text-[16px] font-semibold text-jv-ink shadow-brutal-sm sm:h-12 sm:w-fit sm:justify-start sm:px-4 sm:text-[18px]"
            :aria-expanded="filterOpen"
            aria-haspopup="listbox"
            @click="filterOpen = !filterOpen"
          >
            <span class="flex min-w-0 items-center gap-2">
              <Filter
                class="size-5 shrink-0 text-jv-coral"
                :stroke-width="2.2"
              />
              <span class="truncate">{{ selectedFilter }}</span>
            </span>
            <ChevronDown
              class="size-4 shrink-0 text-jv-ink/60 transition-transform"
              :class="filterOpen ? 'rotate-180' : ''"
              :stroke-width="2.4"
            />
          </button>

          <div
            v-if="filterOpen"
            class="absolute left-0 top-[52px] z-30 w-full min-w-[190px] rotate-[1deg] jv-border-rough bg-jv-white p-2 shadow-brutal-sm sm:top-14 sm:w-52"
            role="listbox"
          >
            <button
              v-for="option in filterOptions"
              :key="option"
              type="button"
              class="block w-full rounded-[6px] px-3 py-2 text-left text-[15px] font-semibold text-jv-ink transition-colors hover:bg-jv-yellow/40"
              :class="option === selectedFilter ? 'bg-jv-yellow/60' : ''"
              role="option"
              :aria-selected="option === selectedFilter"
              @click="handleSelectFilter(option)"
            >
              {{ option }}
            </button>
          </div>
        </div>

        <div
          class="flex h-11 w-full items-center gap-1 rotate-[0.6deg] jv-border-rough bg-jv-white p-1 shadow-brutal-sm sm:h-12 sm:w-fit"
          role="group"
          aria-label="Filter by visibility"
        >
          <button
            v-for="option in visibilityOptions"
            :key="option"
            type="button"
            class="flex-1 rounded-[6px] px-3 py-1.5 text-[14px] font-semibold text-jv-ink transition-colors hover:bg-jv-yellow/40 sm:flex-none sm:text-[15px]"
            :class="option === visibilityFilter ? 'bg-jv-yellow/60' : ''"
            :aria-pressed="option === visibilityFilter"
            @click="visibilityFilter = option"
          >
            {{ option }}
            <span class="text-jv-ink/50">{{ visibilityCounts[option] }}</span>
          </button>
        </div>
      </div>

      <label
        class="jv-focus-within flex h-11 min-w-0 rotate-[1deg] items-center gap-2.5 jv-border-rough bg-jv-white px-3 shadow-brutal-sm sm:h-12 sm:gap-3 sm:px-4"
      >
        <Search class="size-5 shrink-0 text-jv-ink/40" :stroke-width="2.4" />
        <input
          v-model="searchQuery"
          type="search"
          aria-label="Search quizzes"
          class="h-full min-w-0 flex-1 bg-transparent text-[15px] text-jv-ink outline-none placeholder:text-jv-ink/45 sm:text-[17px]"
          placeholder="Search by name or keyword..."
        />
      </label>
    </div>

    <section v-if="quizPending">
      <p class="sr-only" role="status">Loading quizzes…</p>
      <div :class="quizGridClass" aria-hidden="true">
        <div
          v-for="visibility in loadingCardVisibility"
          :key="visibility"
          class="jv-border-rough min-h-[360px] w-full max-w-[260px] flex-col bg-jv-white p-3.5 shadow-brutal-sm"
          :class="visibility"
        >
          <div class="border border-jv-ink/20 bg-jv-slate p-1.5">
            <Skeleton
              class="aspect-[5/4] w-full rounded-none bg-jv-ink/10 motion-reduce:animate-none"
            />
          </div>
          <div class="mt-3.5 flex min-h-11 items-start justify-between gap-3">
            <Skeleton
              class="h-5 w-2/3 bg-jv-ink/10 motion-reduce:animate-none"
            />
            <Skeleton
              class="size-7 rounded-none bg-jv-ink/10 motion-reduce:animate-none"
            />
          </div>
          <div
            class="mt-3 flex justify-between gap-2 border-y border-dashed border-jv-ink/20 py-2.5"
          >
            <Skeleton
              class="h-3 w-1/3 bg-jv-ink/10 motion-reduce:animate-none"
            />
            <Skeleton
              class="h-3 w-1/3 bg-jv-ink/10 motion-reduce:animate-none"
            />
          </div>
          <div class="mt-auto grid grid-cols-2 gap-1.5 pt-3.5">
            <Skeleton
              v-for="action in 2"
              :key="action"
              class="h-8 rounded-full bg-jv-ink/10 motion-reduce:animate-none"
            />
          </div>
        </div>
      </div>
    </section>

    <div
      v-else-if="quizError"
      class="jv-border-rough bg-jv-white p-5 text-[18px] font-semibold text-jv-coral shadow-brutal-sm"
    >
      {{ quizError.message }}
    </div>

    <section
      v-else-if="quizzes.length < 1"
      class="grid min-h-[320px] place-items-center px-2 text-center sm:min-h-[420px]"
    >
      <div class="max-w-md py-8">
        <h2
          class="font-headings text-[28px] leading-tight text-jv-ink sm:text-[34px]"
        >
          {{ emptyState.title }}
        </h2>
        <p class="mt-2 text-[17px] text-jv-muted">
          {{ emptyState.message }}
        </p>
        <div
          v-if="emptyState.showCreateAction"
          class="flex flex-wrap justify-center gap-3"
        >
          <NavigationLink
            url-name="Create Quiz"
            class="bg-jv-coral text-white font-[500] py-2"
            @click="createQuizOpen = true"
          />
          <NavigationLink
            url="/quizzes"
            url-name="Host a ready-made quiz"
            class="bg-jv-yellow font-[500] py-2"
          />
        </div>
      </div>
    </section>

    <section
      v-else-if="filteredQuizzes.length < 1"
      class="jv-border-rough bg-jv-white p-5 text-[18px] font-semibold text-jv-muted shadow-brutal-sm"
    >
      {{ noResultsMessage }}
    </section>

    <section v-else :class="quizGridClass">
      <AdminQuizListCard
        v-for="quiz in filteredQuizzes"
        :key="quiz.id"
        :title="quiz.title"
        :created-at="quiz.createdAt"
        :question-count="quiz.questionCount"
        :image="quiz.image"
        :fallback="quiz.fallback"
        :tilt-class="quiz.tiltClass"
        :view-url="quiz.viewUrl"
        :starting="startingQuizId === quiz.id"
        @start-quiz="handleStartQuiz(quiz.id)"
        @share="handleShareQuiz(quiz)"
        @delete="handleDeleteQuiz(quiz)"
      />
    </section>

    <Teleport to="body">
      <div
        v-if="createQuizOpen"
        class="fixed inset-0 z-50 grid place-items-center bg-jv-ink/35 px-4 py-6 backdrop-blur-[2px]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-quiz-title"
        @click.self="closeCreateQuizModal"
        @keydown.esc="closeCreateQuizModal"
      >
        <form
          ref="createQuizPanel"
          class="w-full max-w-[680px] rotate-[-0.4deg] border-[4px] border-jv-ink bg-jv-white shadow-brutal-lg"
          @submit.prevent="handleCreateQuiz"
        >
          <div
            class="flex items-center justify-between gap-4 border-b-[3px] border-jv-ink bg-jv-ink px-5 py-4 text-jv-white sm:px-6"
          >
            <h2
              id="create-quiz-title"
              class="font-body text-[24px] font-black leading-none text-jv-white sm:text-[28px]"
            >
              Create New Quiz
            </h2>
            <button
              type="button"
              data-dialog-close
              class="grid size-9 place-items-center text-jv-white transition-transform hover:rotate-[6deg]"
              aria-label="Close create quiz modal"
              @click="closeCreateQuizModal"
            >
              <X class="size-6" :stroke-width="2.4" />
            </button>
          </div>

          <div class="grid gap-5 px-5 py-6 sm:px-8">
            <label class="grid gap-2">
              <span
                class="text-[13px] font-black uppercase tracking-[0.16em] text-jv-ink"
              >
                Quiz Title <span class="text-jv-coral">*</span>
              </span>
              <input
                v-model.trim="createQuizForm.title"
                type="text"
                class="h-14 border-[3px] border-jv-ink bg-jv-canvas px-4 text-[17px] font-semibold text-jv-ink transition-shadow focus:shadow-brutal-sm"
              />
            </label>

            <label class="grid gap-2">
              <span
                class="text-[13px] font-black uppercase tracking-[0.16em] text-jv-ink"
              >
                Quiz Description
              </span>
              <textarea
                v-model.trim="createQuizForm.description"
                maxlength="150"
                rows="5"
                class="resize-none border-[3px] border-jv-ink bg-jv-canvas px-4 py-3 text-[17px] font-semibold text-jv-ink transition-shadow focus:shadow-brutal-sm"
              ></textarea>
            </label>

            <label
              v-if="canCreatePublicQuiz"
              class="flex cursor-pointer items-start gap-3 jv-border-rough bg-jv-canvas p-4"
            >
              <input
                v-model="createQuizForm.is_public"
                type="checkbox"
                class="mt-1 size-5 shrink-0 cursor-pointer accent-jv-coral"
              />
              <span class="flex flex-col gap-1">
                <span
                  class="text-[14px] font-black uppercase tracking-[0.14em] text-jv-ink"
                >
                  Make this quiz public
                </span>
                <span class="text-[14px] font-medium text-jv-muted">
                  Public quizzes appear on the public quizzes page. Anyone can
                  discover them.
                </span>
              </span>
            </label>

            <div
              v-if="canCreatePublicQuiz && createQuizForm.is_public"
              class="grid gap-5 sm:grid-cols-2 sm:gap-x-8"
            >
              <label class="grid content-start gap-2">
                <span
                  class="text-[13px] font-black uppercase tracking-[0.16em] text-jv-ink"
                >
                  Category
                </span>
                <select
                  v-model="createQuizForm.category_id"
                  class="h-14 border-[3px] border-jv-ink bg-jv-canvas px-4 text-[16px] font-semibold text-jv-ink transition-shadow focus:shadow-brutal-sm"
                >
                  <option value="">No category (shows under "Other")</option>
                  <option
                    v-for="category in categories"
                    :key="category.id"
                    :value="category.id"
                  >
                    {{ category.name }}
                  </option>
                </select>
              </label>

              <div class="grid content-start gap-2">
                <span
                  class="text-[13px] font-black uppercase tracking-[0.16em] text-jv-ink"
                >
                  Cover Image
                </span>
                <label
                  v-if="!createQuizForm.cover_image"
                  class="jv-focus-within flex h-14 cursor-pointer items-center justify-center gap-2 border-[3px] border-dashed border-jv-ink/40 bg-jv-canvas px-4 text-[15px] font-semibold text-jv-muted transition-colors hover:bg-jv-yellow/20"
                >
                  <ImageIcon class="size-4 shrink-0" :stroke-width="2.3" />
                  <span class="truncate">{{
                    processingCover ? "Processing image…" : "Upload cover image"
                  }}</span>
                  <input
                    type="file"
                    class="sr-only"
                    accept="image/*"
                    :disabled="processingCover"
                    @change="handleCoverImage"
                  />
                </label>
                <div
                  v-else
                  class="flex h-14 items-center gap-3 border-[3px] border-jv-ink bg-jv-canvas px-3"
                >
                  <NuxtImg
                    :src="createQuizForm.cover_image"
                    alt="Cover image preview"
                    class="h-10 w-14 shrink-0 border-2 border-jv-ink object-cover"
                  />
                  <span
                    class="min-w-0 flex-1 truncate text-[14px] font-semibold text-jv-ink"
                  >
                    {{ coverImageName }}
                  </span>
                  <button
                    type="button"
                    class="grid size-8 shrink-0 place-items-center text-jv-ink transition-colors hover:text-jv-coral"
                    aria-label="Remove cover image"
                    @click="removeCoverImage"
                  >
                    <X class="size-4" :stroke-width="2.4" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div
            class="flex flex-col-reverse gap-3 border-t-[3px] border-jv-ink bg-jv-canvas px-5 py-4 sm:flex-row sm:justify-end sm:px-8"
          >
            <NavigationLink
              url-name="Cancel"
              class="bg-jv-white font-[500]"
              @click="closeCreateQuizModal"
            />
            <NavigationLink
              type="submit"
              url-name="Create Quiz"
              class="bg-jv-mint font-[500]"
            />
          </div>
        </form>
      </div>
    </Teleport>

    <ShareQuizModal v-model="shareModalOpen" :quiz-id="shareQuizId" />
    <GenerateWithAiModal
      mode="create"
      :model-value="generateAiOpen"
      @update:model-value="setGenerateAiOpen"
      @created="onAiQuizCreated"
    />
    <DeleteDialog
      v-model="deleteModalOpen"
      title="Delete quiz"
      :message="deleteQuizMessage"
      confirm-label="Delete quiz"
      @confirm-delete="confirmDeleteQuiz"
    />
  </main>
</template>
