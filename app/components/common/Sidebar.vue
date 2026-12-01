<template>
  <!-- Desktop sidebar (lg and up) -->
  <aside
    class="hidden lg:flex bg-jv-ivory w-64 h-screen flex-col justify-between border-r-[4px] border-jv-ink px-6 py-5 overflow-y-auto"
  >
    <div class="flex flex-col gap-4">
      <NuxtLink
        to="/"
        class="flex items-center gap-2 text-[20px] sm:text-[22px] md:text-[24px] font-black tracking-[-0.5px] text-jv-ink no-underline w-[100px] lg:w-[180px] h-auto"
      >
        <NuxtImg
          src="/images/jovvix-logo.png"
          alt="jovVix"
          width="180"
          height="73"
          sizes="100px lg:180px"
          preload
        />
      </NuxtLink>

      <template v-if="mounted">
        <NavigationLink
          url="/admin/quiz/list-quiz?create=1"
          url-name="Create Quiz"
        >
          <Plus class="size-[18px]" />
        </NavigationLink>
        <!-- AI needs a provider key: offer it to signed-in hosts only. -->
        <NavigationLink
          v-if="isLoggedInAdmin"
          url="/admin/quiz/list-quiz?generate=1"
          url-name="Generate with AI"
          class="bg-jv-mint px-3 text-[13px] md:px-4 md:text-[15px]"
        >
          <Sparkles class="size-[18px]" />
        </NavigationLink>
      </template>
      <template v-else>
        <Skeleton class="h-12 w-full rounded-[12px] bg-jv-ink/10" />
        <Skeleton class="h-12 w-full rounded-[12px] bg-jv-ink/10" />
      </template>

      <nav class="mt-4 flex flex-col gap-1">
        <template v-if="mounted">
          <NavigationLink
            v-for="item in navItems"
            :key="item.url"
            :url="item.url"
            :url-name="item.label"
            :class="navItemClass(item)"
            class="relative flex gap-3 justify-start px-3 py-1.5 text-jv-ink/65 no-underline transition-transform group hover:text-jv-ink md:px-3 md:py-1.5"
          >
            <component
              :is="item.icon"
              class="size-5 shrink-0"
              :class="
                item.active
                  ? 'text-jv-coral'
                  : 'text-jv-ink/45 group-hover:text-jv-ink'
              "
              :stroke-width="2.3"
            />
            <span
              v-if="item.needsAttention"
              class="absolute right-3 top-1/2 size-2 -translate-y-1/2 rounded-full bg-jv-coral"
              aria-label="Email not verified"
            ></span>
          </NavigationLink>
        </template>
        <template v-else>
          <div
            v-for="i in 4"
            :key="i"
            class="flex items-center gap-3 px-3 py-1.5"
          >
            <Skeleton class="size-5 rounded-full bg-jv-ink/10" />
            <Skeleton class="h-4 w-24 bg-jv-ink/10" />
          </div>
        </template>
      </nav>
    </div>

    <div class="flex flex-col gap-4">
      <div v-if="!mounted" class="flex items-center gap-3 px-2 py-1">
        <Skeleton class="size-10 rounded-full bg-jv-ink/10" />
        <Skeleton class="h-4 flex-1 bg-jv-ink/10" />
        <Skeleton class="size-5 rounded-full bg-jv-ink/10" />
      </div>
      <div
        v-else-if="showAdminNav"
        class="flex items-center gap-3 jv-border-uneven bg-jv-white px-3 py-2 shadow-brutal-sm"
      >
        <NuxtImg
          :src="userAvatar"
          :alt="userName"
          width="40"
          height="40"
          loading="lazy"
          class="size-10 shrink-0 rounded-full border-[2px] border-jv-ink bg-jv-slate object-cover"
        />
        <span
          class="min-w-0 flex-1 truncate font-headings text-[15px] text-jv-ink"
        >
          {{ userName }}
        </span>
        <Popover v-model:open="desktopMenuOpen">
          <PopoverTrigger as-child>
            <NavigationLink
              type="button"
              aria-label="Profile menu"
              class="rounded-full bg-white !p-2 border-0 shadow-none hover:bg-jv-ink/10 text-sm sm:text-base"
            >
              <MoreVertical class="size-5" :stroke-width="2.4" />
            </NavigationLink>
          </PopoverTrigger>
          <PopoverContent
            align="end"
            side="top"
            :side-offset="8"
            class="w-44 bg-jv-white p-1.5 shadow-brutal"
          >
            <NavigationLink
              type="button"
              class="px-3 py-2 justify-start w-full bg-white !p-2 border-0 shadow-none text-sm hover:rotate-0 hover:bg-jv-coral hover:border-2 hover:jv-border-even hover:rounded-md"
              @click="handleDesktopLogout"
            >
              <LogOut class="size-4" :stroke-width="2.4" />
              <span class="text-sm">Log Out</span>
            </NavigationLink>
          </PopoverContent>
        </Popover>
      </div>
      <template v-else>
        <NavigationLink url="/account/login" url-name="Sign In" />
        <NavigationLink url="/account/register" url-name="Sign Up" />
      </template>
    </div>
  </aside>

  <!-- Mobile/Tablet header (md and below) -->
  <header
    class="lg:hidden sticky top-0 z-40 border-b-[3px] border-jv-ink bg-jv-ivory/95 px-4 sm:px-6 py-3 backdrop-blur"
  >
    <div class="flex items-center justify-between gap-3">
      <NuxtLink
        to="/"
        class="flex items-center gap-2 text-[20px] sm:text-[22px] md:text-[24px] font-black tracking-[-0.5px] text-jv-ink no-underline w-[120px] lg:w-[150px] h-auto"
      >
        <NuxtImg
          src="/images/jovvix-logo.png"
          alt="jovVix"
          width="150"
          height="61"
          sizes="120px lg:150px"
        />
      </NuxtLink>

      <button
        ref="menuToggle"
        type="button"
        class="grid size-10 place-items-center rounded-[10px] border-[3px] border-jv-ink bg-jv-yellow text-jv-ink shadow-brutal-sm active:shadow-none active:translate-x-[2px] active:translate-y-[2px] transition-transform"
        :aria-expanded="open"
        aria-label="Toggle navigation menu"
        aria-controls="mobile-nav"
        @click="open = !open"
      >
        <X v-if="open" class="size-5" :stroke-width="2.4" />
        <Menu v-else class="size-5" :stroke-width="2.4" />
      </button>
    </div>

    <nav
      v-show="open"
      id="mobile-nav"
      class="mt-4 grid grid-cols-1 min-[420px]:grid-cols-2 sm:grid-cols-3 gap-3"
    >
      <template v-if="mounted">
        <NuxtLink
          v-for="item in mobileNavItems"
          :key="item.url"
          :to="item.url"
          :class="[
            'inline-flex items-center justify-center gap-1.5 jv-border-uneven px-4 py-2 text-sm font-headings text-jv-ink no-underline shadow-brutal-sm',
            item.active ? 'bg-jv-yellow/70' : 'bg-jv-white',
          ]"
          @click="open = false"
        >
          <component
            :is="item.icon"
            v-if="item.icon"
            class="size-4"
            :stroke-width="2.4"
          />
          <span>{{ item.label }}</span>
          <span
            v-if="item.needsAttention"
            class="size-2 shrink-0 rounded-full bg-jv-coral"
            aria-label="Email not verified"
          ></span>
        </NuxtLink>
        <div
          v-if="showAdminNav"
          class="col-span-full mt-1 flex items-center gap-3 jv-border-uneven bg-jv-white px-3 py-2 shadow-brutal-sm"
        >
          <NuxtImg
            :src="userAvatar"
            :alt="userName"
            width="36"
            height="36"
            loading="lazy"
            class="size-9 shrink-0 rounded-full border-[2px] border-jv-ink bg-jv-slate object-cover"
          />
          <span
            class="min-w-0 flex-1 truncate font-headings text-[15px] text-jv-ink"
          >
            {{ userName }}
          </span>
          <Popover v-model:open="mobileMenuOpen">
            <PopoverTrigger as-child>
              <NavigationLink
                type="button"
                aria-label="Profile menu"
                class="rounded-full bg-white !p-2 border-0 shadow-none hover:bg-jv-ink/10 text-sm sm:text-base"
              >
                <MoreVertical class="size-5" :stroke-width="2.4" />
              </NavigationLink>
            </PopoverTrigger>
            <PopoverContent
              align="end"
              :side-offset="8"
              class="w-44 bg-jv-white p-1.5 shadow-brutal"
            >
              <NavigationLink
                type="button"
                class="px-3 py-2 justify-start w-full bg-white !p-2 border-0 shadow-none text-sm hover:rotate-0 hover:bg-jv-coral hover:border-2 hover:jv-border-even hover:rounded-md"
                @click="handleMobileLogout"
              >
                <LogOut class="size-4" :stroke-width="2.4" />
                <span class="text-sm">Log Out</span>
              </NavigationLink>
            </PopoverContent>
          </Popover>
        </div>
      </template>
      <template v-else>
        <div
          v-for="i in 4"
          :key="i"
          class="inline-flex items-center justify-center gap-1.5 jv-border-uneven bg-jv-white px-4 py-2 shadow-brutal-sm"
        >
          <Skeleton class="size-4 rounded-full bg-jv-ink/10" />
          <Skeleton class="h-3 w-16 bg-jv-ink/10" />
        </div>
        <div
          class="col-span-full mt-1 flex items-center gap-3 jv-border-uneven bg-jv-white px-3 py-2 shadow-brutal-sm"
        >
          <Skeleton class="size-9 rounded-full bg-jv-ink/10" />
          <Skeleton class="h-4 flex-1 bg-jv-ink/10" />
          <Skeleton class="size-5 rounded-full bg-jv-ink/10" />
        </div>
      </template>
    </nav>
  </header>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { onKeyStroke } from "@vueuse/core";
import {
  BarChart3,
  Compass,
  HelpCircle,
  Home,
  LogOut,
  Menu,
  MoreVertical,
  Plus,
  Sparkles,
  Tag,
  UserRound,
  X,
} from "lucide-vue-next";
import NavigationLink from "@/components/common/NavigationLink.vue";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { handleLogout, setUserDataStore } from "@/composables/auth";
import {
  refreshEmailVerified,
  useEmailVerified,
} from "@/composables/email_verification";
import { getAvatarUrlByName } from "@/composables/avatar";
import { useUsersStore } from "~~/store/users";

const route = useRoute();
const open = ref(false);
const desktopMenuOpen = ref(false);
const mobileMenuOpen = ref(false);
const menuToggle = ref(null);

// Escape closes the mobile menu and hands focus back to its toggle. A popover
// open inside the menu (profile actions) closes itself first.
onKeyStroke("Escape", () => {
  if (!open.value || mobileMenuOpen.value) return;
  open.value = false;
  menuToggle.value?.focus();
});

const mounted = ref(false);
const userDataStore = useUsersStore();
const emailVerified = useEmailVerified();

const isQuizListPage = computed(() =>
  route.path.startsWith("/admin/quiz/list-quiz")
);

const isAdminPage = computed(() => route.path.startsWith("/admin"));

const isLoggedInAdmin = computed(
  () => userDataStore.getUserData()?.role === "admin-user"
);

const showAdminNav = computed(
  () => isLoggedInAdmin.value || isQuizListPage.value || isAdminPage.value
);

const currentUser = computed(() => userDataStore.getUserData());

// Categories manage public-catalog grouping, so the nav item only shows for
// the configured public-quiz admins (same gate as the API enforces).
const canManageCategories = computed(
  () => !!currentUser.value?.canCreatePublicQuiz
);

const userName = computed(() => currentUser.value?.firstname || "Profile");

const userAvatar = computed(() =>
  getAvatarUrlByName(currentUser.value?.avatar)
);

const isActiveRoute = (url) => {
  if (url === "/") return route.path === "/";
  if (url === "/admin/quiz/list-quiz")
    return route.path.startsWith("/admin/quiz");
  if (url === "/admin/reports")
    return (
      route.path.startsWith("/admin/reports") ||
      route.path.startsWith("/room/report/")
    );
  if (url === "/admin/categories")
    return route.path.startsWith("/admin/categories");
  if (url === "/admin") return route.path === "/admin";

  return route.path === url;
};

const publicNavItems = computed(() => [
  { label: "Home", url: "/", icon: Home, active: isActiveRoute("/") },
  {
    label: "Public Quizzes",
    url: "/quizzes",
    icon: Compass,
    active: isActiveRoute("/quizzes"),
  },
]);

const navItems = computed(() => {
  if (showAdminNav.value) {
    return [
      ...publicNavItems.value,
      {
        label: "My Quizzes",
        url: "/admin/quiz/list-quiz",
        icon: HelpCircle,
        active: isActiveRoute("/admin/quiz/list-quiz"),
      },
      {
        label: "Reports",
        url: "/admin/reports",
        icon: BarChart3,
        active: isActiveRoute("/admin/reports"),
      },
      ...(canManageCategories.value
        ? [
            {
              label: "Categories",
              url: "/admin/categories",
              icon: Tag,
              active: isActiveRoute("/admin/categories"),
            },
          ]
        : []),
      {
        label: "Profile",
        url: "/admin",
        icon: UserRound,
        active: isActiveRoute("/admin"),
        needsAttention: emailVerified.value === false,
      },
    ];
  }

  return publicNavItems.value;
});

const mobileNavItems = computed(() => {
  if (showAdminNav.value) {
    return [
      ...publicNavItems.value,
      {
        label: "My Quizzes",
        url: "/admin/quiz/list-quiz",
        icon: HelpCircle,
        active: isActiveRoute("/admin/quiz/list-quiz"),
      },
      {
        label: "Reports",
        url: "/admin/reports",
        icon: BarChart3,
        active: isActiveRoute("/admin/reports"),
      },
      ...(canManageCategories.value
        ? [
            {
              label: "Categories",
              url: "/admin/categories",
              icon: Tag,
              active: isActiveRoute("/admin/categories"),
            },
          ]
        : []),
      {
        label: "Profile",
        url: "/admin",
        icon: UserRound,
        active: isActiveRoute("/admin"),
        needsAttention: emailVerified.value === false,
      },
      {
        label: "Create Quiz",
        url: "/admin/quiz/list-quiz?create=1",
        icon: Plus,
      },
      ...(isLoggedInAdmin.value
        ? [
            {
              label: "Generate with AI",
              url: "/admin/quiz/list-quiz?generate=1",
              icon: Sparkles,
            },
          ]
        : []),
    ];
  }

  return [
    ...publicNavItems.value,
    { label: "Enter Code", url: "/join" },
    { label: "Create Quiz", url: "/admin/quiz/list-quiz?create=1", icon: Plus },
    { label: "Sign In", url: "/account/login" },
    { label: "Sign Up", url: "/account/register" },
  ];
});

const navItemClass = (item) =>
  item.active
    ? "rounded-full border-2 border-dashed border-jv-ink/40 bg-jv-yellow/20 shadow-none hover:rotate-0"
    : "border-0 bg-transparent shadow-none hover:rotate-0";

const handleDesktopLogout = async () => {
  desktopMenuOpen.value = false;
  await handleLogout();
};

const handleMobileLogout = async () => {
  mobileMenuOpen.value = false;
  open.value = false;
  await handleLogout();
};

let breakpointMql = null;
const closeAllMenus = () => {
  desktopMenuOpen.value = false;
  mobileMenuOpen.value = false;
  open.value = false;
};

onMounted(async () => {
  await setUserDataStore();
  mounted.value = true;
  refreshEmailVerified();
  if (typeof window !== "undefined") {
    breakpointMql = window.matchMedia("(min-width: 1024px)");
    breakpointMql.addEventListener("change", closeAllMenus);
  }
});

onBeforeUnmount(() => {
  if (breakpointMql) {
    breakpointMql.removeEventListener("change", closeAllMenus);
  }
});
</script>
