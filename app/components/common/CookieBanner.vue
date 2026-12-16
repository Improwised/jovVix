<template>
  <!-- Cookie pop-up: shown until the visitor chooses, or when reopened from
       a "Cookie settings" link (footer or profile page). -->
  <Teleport v-if="mounted && visible" to="body">
    <div
      role="dialog"
      aria-modal="false"
      aria-labelledby="cookie-banner-title"
      data-test="cookie-banner"
      class="fixed z-50 left-3 right-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] sm:right-6 sm:left-auto sm:bottom-6 sm:w-[26rem] max-h-[85vh] overflow-y-auto bg-jv-white border-[3px] border-jv-ink shadow-brutal p-4 sm:p-5 font-body text-jv-ink"
    >
      <!-- Close only when reopened from "Cookie settings" and a choice
           already exists. Closing saves nothing and adds no row. -->
      <button
        v-if="canClose"
        type="button"
        data-test="cookie-close"
        :aria-label="COOKIE_BUTTONS.close"
        class="absolute right-3 top-3 grid size-8 place-items-center rounded-[8px] border-2 border-jv-ink bg-jv-white text-jv-ink"
        @click="close"
      >
        <X class="size-4" :stroke-width="2.6" aria-hidden="true" />
      </button>
      <h2
        id="cookie-banner-title"
        :class="[
          'font-headings text-lg sm:text-xl leading-snug mb-2',
          canClose ? 'pr-10' : '',
        ]"
      >
        {{ COOKIE_BANNER_TITLE }}
      </h2>
      <p class="text-sm leading-relaxed mb-1">
        {{ COOKIE_BANNER_TEXT }}
      </p>
      <p
        v-if="sharedSites.length"
        data-test="cookie-shared-note"
        class="text-xs leading-relaxed mb-1 text-jv-ink/70"
      >
        {{ COOKIE_SHARED_NOTE(sharedSites) }}
      </p>
      <a
        v-if="config.privacy_url"
        :href="config.privacy_url"
        target="_blank"
        rel="noopener noreferrer"
        data-test="cookie-privacy-link"
        class="inline-block text-sm text-jv-coral underline underline-offset-4 decoration-2 font-semibold mb-3"
        >{{ COOKIE_PRIVACY_LINK_TEXT }}</a
      >

      <p
        v-if="isJoinPage"
        data-test="cookie-guest-notice"
        class="text-xs leading-relaxed mb-3 border-2 border-dashed border-jv-ink/30 p-2"
      >
        {{ GUEST_NOTICE }}
        <template v-if="GUEST_DATA_RETENTION">
          {{ GUEST_DATA_RETENTION }}</template
        >
      </p>

      <!-- Customize: one row per category. Optional ones start Off. -->
      <ul
        v-if="customizing"
        data-test="cookie-categories"
        class="mb-3 divide-y-2 divide-jv-ink/10 border-y-2 border-jv-ink/10"
      >
        <li v-for="category in categories" :key="category.key" class="py-2.5">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <p class="font-headings text-sm">{{ category.title }}</p>
              <p class="text-xs leading-relaxed text-jv-ink/75">
                {{ category.summary }}
              </p>
            </div>
            <span
              v-if="category.required"
              :data-test="`cookie-status-${category.key}`"
              class="shrink-0 text-xs font-semibold text-jv-ink/70 pt-0.5"
              >{{ COOKIE_STATUS.alwaysOn }}</span
            >
            <label
              v-else
              :for="`cookie-${category.key}`"
              class="shrink-0 flex items-center gap-1.5 text-xs font-semibold cursor-pointer pt-0.5"
            >
              <span :data-test="`cookie-status-${category.key}`">{{
                selected[category.key] ? COOKIE_STATUS.on : COOKIE_STATUS.off
              }}</span>
              <input
                :id="`cookie-${category.key}`"
                v-model="selected[category.key]"
                type="checkbox"
                role="switch"
                :aria-label="category.title"
                :data-test="`cookie-toggle-${category.key}`"
                class="size-4 accent-jv-coral cursor-pointer"
              />
            </label>
          </div>
          <button
            type="button"
            :data-test="`cookie-details-${category.key}`"
            :aria-expanded="Boolean(expanded[category.key])"
            class="mt-1 text-xs underline underline-offset-2 text-jv-ink/70"
            @click="expanded[category.key] = !expanded[category.key]"
          >
            {{
              expanded[category.key]
                ? COOKIE_BUTTONS.hideDetails
                : COOKIE_BUTTONS.details
            }}
          </button>
          <p
            v-if="expanded[category.key]"
            :data-test="`cookie-detail-text-${category.key}`"
            class="text-xs leading-relaxed mt-1 text-jv-ink/80"
          >
            <b>What:</b> {{ category.what }}<br />
            <b>Why:</b> {{ category.why }}<br />
            <b>How long:</b> {{ category.howLong }}
            <template v-if="category.note"
              ><br /><b>Note:</b> {{ category.note }}</template
            >
            <template v-if="config.policy_url"
              ><br /><a
                :href="config.policy_url"
                target="_blank"
                rel="noopener noreferrer"
                :data-test="`cookie-full-list-${category.key}`"
                class="font-semibold text-jv-coral underline underline-offset-2"
                >{{ COOKIE_FULL_LIST_TEXT }} &rarr;</a
              ></template
            >
          </p>
        </li>
      </ul>

      <p
        v-if="errorMessage"
        role="alert"
        class="text-xs font-semibold text-jv-coral mb-2"
      >
        {{ errorMessage }}
      </p>

      <!-- Same size and same row for every choice. Accept all is filled,
           the others are outlined; Reject is never smaller or hidden. -->
      <div class="grid grid-cols-3 gap-2">
        <button
          type="button"
          data-test="cookie-accept-all"
          :disabled="saving"
          :class="[buttonBase, primaryClass]"
          @click="save({ functional: true, analytics: true })"
        >
          {{ COOKIE_BUTTONS.acceptAll }}
        </button>
        <button
          type="button"
          data-test="cookie-reject-all"
          :disabled="saving"
          :class="[buttonBase, secondaryClass]"
          @click="save({ functional: false, analytics: false })"
        >
          {{ COOKIE_BUTTONS.rejectAll }}
        </button>
        <button
          v-if="!customizing"
          type="button"
          data-test="cookie-customize"
          :disabled="saving"
          :class="[buttonBase, secondaryClass]"
          @click="startCustomizing"
        >
          {{ COOKIE_BUTTONS.customize }}
        </button>
        <button
          v-else
          type="button"
          data-test="cookie-save"
          :disabled="saving"
          :class="[buttonBase, secondaryClass]"
          @click="
            save({
              functional: selected.functional,
              analytics: selected.analytics,
            })
          "
        >
          {{ COOKIE_BUTTONS.save }}
        </button>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, onMounted, onUnmounted, reactive, ref, watch } from "vue";
import { X } from "lucide-vue-next";
import {
  COOKIE_BANNER_TEXT,
  COOKIE_BANNER_TITLE,
  COOKIE_BUTTONS,
  COOKIE_CATEGORIES,
  COOKIE_FULL_LIST_TEXT,
  COOKIE_PRIVACY_LINK_TEXT,
  COOKIE_SHARED_NOTE,
  COOKIE_STATUS,
  GUEST_DATA_RETENTION,
  GUEST_NOTICE,
} from "@/config/cookieNotice";
import {
  hasConsent,
  linkCookieConsent,
  loadCookieConsentConfig,
  needsChoice,
  saveCookieChoice,
  useCookieBannerOpen,
  useCookieChoice,
  useCookieConsentConfig,
} from "@/composables/cookieConsent";
import { useUsersStore } from "~~/store/users";

const config = useCookieConsentConfig();
// Render only in the browser after mount: the server cannot read the choice,
// so rendering earlier makes the server and browser HTML differ (hydration mismatch).
const mounted = ref(false);
const choice = useCookieChoice();
const open = useCookieBannerOpen();
// The panel can be closed without saving only when the visitor already has a
// valid choice (opened from "Cookie settings"). First-time visitors must choose.
const canClose = computed(() => open.value && !needsChoice());
const close = () => {
  open.value = false;
};
const route = useRoute();
const usersStore = useUsersStore();

const customizing = ref(false);
const saving = ref(false);
const errorMessage = ref("");
const expanded = reactive({});
// Nothing optional is pre-ticked. Necessary is always on.
const selected = reactive({ functional: false, analytics: false });

const buttonBase =
  "inline-flex items-center justify-center text-center jv-border-even px-2 py-2 text-sm font-headings text-jv-ink shadow-brutal-sm transition-transform active:translate-x-[2px] active:translate-y-[2px] active:shadow-none disabled:opacity-60 disabled:cursor-not-allowed";
const primaryClass = "bg-jv-yellow";
const secondaryClass = "bg-jv-white";

// Shown when no valid choice exists for the current version, or when reopened.
const visible = computed(
  () => config.value.enabled && (open.value || needsChoice())
);

// The Analytics row is shown only when a Google Analytics ID is configured.
const categories = computed(() =>
  COOKIE_CATEGORIES.filter(
    (category) => !category.needsGA || config.value.ga_id
  )
);

const isJoinPage = computed(() => route.path.startsWith("/join"));

// Other websites sharing this choice, sent by the API only when they exist.
const sharedSites = computed(() =>
  Array.isArray(config.value.shared_with)
    ? config.value.shared_with.filter((site) => typeof site === "string")
    : []
);

// Show the visitor's current choice (Off when there is none).
const loadSelected = () => {
  selected.functional = hasConsent("functional");
  selected.analytics = hasConsent("analytics");
};

const startCustomizing = () => {
  loadSelected();
  customizing.value = true;
};

// Opened from a "Cookie settings" link: go straight to the category list.
watch(open, (isOpen) => {
  if (isOpen) {
    errorMessage.value = "";
    startCustomizing();
  }
});

const save = async (categories) => {
  saving.value = true;
  errorMessage.value = "";
  try {
    await saveCookieChoice(categories);
    customizing.value = false;
  } catch (error) {
    console.log("unable to save cookie choice", error.message);
    errorMessage.value = "We could not save your choice. Please try again.";
  } finally {
    saving.value = false;
  }
};

// Attach this browser's earlier choices to the signed-in user (registered or
// guest). The user is often known only after this component mounts (the sidebar
// loads it after sign-in or sign-up), so this also runs when the user appears.
// It runs once per user per page load; the API only fills rows that have no user yet.
let linkedUser = null;
// A registered user is named by their username or email. The join page saves
// a guest without a username, so two guests would get the same name; each
// time the page saves a guest, that saved object itself is the key, so every
// new guest is linked. (The API also links a guest when it creates one.)
const userKey = (user) => {
  if (!user) return null;
  const name = user.username || user.email;
  if (!name && user.role === "guest-user") return user;
  return `${user.role || ""}|${name || ""}`;
};

let linking = false;
const linkIfSignedIn = async () => {
  const key = userKey(usersStore.userData);
  if (!key) {
    linkedUser = null;
    return;
  }
  if (!mounted.value || !config.value.enabled || !choice.value) {
    return;
  }
  if (key === linkedUser || linking) {
    return;
  }
  // Remember the user only after the API linked the choice, so a failed call
  // (expired session, network error) is tried again on the next change.
  linking = true;
  try {
    if (await linkCookieConsent()) {
      linkedUser = key;
    }
  } finally {
    linking = false;
  }
  // Another user may have signed in while this call was running (for example
  // a second guest joining in the same tab): link for them too.
  if (userKey(usersStore.userData) !== key) {
    linkIfSignedIn();
  }
};

watch(() => usersStore.userData, linkIfSignedIn);

// When the visitor opens another page:
// - if the settings could not load (API down or slow), try again, so the
//   pop-up comes back without a reload (once loaded this makes no request);
// - if linking the choice to the signed-in user failed, try it again. It does
//   nothing when it already worked for this user.
watch(
  () => route.path,
  async () => {
    if (!config.value.loaded) {
      await loadCookieConsentConfig();
    }
    linkIfSignedIn();
  }
);

// A removed banner stops linking (a call still running must not link again).
onUnmounted(() => {
  mounted.value = false;
});

onMounted(async () => {
  mounted.value = true;
  await loadCookieConsentConfig();
  linkIfSignedIn();
});
</script>
