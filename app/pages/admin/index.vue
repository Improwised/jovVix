<template>
  <main
    class="flex flex-col gap-8 bg-jv-canvas sm:gap-10 px-4 sm:px-6 md:px-8 py-5 md:py-6"
  >
    <div class="mx-auto flex w-full flex-col gap-8 sm:gap-10">
      <div
        v-if="!userPending && !userError && !userData.email_verify"
        class="flex rotate-[-0.3deg] flex-col gap-3.5 jv-border-rough bg-jv-white p-3.5 shadow-brutal-sm sm:flex-row sm:items-center sm:p-4"
        role="alert"
      >
        <span
          class="flex size-9 shrink-0 items-center justify-center rounded-full border-[3px] border-jv-ink bg-jv-coral text-white"
        >
          <MailWarning class="size-5" :stroke-width="2.4" />
        </span>

        <div class="min-w-0 flex-1">
          <h2 class="font-headings text-[18px] leading-tight text-jv-ink">
            Your email isn't verified yet
          </h2>
          <p class="mt-1 text-[14px] font-semibold text-jv-ink/75">
            Verify your email, or your account will be deleted after 30 days.
          </p>
        </div>

        <NavigationLink
          url-name="Verify Yourself"
          class="shrink-0 rounded-[999px] bg-jv-mint"
          title="Click to verify your email"
          @click="handleEmailVerification"
        />
      </div>

      <div class="min-w-0">
        <h1
          class="font-headings text-[38px] leading-none text-jv-ink min-[420px]:text-[44px] sm:text-[52px] md:text-[56px]"
        >
          Profile Settings
        </h1>
        <div
          class="ml-12 mt-1 h-3 w-28 rounded-full border-b-[3px] border-jv-yellow sm:ml-14 sm:w-32"
          aria-hidden="true"
        ></div>
      </div>

      <div v-if="userError?.data?.code == 401" class="sr-only">
        {{ navigateTo("/account/login") }}
      </div>

      <div
        v-if="userError"
        class="jv-border-rough bg-jv-white p-5 text-[18px] font-semibold text-jv-coral shadow-brutal-sm"
        role="alert"
      >
        {{ userError.data }}
      </div>

      <div
        v-else-if="userPending"
        class="jv-border-rough bg-jv-white p-5 text-center text-[18px] font-semibold text-jv-muted shadow-brutal-sm"
      >
        Pending...
      </div>

      <template v-else>
        <section class="jv-border-rough bg-jv-white shadow-brutal-lg">
          <div class="p-5 sm:p-7 md:p-8">
            <div class="flex flex-col gap-5 md:flex-row md:items-center">
              <NuxtImg
                :src="avatar"
                width="112"
                height="112"
                class="size-24 shrink-0 rounded-full border-[3px] border-jv-ink bg-jv-slate object-cover shadow-brutal-sm sm:size-28"
                :alt="userData.full_name"
              />

              <div class="min-w-0 flex-1">
                <h2
                  class="font-headings text-[32px] leading-tight text-jv-ink sm:text-[38px]"
                >
                  {{ userData.full_name }}
                </h2>
                <p
                  class="mt-1 break-all text-[16px] font-semibold text-jv-muted sm:text-[18px]"
                >
                  {{ userData.email }}
                </p>

                <div class="mt-5 flex flex-wrap gap-3">
                  <NavigationLink
                    :url-name="
                      userData.email_verify
                        ? 'Email Verified'
                        : 'Verify Yourself'
                    "
                    :disabled="userData.email_verify"
                    :title="
                      userData.email_verify
                        ? 'Email already verified'
                        : 'Click to verify your email'
                    "
                    :class="
                      userData.email_verify
                        ? 'rounded-[999px] bg-jv-slate'
                        : 'rounded-[999px] bg-jv-mint'
                    "
                    @click="handleEmailVerification"
                  />
                  <NavigationLink
                    url-name="Change Password"
                    class="rounded-[999px]"
                    @click="handleChangePasswordClick"
                  />

                  <NavigationLink
                    url-name="Delete Account"
                    class="rounded-[999px] bg-jv-coral text-white"
                    @click="deleteConfirmOpen = true"
                  />
                  <UtilsConfirmModal
                    v-if="deleteConfirmOpen"
                    modal-title="Delete your account?"
                    modal-message="This cannot be undone."
                    model-positive-message="Delete"
                    @confirm-message="confirmDeleteAccount"
                  />
                </div>
              </div>
            </div>
          </div>

          <form
            class="border-t-2 border-dashed border-jv-ink/15 p-5 sm:p-7 md:p-8"
            @submit.prevent="changeUserMetaData"
          >
            <div class="grid gap-5 md:grid-cols-2 md:gap-6">
              <label class="flex min-w-0 flex-col gap-2">
                <span
                  class="text-[13px] font-black uppercase tracking-[0.16em] text-jv-muted"
                >
                  First Name
                </span>
                <input
                  id="first-name"
                  v-model="userData.first_name"
                  type="text"
                  maxlength="12"
                  class="h-14 w-full border-2 border-jv-ink bg-jv-canvas px-4 text-[17px] font-semibold text-jv-ink transition-colors placeholder:text-jv-ink/35 focus:bg-jv-white"
                  placeholder="Pending..."
                  required
                  @focus="showCancleButton"
                />
              </label>

              <label class="flex min-w-0 flex-col gap-2">
                <span
                  class="text-[13px] font-black uppercase tracking-[0.16em] text-jv-muted"
                >
                  Last Name
                </span>
                <input
                  id="last-name"
                  v-model="userData.last_name"
                  type="text"
                  maxlength="50"
                  class="h-14 w-full border-2 border-jv-ink bg-jv-canvas px-4 text-[17px] font-semibold text-jv-ink transition-colors placeholder:text-jv-ink/35 focus:bg-jv-white"
                  placeholder="Pending..."
                  required
                  @focus="showCancleButton"
                />
              </label>
            </div>

            <label class="mt-6 flex min-w-0 flex-col gap-2">
              <span
                class="text-[13px] font-black uppercase tracking-[0.16em] text-jv-muted"
              >
                Email
              </span>
              <input
                id="email"
                v-model="userData.email"
                type="email"
                class="h-14 w-full cursor-not-allowed border-2 border-jv-ink/40 bg-jv-slate/40 px-4 text-[17px] font-semibold text-jv-ink/80"
                placeholder="Pending..."
                disabled
              />
            </label>

            <div
              v-if="updateuserError"
              class="mt-5 jv-border-rough bg-jv-white p-3 text-[15px] font-semibold text-jv-coral shadow-brutal-sm"
              role="alert"
            >
              {{ updateuserError.data }}
            </div>

            <div class="mt-7 flex flex-wrap gap-3">
              <NavigationLink
                :url-name="saveButtonText"
                type="submit"
                :disabled="updateuserPending"
                class="bg-jv-coral text-white"
              >
                <Save class="size-5" :stroke-width="2.4" />
              </NavigationLink>

              <NavigationLink
                v-if="cancleButton"
                url-name="Cancel"
                class="bg-jv-white text-jv-ink"
                @click="hideCancleButton"
              />
            </div>
          </form>
        </section>

        <!-- Privacy & consent (only when the consent flow is enabled) -->
        <section
          v-if="consentConfig.enabled && consentStatus"
          class="jv-border-rough bg-jv-white shadow-brutal-lg p-5 sm:p-7 md:p-8"
        >
          <h2 class="font-headings text-[22px] leading-tight text-jv-ink">
            Privacy &amp; consent
          </h2>
          <p class="mt-2 text-[15px] font-semibold text-jv-muted">
            {{
              consentStatus.accepted
                ? `You have agreed to the Terms of Use and Privacy Policy (version ${consentStatus.current_version}).`
                : "You have not agreed to the current Terms of Use and Privacy Policy."
            }}
          </p>
          <div class="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[15px]">
            <a
              :href="consentConfig.terms_url"
              target="_blank"
              rel="noopener noreferrer"
              class="text-jv-coral underline underline-offset-4 font-semibold"
              >Terms of Use</a
            >
            <a
              :href="consentConfig.privacy_url"
              target="_blank"
              rel="noopener noreferrer"
              class="text-jv-coral underline underline-offset-4 font-semibold"
              >Privacy Policy</a
            >
          </div>
          <div class="mt-5">
            <NavigationLink
              v-if="consentStatus.accepted"
              url-name="Withdraw Consent"
              class="rounded-[999px] bg-jv-white text-jv-ink"
              @click="handleWithdrawConsent"
            />
          </div>
          <UtilsConfirmModal
            v-if="withdrawConfirmOpen"
            modal-title="Withdraw your consent?"
            :modal-message="withdrawMessage"
            model-positive-message="Withdraw"
            @confirm-message="confirmWithdrawConsent"
          />
        </section>

        <!-- Cookie settings (only when the cookie flow is enabled; independent of the consent flow) -->
        <section
          v-if="cookieSettingsEnabled"
          data-test="profile-cookie-settings"
          class="jv-border-rough bg-jv-white shadow-brutal-lg p-5 sm:p-7 md:p-8"
        >
          <h2 class="font-headings text-[22px] leading-tight text-jv-ink">
            Cookie settings
          </h2>
          <p class="mt-2 text-[15px] font-semibold text-jv-muted">
            Choose which optional cookies jovVix may use on this device.
          </p>
          <div class="mt-5">
            <NavigationLink
              url-name="Cookie settings"
              class="rounded-[999px] bg-jv-white text-jv-ink"
              @click="useCookieBannerOpen().value = true"
            />
          </div>
        </section>

        <section class="jv-border-rough bg-jv-white shadow-brutal-lg">
          <div
            class="flex flex-col gap-4 border-b-2 border-jv-ink p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6"
          >
            <div class="min-w-0">
              <h2
                class="font-headings text-[28px] leading-tight text-jv-ink sm:text-[32px]"
              >
                Played Quizzes
              </h2>
              <p
                class="mt-1 text-[14px] font-semibold text-jv-muted sm:text-[15px]"
              >
                Review every quiz you've played so far.
              </p>
            </div>
            <input
              v-model="titleInput"
              aria-label="Search quiz"
              type="text"
              placeholder="Search quiz"
              class="h-12 w-full border-2 border-jv-ink bg-jv-canvas px-4 text-[16px] font-semibold text-jv-ink placeholder:text-jv-ink/35 focus:bg-jv-white sm:w-64"
            />
          </div>

          <div class="min-h-[250px] p-5 sm:p-7">
            <UtilsQuizListWaiting v-if="quizPending" />

            <div
              v-else-if="quizError"
              class="jv-border-rough bg-jv-white p-5 text-[18px] font-semibold text-jv-coral shadow-brutal-sm"
              role="alert"
            >
              {{ quizError.data }}
            </div>

            <template v-else>
              <div
                v-if="playedQuizzes.length < 1"
                class="grid min-h-[210px] place-items-center text-center"
              >
                <div>
                  <Archive
                    class="mx-auto size-11 text-jv-muted"
                    :stroke-width="2.3"
                  />
                  <h3
                    class="mt-4 font-headings text-[28px] leading-tight text-jv-muted sm:text-[32px]"
                  >
                    {{ emptyState.title }}
                  </h3>
                  <p class="mt-2 text-[16px] font-semibold text-jv-muted">
                    {{ emptyState.message }}
                  </p>
                </div>
              </div>

              <template v-else>
                <div
                  class="grid gap-5 sm:grid-cols-2 sm:gap-6 lg:grid-cols-5 lg:gap-4 xl:gap-5 2xl:gap-6"
                >
                  <QuizListCard
                    v-for="quiz in playedQuizzes"
                    :key="quiz.id"
                    :details="quiz"
                    :is-played-quiz="true"
                    :compact="true"
                  />
                </div>

                <Pagination
                  v-if="totalPages > 1"
                  :page="page"
                  :num-of-records="totalPages"
                />
              </template>
            </template>
          </div>
        </section>
      </template>
    </div>
  </main>
</template>

<script setup>
import { useUsersStore } from "~~/store/users";
import { getAvatarUrlByName } from "~~/composables/avatar";
import { usePush } from "notivue";
import { useDebounceFn } from "@vueuse/core";
import { Archive, MailWarning, Save } from "lucide-vue-next";
import NavigationLink from "@/components/common/NavigationLink.vue";
import QuizListCard from "@/components/QuizListCard.vue";
import Pagination from "~/components/Pagination.vue";
import { useEmailVerified } from "@/composables/email_verification";
import { handleLogout } from "@/composables/auth";
import {
  getConsentStatus,
  loadConsentConfig,
  withdrawConsent,
} from "@/composables/consent";
import {
  loadCookieConsentConfig,
  useCookieConsentConfig,
  useCookieBannerOpen,
} from "@/composables/cookieConsent";

definePageMeta({
  layout: "empty",
});

useSeoMeta({
  title: "Admin Dashboard - jovVix",
  description:
    "Manage your quizzes, sessions, and reports from the jovVix admin dashboard.",
  robots: "noindex, nofollow",
});

const config = useRuntimeConfig();
const route = useRoute();
const toast = usePush();
const userStore = useUsersStore();
const { getUserData, setUserData } = userStore;
const url = useRuntimeConfig().public;
const headers = useRequestHeaders(["cookie"]);
const updateuserError = ref(false);
const updateuserPending = ref(false);
const cancleButton = ref(false);
const avatar = computed(() => {
  const user = getUserData();
  return getAvatarUrlByName(user?.avatar);
});

const saveButtonText = computed(() =>
  updateuserPending.value ? "Pending..." : "Save Changes"
);

const {
  data: user,
  status: userStatus,
  error: userError,
} = useFetch(url.apiUrl + "/kratos/whoami", {
  method: "GET",
  headers: headers,
  mode: "cors",
  credentials: "include",
  server: false,
});
// With `server: false`, Nuxt 4 reports "idle" (not pending) during SSR; treat
// it as pending so the server renders the same loading state as the client.
const userPending = computed(() =>
  ["idle", "pending"].includes(userStatus.value)
);

const userData = reactive({
  full_name: "",
  first_name: "",
  last_name: "",
  email: "",
  email_verify: false,
});

const emailVerified = useEmailVerified();

const page = computed(() => Number(route.query.page) || 1);
const title = computed(() => route.query.title || "");
const titleInput = ref(route.query.title || "");

const {
  data: quizList,
  pending: quizPending,
  error: quizError,
} = useFetch(url.apiUrl + "/user_played_quizes", {
  method: "GET",
  headers: headers,
  mode: "cors",
  credentials: "include",
  query: { page, title },
});

const playedQuizzes = computed(() => quizList.value?.data?.data ?? []);
const playedQuizCount = computed(() => quizList.value?.data?.count ?? 0);
const totalPages = computed(() => Math.ceil(playedQuizCount.value / 10));

const emptyState = computed(() =>
  title.value
    ? {
        title: "No Match Found !",
        message: `No played quiz matches "${title.value}".`,
      }
    : {
        title: "No Quiz Played By You !",
        message: "Join a quiz and it will show up here.",
      }
);

const debouncedNavigateTo = useDebounceFn((query) => {
  navigateTo({ path: route.path, query });
}, 500);

watch(titleInput, (newTitle) => {
  debouncedNavigateTo({ ...route.query, page: 1, title: newTitle });
});

watch(
  [user, userError],
  () => {
    if (user.value) {
      userData.full_name =
        user.value.data.identity.traits.name.first +
        " " +
        user.value.data.identity.traits.name.last;
      userData.first_name = user.value.data.identity.traits.name.first;
      userData.last_name = user.value.data.identity.traits.name.last;
      const verifiableAddress =
        user.value.data.identity.verifiable_addresses?.[0];
      userData.email =
        user.value.data.identity.traits.email || verifiableAddress?.value || "";
      userData.email_verify = verifiableAddress?.verified ?? false;
      emailVerified.value = userData.email_verify;
    }
    if (userError.value) {
      console.log("error");
    }
  },
  { immediate: true, deep: true }
);

const changeUserMetaData = async () => {
  updateuserPending.value = true;
  const { data, error } = await useFetch(url.apiUrl + "/kratos/user", {
    method: "PUT",
    headers: headers,
    mode: "cors",
    credentials: "include",
    body: {
      first_name: userData.first_name,
      last_name: userData.last_name,
    },
  });

  updateuserPending.value = false;
  if (error.value) {
    updateuserError.value = error.value.data;
    setTimeout(() => {
      updateuserError.value = false;
    }, 2000);
  } else {
    userData.full_name =
      data.value.data.first_name + " " + data.value.data.last_name;
    cancleButton.value = false;
  }
};

const showCancleButton = () => {
  cancleButton.value = true;
};

const hideCancleButton = () => {
  userData.first_name = user.value.data.identity.traits.name.first;
  userData.last_name = user.value.data.identity.traits.name.last;
  cancleButton.value = false;
};

const consentConfig = ref({ enabled: false });
const consentStatus = ref(null);
// Shown only after mount, so the server and browser HTML match. It follows the
// shared settings, so it also appears when a failed load is retried later.
const cookieConfig = useCookieConsentConfig();
const pageMounted = ref(false);
const cookieSettingsEnabled = computed(
  () => pageMounted.value && Boolean(cookieConfig.value.enabled)
);
onMounted(() => {
  pageMounted.value = true;
  loadCookieConsentConfig();
});

const loadConsent = async () => {
  consentConfig.value = await loadConsentConfig();
  if (!consentConfig.value.enabled) {
    return;
  }
  try {
    consentStatus.value = await getConsentStatus();
  } catch (error) {
    console.log("unable to read consent status", error.message);
  }
};

// The app's own confirm pop-up, like the rest of the app. The browser's
// confirm() can be switched off by the user, which would block withdrawing.
const withdrawConfirmOpen = ref(false);

// The API decides the number of days. An older API does not send it and deletes nothing.
const withdrawMessage = computed(() => {
  const days = consentStatus.value?.withdrawal_grace_days;
  return days
    ? `You will be signed out. If you do not agree again within ${days} days, your account and its data will be deleted.`
    : "You will be signed out and will need to agree again to use jovVix.";
});

const handleWithdrawConsent = () => {
  withdrawConfirmOpen.value = true;
};

const confirmWithdrawConsent = async (confirmed) => {
  withdrawConfirmOpen.value = false;
  if (!confirmed) {
    return;
  }
  try {
    await withdrawConsent();
    toast.success("Your consent has been withdrawn.");
    await handleLogout();
  } catch (error) {
    console.error("Failed to withdraw consent", error);
    toast.error("Failed to withdraw consent. Please try again.");
  }
};

if (import.meta.client) {
  loadConsent();
}

// Asked with the app's own confirm pop-up, like the rest of the app.
const deleteConfirmOpen = ref(false);

const confirmDeleteAccount = async (confirmed) => {
  deleteConfirmOpen.value = false;
  if (confirmed) {
    await deleteAccount();
  }
};

const deleteAccount = async () => {
  try {
    await $fetch(`${url.apiUrl}/kratos/user`, {
      method: "DELETE",
      headers: headers,
      credentials: "include",
    });
    toast.success("user deleted succesfully!");
    setUserData(null);
    navigateTo("/");
  } catch (error) {
    console.error("Failed to delete the user", error);
    toast.error(error?.data?.message || "Failed to delete the user.");
  }
};

const isPrivilegeSessionValid = () => {
  if (!user.value?.data?.authenticated_at) return false;
  const authAt = new Date(user.value.data.authenticated_at).getTime();
  const now = Date.now();
  const diffInMinutes = (now - authAt) / (1000 * 60);
  return diffInMinutes <= config.public.privilegedSessionMaxAge;
};

const handleChangePasswordClick = async () => {
  if (!isPrivilegeSessionValid()) {
    toast.warning("Please re-enter your password to continue.");
    navigateTo("/account/login?returnTo=/account/change-password");
    return;
  }
  await nextTick();
  navigateTo("/account/change-password");
};

const handleEmailVerification = async () => {
  try {
    const verificationResponse = await fetch(
      `${url.kratosUrl}/self-service/verification/browser?return_to=${window.location.origin}/admin`,
      {
        method: "GET",
        headers: {
          Accept: "application/json",
        },
        credentials: "include",
      }
    );

    if (!verificationResponse.ok) {
      throw new Error("Failed to initiate verification flow");
    }

    const verification = await verificationResponse.json();
    const verificationPage = verification?.ui?.action;
    const flowId = verification?.id;
    const csrfToken = verification.ui.nodes.find(
      (node) => node.attributes.name === "csrf_token"
    ).attributes.value;

    const sendEmailResponse = await fetch(verificationPage, {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        email: userData.email,
        csrf_token: csrfToken,
        method: "code",
      }),
    });

    if (!sendEmailResponse.ok) {
      throw new Error("Failed to send verification email");
    }

    setTimeout(() => {
      navigateTo(`/verification?flow=${flowId}`);
    }, 300);
  } catch (error) {
    console.error(error);
    toast.error("Failed to start verification");
  }
};
</script>
