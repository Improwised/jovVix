<script setup>
import { ref } from "vue";
import { Loader2 } from "lucide-vue-next";
import { usePush } from "notivue";
import { useUsersStore } from "~~/store/users";
import { handleLogout } from "@/composables/auth";
import {
  getConsentStatus,
  giveConsent,
  loadConsentConfig,
} from "@/composables/consent";
import NavigationLink from "@/components/common/NavigationLink.vue";
import ConsentCheckbox from "@/components/common/ConsentCheckbox.vue";

definePageMeta({
  layout: "auth",
});

useSeoMeta({
  title: "Privacy Policy - jovVix",
  robots: "noindex, nofollow",
});

const route = useRoute();
const toast = usePush();
const { setUserData } = useUsersStore();
const { apiUrl } = useRuntimeConfig().public;

const consentConfig = ref({ enabled: false });
const status = ref(null);
const loading = ref(true);
const ticked = ref(false);
const saving = ref(false);
const saveFailed = ref(false);

// Only allow a path inside this app as the page to return to.
const nextPath = computed(() => {
  const next = route.query.next;
  if (
    typeof next === "string" &&
    next.startsWith("/") &&
    !next.startsWith("//")
  ) {
    return next;
  }
  return "/";
});

const withdrawnOn = computed(() =>
  status.value?.withdrawn_at
    ? new Date(status.value.withdrawn_at).toLocaleDateString()
    : ""
);

// The API sends this only for accounts it will delete.
const deleteOn = computed(() =>
  status.value?.delete_on
    ? new Date(status.value.delete_on).toLocaleDateString()
    : ""
);

const isDeletionDue = computed(
  () => new Date(status.value?.delete_on) <= new Date()
);

const message = computed(() => {
  // The date can be in the past when the daily deletion runs late or is paused.
  if (withdrawnOn.value && deleteOn.value && isDeletionDue.value) {
    return `You withdrew consent on ${withdrawnOn.value}, so your account and its data are due to be deleted. Agree now to keep your account. You can also delete it now.`;
  }
  if (withdrawnOn.value && deleteOn.value) {
    return `You withdrew consent on ${withdrawnOn.value}. Agree again before ${deleteOn.value} to keep your account. After that, your account and its data will be deleted. You can also delete it now.`;
  }
  if (withdrawnOn.value) {
    return `You withdrew consent on ${withdrawnOn.value}. Agree to continue, or delete your account now.`;
  }
  if (status.value?.has_previous) {
    return "We have updated our privacy policy. Please read the changes and agree to continue.";
  }
  return "We have a privacy policy and terms of use. Please read and agree to continue.";
});

console.log(); // required so async IIFE below doesn't trigger Nuxt 5xx
(async () => {
  if (!import.meta.client) {
    return;
  }
  consentConfig.value = await loadConsentConfig();
  if (!consentConfig.value.enabled) {
    navigateTo("/");
    return;
  }
  try {
    status.value = await getConsentStatus();
    if (status.value?.accepted) {
      navigateTo(nextPath.value);
      return;
    }
  } catch (error) {
    console.log("unable to read consent status", error.message);
    navigateTo("/account/login");
    return;
  }
  loading.value = false;
})();

async function agree() {
  if (!ticked.value || saving.value) {
    return;
  }
  saving.value = true;
  saveFailed.value = false;
  try {
    await giveConsent("gate");
    navigateTo(nextPath.value);
  } catch (error) {
    console.error("unable to save consent", error);
    // The account was deleted while the user was agreeing: trying again can't work.
    if (error?.status === 404) {
      toast.error("Your account has already been deleted.");
      setUserData(null);
      navigateTo("/");
      return;
    }
    saveFailed.value = true;
    toast.error("Could not save your consent. Please try again.");
  } finally {
    saving.value = false;
  }
}

// The app's own confirm pop-up, like the rest of the app.
const deleteConfirmOpen = ref(false);

async function confirmDeleteAccount(confirmed) {
  deleteConfirmOpen.value = false;
  if (!confirmed) {
    return;
  }
  try {
    await $fetch(`${apiUrl}/kratos/user`, {
      method: "DELETE",
      credentials: "include",
    });
    toast.success("user deleted succesfully!");
    setUserData(null);
    navigateTo("/");
  } catch (error) {
    console.error("Failed to delete the user", error);
    toast.error("Failed to delete the user.");
  }
}
</script>

<template>
  <div class="relative w-full max-w-[460px] mx-auto z-10">
    <div
      class="bg-jv-white border-2 border-jv-ink shadow-brutal-lg jv-card px-6 sm:px-8 py-7 sm:py-9"
    >
      <div
        v-if="loading"
        class="flex items-center justify-center gap-2 font-body text-jv-ink/70"
      >
        <Loader2 class="size-[18px] animate-spin" :stroke-width="2.4" />
        <span>Loading…</span>
      </div>

      <template v-else>
        <header class="flex flex-col items-center gap-1.5 mb-5">
          <h1
            class="font-headings text-jv-ink text-[26px] sm:text-[32px] leading-none m-0 text-center"
          >
            Privacy Policy
          </h1>
          <p
            class="font-body text-jv-ink/70 text-sm sm:text-base m-0 mt-2 text-center"
          >
            {{ message }}
          </p>
        </header>

        <div class="flex flex-col gap-4">
          <ConsentCheckbox
            id="gate-consent"
            v-model="ticked"
            :config="consentConfig"
            :text="consentConfig.signup_text"
          />

          <NavigationLink
            type="button"
            class="w-full bg-jv-coral text-white py-2.5 sm:py-3 text-sm sm:text-base"
            :disabled="!ticked || saving"
            @click="agree"
          >
            <Loader2
              v-if="saving"
              class="size-[18px] animate-spin"
              :stroke-width="2.4"
            />
            <span>{{ saveFailed ? "Try again" : "Agree and continue" }}</span>
          </NavigationLink>

          <div
            class="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 font-body text-sm"
          >
            <button
              type="button"
              class="text-jv-ink/70 underline underline-offset-4 hover:text-jv-ink"
              @click="handleLogout"
            >
              I do not agree (sign out)
            </button>
            <button
              type="button"
              class="text-jv-accent-red underline underline-offset-4 font-semibold"
              @click="deleteConfirmOpen = true"
            >
              Delete my account
            </button>
          </div>
          <UtilsConfirmModal
            v-if="deleteConfirmOpen"
            modal-title="Delete your account?"
            modal-message="This cannot be undone."
            model-positive-message="Delete"
            @confirm-message="confirmDeleteAccount"
          />
        </div>
      </template>
    </div>
  </div>
</template>
