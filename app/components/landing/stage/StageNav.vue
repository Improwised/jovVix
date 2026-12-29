<template>
  <!-- The bar over every stage page. One row on every screen: the mark, where you can go, and
       the two things people come to do (enter a code, make a quiz). On a wide screen the places
       are links with a marker that slides to the current one and the account sits at the end;
       on a narrow one they fold into a sheet that drops from the bar. -->
  <header
    ref="header"
    data-stage-nav
    class="fixed left-1/2 top-3.5 z-30 stage-wrap -translate-x-1/2 font-stage"
  >
    <div
      class="relative z-[2] flex items-center gap-2 rounded-[18px] border-[2.5px] border-jv-ink bg-jv-white py-2 pl-3.5 pr-2 shadow-brutal"
    >
      <NuxtLink
        to="/"
        class="flex shrink-0 items-center gap-2.5 font-stage-display text-[1.05rem] font-extrabold leading-none tracking-[-.03em] text-jv-ink no-underline"
        aria-label="JovVix, home"
      >
        <span
          class="grid size-[34px] -rotate-6 place-items-center rounded-[10px_10px_10px_3px] border-[2.5px] border-jv-ink bg-jv-yellow shadow-brutal-sm"
          aria-hidden="true"
        >
          <Check class="size-[19px] text-jv-coral" :stroke-width="3.4" />
        </span>
        JovVix
      </NuxtLink>

      <nav
        ref="track"
        class="relative ml-3 flex items-center gap-0.5 max-[999px]:hidden"
        aria-label="Main"
      >
        <!-- the marker: one tab of yellow paper that slides under the current place -->
        <span
          class="stage-nav-marker"
          :class="{ 'stage-nav-marker-on': marker.on }"
          :style="{
            width: `${marker.w}px`,
            transform: `translateX(${marker.x}px)`,
          }"
          aria-hidden="true"
        />
        <NuxtLink
          v-for="link in links"
          :key="link.to"
          :to="link.to"
          :data-active="link.active || undefined"
          :aria-current="link.active ? 'page' : undefined"
          class="relative rounded-[11px] px-[.8em] py-[.6em] text-[.92rem] font-semibold leading-none no-underline [transition:color_.15s,background-color_.15s]"
          :class="
            link.active
              ? 'text-jv-ink'
              : 'text-jv-muted hover:bg-jv-slate hover:text-jv-ink'
          "
        >
          {{ link.label }}
        </NuxtLink>
      </nav>

      <!-- as high as the account button, so the bar keeps its height when somebody signs in -->
      <div class="ml-auto flex items-center gap-2 min-[1000px]:min-h-10">
        <!-- The switch for the pages that have sound. -->
        <button
          v-if="hasSound"
          type="button"
          class="grid size-[38px] cursor-pointer place-items-center rounded-[11px] border-2 border-jv-ink text-jv-ink [transition:background-color_.15s] hover:bg-jv-yellow-soft max-[999px]:hidden"
          :class="sound ? 'bg-jv-yellow' : 'bg-jv-white'"
          :aria-pressed="sound"
          :aria-label="sound ? 'Turn sound off' : 'Turn sound on'"
          :title="sound ? 'Sound on' : 'Sound off'"
          @click="toggleSound"
        >
          <Volume2 v-if="sound" class="size-[18px]" :stroke-width="2.2" />
          <VolumeX v-else class="size-[18px]" :stroke-width="2.2" />
        </button>
        <StageButton
          v-if="!isSignedIn"
          to="/account/login"
          variant="ghost"
          size="sm"
          class="max-[999px]:hidden"
        >
          Sign in
        </StageButton>
        <StageButton to="/join" variant="coral" size="sm">
          Enter code
        </StageButton>
        <StageButton :to="createUrl" size="sm" class="max-[479px]:hidden">
          <Plus class="size-[1.1em]" :stroke-width="2.8" />
          Create quiz
        </StageButton>

        <!-- the account, on a wide screen -->
        <div
          v-if="isSignedIn"
          ref="account"
          class="stage-nav-account relative max-[999px]:hidden"
        >
          <button
            type="button"
            class="flex cursor-pointer items-center gap-1.5 rounded-full border-2 border-jv-ink bg-jv-white py-[3px] pl-[3px] pr-2 text-jv-ink [transition:background-color_.15s] hover:bg-jv-yellow-soft"
            aria-haspopup="menu"
            :aria-expanded="accountOpen"
            aria-label="Account menu"
            @click="accountOpen = !accountOpen"
          >
            <span class="relative">
              <img
                :src="userAvatar"
                alt=""
                width="30"
                height="30"
                class="size-[30px] rounded-full border-2 border-jv-ink bg-jv-slate object-cover"
              />
              <span
                v-if="needsAttention"
                class="absolute -right-0.5 -top-0.5 size-2.5 rounded-full border-2 border-jv-white bg-jv-coral"
              />
            </span>
            <ChevronDown
              class="size-4 [transition:rotate_.2s]"
              :class="{ 'rotate-180': accountOpen }"
              :stroke-width="2.6"
            />
          </button>
          <Transition name="stage-nav-pop">
            <div
              v-if="accountOpen"
              role="menu"
              class="absolute right-0 top-[calc(100%+14px)] w-60 origin-top-right rounded-[14px] border-[2.5px] border-jv-ink bg-jv-white p-2 shadow-brutal"
            >
              <p
                class="truncate px-2.5 pb-2 pt-1.5 font-stage-display text-[.82rem] font-bold tracking-[-.02em] text-jv-ink"
              >
                {{ userName }}
              </p>
              <NuxtLink
                v-for="item in accountItems"
                :key="item.to"
                :to="item.to"
                role="menuitem"
                class="stage-nav-row"
                :class="{ 'stage-nav-row-on': item.active }"
              >
                <component :is="item.icon" class="size-4" :stroke-width="2.3" />
                <span class="flex-1">{{ item.label }}</span>
                <span
                  v-if="item.needsAttention"
                  class="rounded-full bg-jv-coral px-1.5 py-0.5 text-[.66rem] font-bold leading-none text-white"
                >
                  Verify email
                </span>
              </NuxtLink>
              <button
                type="button"
                role="menuitem"
                class="stage-nav-row mt-1 w-full cursor-pointer border-t-2 border-dashed border-jv-ink/20 pt-2.5"
                @click="logout"
              >
                <LogOut class="size-4" :stroke-width="2.3" />
                Log out
              </button>
            </div>
          </Transition>
        </div>

        <!-- the fold, on a narrow screen -->
        <button
          ref="menuToggle"
          type="button"
          class="relative grid size-[38px] cursor-pointer place-items-center rounded-[11px] border-2 border-jv-ink text-jv-ink min-[1000px]:hidden"
          :class="menuOpen ? 'bg-jv-yellow' : 'bg-jv-white'"
          :aria-expanded="menuOpen"
          aria-controls="stage-nav-sheet"
          :aria-label="menuOpen ? 'Close menu' : 'Open menu'"
          @click="menuOpen = !menuOpen"
        >
          <X v-if="menuOpen" class="size-5" :stroke-width="2.6" />
          <Menu v-else class="size-5" :stroke-width="2.6" />
          <span
            v-if="needsAttention && !menuOpen"
            class="absolute -right-1 -top-1 size-2.5 rounded-full border-2 border-jv-white bg-jv-coral"
          />
        </button>
      </div>
    </div>

    <!-- The sheet hangs from the bar, like a second page clipped under it. -->
    <Transition name="stage-nav-sheet">
      <div
        v-if="menuOpen"
        id="stage-nav-sheet"
        class="absolute inset-x-0 top-[calc(100%-10px)] z-[1] max-h-[calc(100dvh-96px)] origin-top overflow-y-auto rounded-b-[18px] border-[2.5px] border-t-0 border-jv-ink bg-jv-ivory px-3 pb-3 pt-[22px] shadow-brutal min-[1000px]:hidden"
      >
        <nav class="grid gap-1" aria-label="Main">
          <NuxtLink
            v-for="(link, row) in sheetLinks"
            :key="link.to"
            :to="link.to"
            :aria-current="link.active ? 'page' : undefined"
            class="stage-nav-row stage-nav-sheet-row !py-3 !text-[1rem]"
            :class="{ 'stage-nav-row-on': link.active }"
            :style="{ '--place': row }"
          >
            <component :is="link.icon" class="size-5" :stroke-width="2.2" />
            <span class="flex-1">{{ link.label }}</span>
            <span
              v-if="link.needsAttention"
              class="rounded-full bg-jv-coral px-1.5 py-0.5 text-[.68rem] font-bold leading-none text-white"
            >
              Verify email
            </span>
          </NuxtLink>
        </nav>

        <div
          class="mt-3 grid grid-cols-2 gap-2.5 border-t-2 border-dashed border-jv-ink/25 pb-1 pt-3.5"
        >
          <StageButton
            :to="createUrl"
            size="sm"
            class="!py-[.85em]"
            :class="{ 'col-span-2': isSignedIn && !isAdmin }"
          >
            <Plus class="size-[1.1em]" :stroke-width="2.8" />
            Create quiz
          </StageButton>
          <StageButton
            v-if="isAdmin"
            to="/admin/quiz/list-quiz?generate=1"
            variant="mint"
            size="sm"
            class="!py-[.85em]"
          >
            <Sparkles class="size-[1.1em]" :stroke-width="2.4" />
            Generate with AI
          </StageButton>
          <template v-if="!isSignedIn">
            <StageButton
              to="/account/register"
              variant="mint"
              size="sm"
              class="!py-[.85em]"
            >
              Sign up
            </StageButton>
            <StageButton
              to="/account/login"
              variant="ghost"
              size="sm"
              class="col-span-2 !py-[.85em]"
            >
              Sign in
            </StageButton>
          </template>
        </div>

        <div
          v-if="isSignedIn"
          class="mt-2.5 flex items-center gap-3 rounded-[14px] border-2 border-jv-ink bg-jv-white py-2 pl-2 pr-2.5"
        >
          <img
            :src="userAvatar"
            alt=""
            width="36"
            height="36"
            class="size-9 shrink-0 rounded-full border-2 border-jv-ink bg-jv-slate object-cover"
          />
          <span class="min-w-0 flex-1 truncate font-semibold text-jv-ink">
            {{ userName }}
          </span>
          <button
            type="button"
            class="inline-flex cursor-pointer items-center gap-1.5 rounded-[10px] border-2 border-jv-ink bg-jv-white px-2.5 py-2 text-[.82rem] font-semibold leading-none text-jv-ink hover:bg-jv-coral hover:text-white"
            @click="logout"
          >
            <LogOut class="size-4" :stroke-width="2.3" />
            Log out
          </button>
        </div>
      </div>
    </Transition>
  </header>

  <!-- Behind the open sheet the page steps back, and a tap on it closes the sheet. -->
  <Transition name="stage-nav-dim">
    <button
      v-if="menuOpen"
      type="button"
      tabindex="-1"
      aria-hidden="true"
      class="fixed inset-0 z-[29] cursor-default bg-jv-ink/35 min-[1000px]:hidden"
      @click="menuOpen = false"
    />
  </Transition>

  <!-- On a narrow screen the bar has no room for it: the same switch sits in the corner. -->
  <button
    v-if="hasSound"
    type="button"
    class="fixed bottom-3.5 left-3.5 z-[28] grid size-11 cursor-pointer place-items-center rounded-full border-[2.5px] border-jv-ink text-jv-ink shadow-brutal-sm min-[1000px]:hidden"
    :class="sound ? 'bg-jv-yellow' : 'bg-jv-white'"
    :aria-pressed="sound"
    :aria-label="sound ? 'Turn sound off' : 'Turn sound on'"
    @click="toggleSound"
  >
    <Volume2 v-if="sound" class="size-5" :stroke-width="2.2" />
    <VolumeX v-else class="size-5" :stroke-width="2.2" />
  </button>
</template>

<script setup>
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  watch,
} from "vue";
import { onClickOutside, onKeyStroke } from "@vueuse/core";
import {
  BarChart3,
  Check,
  ChevronDown,
  Compass,
  HelpCircle,
  Home,
  LogOut,
  Menu,
  Plus,
  Sparkles,
  Tag,
  UserRound,
  Volume2,
  VolumeX,
  X,
} from "lucide-vue-next";
import StageButton from "@/components/landing/stage/StageButton.vue";
import { handleLogout, setUserDataStore } from "@/composables/auth";
import { getAvatarUrlByName } from "@/composables/avatar";
import {
  refreshEmailVerified,
  useEmailVerified,
} from "@/composables/email_verification";
import { useSoundSwitch } from "@/composables/useStageSound";
import { useUsersStore } from "~~/store/users";

const route = useRoute();
const usersStore = useUsersStore();
const emailVerified = useEmailVerified();

// Rendered the same on the server and on first paint; the account shows once we know.
const mounted = ref(false);
const user = computed(() => (mounted.value ? usersStore.getUserData() : null));
// A guest who joined a quiz has a user record too, but can still sign in.
const isSignedIn = computed(
  () => !!user.value?.role && user.value.role !== "guest-user"
);
const isAdmin = computed(() => user.value?.role === "admin-user");
const userName = computed(() => user.value?.firstname || "Your account");
const userAvatar = computed(() => getAvatarUrlByName(user.value?.avatar));
const needsAttention = computed(
  () => isSignedIn.value && emailVerified.value === false
);

const createUrl = "/admin/quiz/list-quiz?create=1";

// The same places, and the same rules for which one is current, as the app's sidebar.
const isActive = (url) => {
  const path = route.path;
  if (url === "/admin/quiz/list-quiz") return path.startsWith("/admin/quiz");
  if (url === "/admin/reports")
    return (
      path.startsWith("/admin/reports") || path.startsWith("/room/report/")
    );
  if (url === "/admin/categories") return path.startsWith("/admin/categories");
  return path === url;
};
const place = (label, to, icon, extra = {}) => ({
  label,
  to,
  icon,
  active: isActive(to),
  ...extra,
});

const links = computed(() => [
  place("Home", "/", Home),
  place("Public quizzes", "/quizzes", Compass),
  ...(isSignedIn.value
    ? [
        place("My quizzes", "/admin/quiz/list-quiz", HelpCircle),
        place("Reports", "/admin/reports", BarChart3),
      ]
    : []),
]);
const accountItems = computed(() => [
  place("Profile", "/admin", UserRound, {
    needsAttention: needsAttention.value,
  }),
  ...(user.value?.canCreatePublicQuiz
    ? [place("Categories", "/admin/categories", Tag)]
    : []),
  ...(isAdmin.value
    ? [place("Generate with AI", "/admin/quiz/list-quiz?generate=1", Sparkles)]
    : []),
]);
// The sheet lists every place; "Generate with AI" is a button there.
const sheetLinks = computed(() => [
  ...links.value,
  ...(isSignedIn.value
    ? accountItems.value.filter((item) => item.icon !== Sparkles)
    : []),
]);

/* The marker. It is measured from the current link, so it fits any label and any font. */
const track = ref(null);
const marker = reactive({ x: 0, w: 0, on: false });
const placeMarker = () => {
  const el = track.value?.querySelector("[data-active]");
  if (!el || !el.offsetWidth) {
    marker.on = false;
    return;
  }
  marker.x = el.offsetLeft;
  marker.w = el.offsetWidth;
  marker.on = true;
};
watch([() => route.path, links], () => nextTick(placeMarker), {
  flush: "post",
});

/* The account menu and the sheet. */
const header = ref(null);
const account = ref(null);
const menuToggle = ref(null);
const accountOpen = ref(false);
const menuOpen = ref(false);
onClickOutside(account, () => (accountOpen.value = false));
onKeyStroke("Escape", () => {
  if (accountOpen.value) accountOpen.value = false;
  if (menuOpen.value) {
    menuOpen.value = false;
    menuToggle.value?.focus();
  }
});
// Going somewhere closes whatever was open.
watch(
  () => route.fullPath,
  () => {
    accountOpen.value = false;
    menuOpen.value = false;
  }
);
// The page behind an open sheet does not scroll.
watch(menuOpen, (open) => {
  document.documentElement.style.overflow = open ? "hidden" : "";
});
// A sheet left open is closed when the window grows into the wide layout.
const onResize = () => {
  if (window.innerWidth >= 1000) menuOpen.value = false;
  placeMarker();
};

const logout = async () => {
  accountOpen.value = false;
  menuOpen.value = false;
  await handleLogout();
};

// Pages with sound: the home page waits to be asked, the join page answers every touch.
const hasSound = computed(() => ["/", "/join"].includes(route.path));
const { on: soundOn, toggle: toggleSound } = useSoundSwitch(
  () => route.path === "/join"
);
// The switch is remembered in the browser, which the server cannot see.
const sound = computed(() => mounted.value && soundOn.value);

// The sidebar normally fills the user store; it is not on these pages, so do it here.
onMounted(async () => {
  mounted.value = true;
  window.addEventListener("resize", onResize, { passive: true });
  document.fonts?.ready.then(placeMarker).catch(() => {});
  nextTick(placeMarker);
  await setUserDataStore();
  if (isSignedIn.value) refreshEmailVerified();
});
onBeforeUnmount(() => {
  window.removeEventListener("resize", onResize);
  document.documentElement.style.overflow = "";
});
</script>

<style scoped>
.stage-nav-marker {
  position: absolute;
  left: 0;
  top: 50%;
  height: 34px;
  margin-top: -17px;
  border: 2px solid var(--jv-ink);
  border-radius: 11px;
  background: var(--jv-yellow);
  box-shadow: 0 3px 0 var(--jv-ink);
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.15s;
}

/* Once it is showing it slides: a smooth glide with no overshoot. */
.stage-nav-marker-on {
  opacity: 1;
  transition:
    transform 0.32s cubic-bezier(0.2, 0.9, 0.2, 1),
    width 0.32s cubic-bezier(0.2, 0.9, 0.2, 1),
    opacity 0.15s;
}

.stage-nav-row {
  display: flex;
  align-items: center;
  gap: 0.7em;
  border-radius: 11px;
  border: 2px solid transparent;
  padding: 0.6em 0.65em;
  font-size: 0.9rem;
  font-weight: 600;
  line-height: 1.1;
  color: var(--jv-ink);
  text-align: left;
  text-decoration: none;
  transition: background-color 0.15s;
}

.stage-nav-row:hover {
  background: var(--jv-slate);
}

.stage-nav-row-on,
.stage-nav-row-on:hover {
  border-color: var(--jv-ink);
  background: var(--jv-yellow);
  box-shadow: 0 3px 0 var(--jv-ink);
}

.stage-nav-account {
  animation: stage-nav-account 0.3s;
}

@keyframes stage-nav-account {
  from {
    opacity: 0;
  }
}

/* The account menu grows from the button that opened it. */
.stage-nav-pop-enter-active {
  transition:
    transform 0.22s cubic-bezier(0.2, 1.2, 0.3, 1),
    opacity 0.15s;
}

.stage-nav-pop-leave-active {
  transition:
    transform 0.12s ease-in,
    opacity 0.12s;
}

.stage-nav-pop-enter-from,
.stage-nav-pop-leave-to {
  opacity: 0;
  transform: scale(0.9) translateY(-6px);
}

/* The sheet unrolls from under the bar; its rows follow a beat behind. */
.stage-nav-sheet-enter-active {
  transition:
    transform 0.4s cubic-bezier(0.2, 0.9, 0.2, 1),
    opacity 0.2s;
}

.stage-nav-sheet-leave-active {
  transition:
    transform 0.2s cubic-bezier(0.5, 0, 0.9, 0.5),
    opacity 0.2s;
}

.stage-nav-sheet-enter-from,
.stage-nav-sheet-leave-to {
  opacity: 0;
  transform: translateY(-18px) scaleY(0.82);
}

.stage-nav-sheet-enter-active .stage-nav-sheet-row {
  animation: stage-nav-row-in 0.3s cubic-bezier(0.2, 0.9, 0.2, 1) backwards;
  animation-delay: calc(80ms + var(--place) * 40ms);
}

@keyframes stage-nav-row-in {
  from {
    opacity: 0;
    transform: translateY(-8px);
  }
}

.stage-nav-dim-enter-active,
.stage-nav-dim-leave-active {
  transition: opacity 0.3s;
}

.stage-nav-dim-enter-from,
.stage-nav-dim-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .stage-nav-marker-on,
  .stage-nav-pop-enter-active,
  .stage-nav-pop-leave-active,
  .stage-nav-sheet-enter-active,
  .stage-nav-sheet-leave-active {
    transition: opacity 0.15s;
  }

  .stage-nav-pop-enter-from,
  .stage-nav-pop-leave-to,
  .stage-nav-sheet-enter-from,
  .stage-nav-sheet-leave-to {
    transform: none;
  }

  .stage-nav-sheet-enter-active .stage-nav-sheet-row {
    animation: none;
  }
}
</style>
