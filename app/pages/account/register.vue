<script setup>
import { computed, nextTick, ref, onMounted } from "vue";
import { User, Mail, Lock, AlertCircle, ArrowRight } from "lucide-vue-next";
import { usePush } from "notivue";
import { useUsersStore } from "~~/store/users";
import { useUserPasswordRules } from "@/composables/user_password_rules";
import { markNewSignup, takeNewSignup } from "@/composables/first_quiz_welcome";
import AccountWall from "@/components/account/Wall.vue";
import AccountField from "@/components/account/Field.vue";
import AccountStrength from "@/components/account/Strength.vue";
import {
  goIn,
  REFUSED,
  sendForm,
  useAwake,
  useFlowVerdict,
  WELCOMED,
} from "@/composables/account_flow";
import StageButton from "@/components/landing/stage/StageButton.vue";
import ConsentCheckbox from "@/components/common/ConsentCheckbox.vue";
import { loadConsentConfig, useConsentConfig } from "@/composables/consent";

definePageMeta({
  layout: "stage",
  hideFooter: true,
});

const seoCanonical = new URL(useRoute().path, useRuntimeConfig().public.baseUrl)
  .href;

useHead({
  link: [{ rel: "canonical", href: seoCanonical }],
});

useSeoMeta({
  title: "Sign Up - jovVix",
  description:
    "Create your free jovVix account to build and host interactive real-time quizzes, share them, and analyze results with detailed reports.",
  ogTitle: "Sign Up - jovVix",
  ogDescription:
    "Create your free jovVix account to build and host interactive real-time quizzes, share them, and analyze results with detailed reports.",
  ogUrl: seoCanonical,
});

const userData = useUsersStore();
const { getUserData } = userData;
const route = useRoute();
const router = useRouter();
const toast = usePush();
const firstname = ref();
const lastname = ref();
const email = ref();
const password = ref();
const csrfToken = ref();
const refusal = ref("");
const submitted = ref(false);
const signedIn = ref(false);
const tries = ref(0);
const awake = useAwake();
let sending = false;
const { kratosUrl } = useRuntimeConfig().public;
const errors = ref({
  email: "",
  password: "",
  firstname: "",
  lastname: "",
});
const registerURLWithFlowQuery = ref("");
const { known, looked } = useFlowVerdict("registration", (ids) => {
  if (ids.length) refusal.value = "refused";
});
const { passwordErrors } = useUserPasswordRules(password, firstname, lastname);
const FIRSTNAME_MAX_LENGTH = 32;
const firstnameLengthError = computed(() =>
  Array.from(firstname.value ?? "").length > FIRSTNAME_MAX_LENGTH
    ? `First name must be ${FIRSTNAME_MAX_LENGTH} characters or fewer`
    : ""
);
const firstnameError = computed(
  () => firstnameLengthError.value || errors.value.firstname
);
const returnTo = ref(route.query.returnTo || "");
const signInLink = computed(() =>
  returnTo.value
    ? `/account/login?returnTo=${encodeURIComponent(returnTo.value)}`
    : "/account/login"
);
// The page shell asks for it on the server, so the box is there from the start.
const consentConfig = useConsentConfig();
const consentTicked = ref(false);
const consentMissing = computed(
  () => consentConfig.value.enabled && !consentTicked.value
);

/* What the letter wall behind the form says: hello, and the first name as it is typed. */
const refused = computed(
  () => refusal.value || Object.values(errors.value).some(Boolean)
);
const wall = computed(() => {
  if (signedIn.value) return WELCOMED;
  const name = (firstname.value || "").trim();
  if (refused.value && !name) return REFUSED;
  return {
    say: "register",
    rows: [
      { text: "Hello", fill: "" },
      { text: name || "you", fill: "white", hold: !!name },
    ],
  };
});

// Kratos sends a refused sign-up back to this page, so clear the flag that
// onSubmit set. A sign-up that succeeds leaves for another page.
onMounted(takeNewSignup);

console.log(); // required so async IIFE below doesn't trigger Nuxt 5xx
function onSubmit(event) {
  submitted.value = true;
  if (
    passwordErrors.value.length > 0 ||
    firstnameLengthError.value ||
    consentMissing.value
  ) {
    return;
  }
  markNewSignup();
  return send(event.target);
}

async function send(form) {
  if (sending || signedIn.value) return;
  sending = true;
  try {
    // Pressed before Kratos has given the form its flow: it is sent as soon as that is there.
    await flowReady;
    if (!registerURLWithFlowQuery.value) await setFlowIDAndCSRFToken();
    await nextTick();
    const { ok, leaving, data } = await sendForm(
      form,
      registerURLWithFlowQuery.value
    );
    if (leaving) return;
    if (ok) {
      signedIn.value = true;
      await goIn(returnTo.value, { created: true });
      return;
    }
    takeNewSignup();
    if (data?.ui) {
      takeFlow(data);
      readRefusal(data);
      tries.value += 1;
      return;
    }
    // The flow is too old, or already used: take a new one, and the form can be sent again.
    await setFlowIDAndCSRFToken();
    toast.warning("That took too long. Please sign up again.");
  } catch (error) {
    console.error(error);
    signedIn.value = false;
    takeNewSignup();
    toast.error("Something went wrong. Please try again.");
  } finally {
    sending = false;
  }
}

function readRefusal(flow) {
  refusal.value = "";
  flow?.ui?.messages?.forEach((message) => {
    if (message.type === "error") {
      refusal.value = message.text || "refused";
      if (message.text?.toLowerCase().includes("expired")) {
        toast.error(
          "Your session has expired. Please start the registration process again."
        );
        return;
      }
      if (message.id === 4000007) {
        toast.error("An account with the same email exists already!");
      } else {
        toast.error(message.text);
      }
    }
  });
  flow?.ui?.nodes?.forEach((node) => {
    if (node.attributes.name === "traits.email") {
      errors.value.email = node.messages
        .map((message) => message.text)
        .join(", ");
    }
    if (node.attributes.name === "password") {
      errors.value.password = node.messages
        .map((message) => message.text)
        .join(", ");
    }
    if (node.attributes.name === "traits.name.first") {
      errors.value.firstname = node.messages
        .map((message) => message.text)
        .join(", ");
    }
    if (node.attributes.name === "traits.name.last") {
      errors.value.lastname = node.messages
        .map((message) => message.text)
        .join(", ");
    }
  });
}

const flowReady = (async () => {
  if (import.meta.client) {
    loadConsentConfig();
    const user = getUserData();
    if (user && user?.role == "admin-user") {
      navigateTo("/");
      return;
    }
    if (route.query.flow) {
      try {
        await $fetch(kratosUrl + "/self-service/registration/flows", {
          method: "GET",
          credentials: "include",
          headers: {
            Accept: "application/json",
          },
          query: {
            id: route.query.flow,
          },
          onResponseError({ response }) {
            if (response.status === 400) {
              toast.warning(
                "Please fill out the form correctly, password or email was incorrect"
              );
            }
          },
          onResponse({ response }) {
            if (!returnTo.value) {
              returnTo.value = returnToPathFromUrl(response?._data?.return_to);
            }
            readRefusal(response?._data);
          },
        });
        looked();
        await setFlowIDAndCSRFToken();
      } catch (error) {
        console.error(error);
        looked();
        await setFlowIDAndCSRFToken();
      }
    } else {
      await setFlowIDAndCSRFToken();
    }
  }
  // Not on the server: a flow belongs to the browser that asked for it.
})();

function takeFlow(flow) {
  csrfToken.value = flow?.ui?.nodes.find(
    (node) => node.attributes.name === "csrf_token"
  )?.attributes?.value;
  registerURLWithFlowQuery.value = flow?.ui?.action;
}

async function setFlowIDAndCSRFToken() {
  try {
    const kratosResponse = await $fetch(
      kratosUrl + "/self-service/registration/browser",
      {
        method: "GET",
        headers: {
          Accept: "application/json",
        },
        credentials: "include",
        query: returnTo.value
          ? { return_to: `${window.location.origin}${returnTo.value}` }
          : {},
        onResponseError({ response }) {
          console.error(
            "error while getting the flow id from the server",
            response
          );
        },
      }
    );

    router.replace(
      returnTo.value
        ? `?flow=${kratosResponse?.id}&returnTo=${encodeURIComponent(
            returnTo.value
          )}`
        : `?flow=${kratosResponse?.id}`
    );
    takeFlow(kratosResponse);
  } catch (error) {
    console.error(error);
  }
}
</script>

<template>
  <AccountWall
    title="Create Account"
    note="Join the platform and start your journey in seconds."
    :known="known"
    :tall="545"
    :say="wall.say"
    :rows="wall.rows"
    tone="sun"
  >
    <form
      method="POST"
      :action="registerURLWithFlowQuery"
      enctype="application/json"
      @submit.prevent="onSubmit"
    >
      <div class="ac-pair">
        <AccountField
          id="firstname"
          v-model="firstname"
          label="First Name"
          name="traits.name.first"
          :icon="User"
          :error="firstnameError"
          :aria-invalid="Boolean(firstnameError)"
          :aria-describedby="firstnameError ? 'firstname-error' : undefined"
          autocomplete="given-name"
          placeholder="John"
          required
        />
        <AccountField
          id="lastname"
          v-model="lastname"
          label="Last Name"
          name="traits.name.last"
          :icon="User"
          :error="errors.lastname"
          autocomplete="family-name"
          placeholder="Doe"
          required
        />
      </div>
      <AccountField
        id="email"
        v-model="email"
        label="Email Address"
        type="email"
        name="traits.email"
        :icon="Mail"
        :error="errors.email"
        :tries="tries"
        autocomplete="username"
        placeholder="you@example.com"
        required
      />
      <AccountField
        id="password"
        v-model="password"
        label="Password"
        name="password"
        secret
        :icon="Lock"
        :error="errors.password"
        :tries="tries"
        autocomplete="new-password"
        placeholder="••••••••"
        required
      >
        <template v-if="submitted && passwordErrors.length" #error>
          <ul class="ac-errors">
            <li v-for="err in passwordErrors" :key="err" class="ac-error">
              <AlertCircle aria-hidden="true" :stroke-width="2.2" />{{ err }}
            </li>
          </ul>
        </template>
        <AccountStrength :password="password" :errors="passwordErrors" />
      </AccountField>

      <!-- Consent (only when the consent flow is enabled) -->
      <ConsentCheckbox
        id="signup-consent"
        v-model="consentTicked"
        :config="consentConfig"
        :text="consentConfig.signup_text"
      />

      <input type="hidden" name="csrf_token" :value="csrfToken" />
      <input type="hidden" name="method" value="password" />
      <input
        v-if="consentConfig.enabled && consentTicked"
        type="hidden"
        name="traits.consent_version"
        :value="consentConfig.version"
      />

      <StageButton
        type="submit"
        class="ac-go"
        :class="{ waking: !awake && !consentMissing }"
        :disabled="!awake || consentMissing"
      >
        <span>Sign Up</span>
        <ArrowRight :stroke-width="2.4" />
      </StageButton>
    </form>
    <p class="ac-foot">
      Already have an account?
      <NuxtLink :to="signInLink" class="ac-link">Sign In</NuxtLink>
    </p>
  </AccountWall>
</template>
