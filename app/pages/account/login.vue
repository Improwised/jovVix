<template>
  <AccountWall
    title="Sign In"
    note="Welcome to Jovvix"
    :alert="errors.password"
    :known="known"
    :tall="436"
    :say="wall.say"
    :rows="wall.rows"
  >
    <form
      method="POST"
      :action="loginURLWithFlowQuery"
      @submit.prevent="onSubmit"
    >
      <AccountField
        id="email"
        v-model="email"
        label="Email Address"
        type="email"
        name="identifier"
        :icon="Mail"
        :readonly="isIdentityLocked"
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
        :wrong="!!errors.password"
        :tries="tries"
        autocomplete="current-password"
        placeholder="••••••••"
        required
      >
        <p class="ac-aside">
          <NuxtLink to="/account/forgot-password" class="ac-link"
            >Forgot Password?</NuxtLink
          >
        </p>
      </AccountField>

      <input type="hidden" name="csrf_token" :value="csrfToken" />
      <input type="hidden" name="method" value="password" />

      <StageButton
        type="submit"
        class="ac-go"
        :class="{ waking: !awake }"
        :disabled="!awake"
      >
        <span>Sign In</span>
        <ArrowRight :stroke-width="2.4" />
      </StageButton>
    </form>
    <p class="ac-foot">
      Don't have an account?
      <NuxtLink :to="createAccountLink" class="ac-link"
        >Create an account</NuxtLink
      >
    </p>
  </AccountWall>
</template>

<script setup>
import { computed, nextTick, ref } from "vue";
import { Mail, Lock, ArrowRight } from "lucide-vue-next";
import { usePush } from "notivue";
import { useUsersStore } from "~~/store/users";
import AccountWall from "@/components/account/Wall.vue";
import AccountField from "@/components/account/Field.vue";
import {
  goIn,
  REFUSED,
  sendForm,
  useAwake,
  useFlowVerdict,
  WELCOMED,
} from "@/composables/account_flow";
import StageButton from "@/components/landing/stage/StageButton.vue";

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
  title: "Login - jovVix",
  description:
    "Log in to jovVix to create, host, and manage your real-time quizzes, view reports, and track participant scores from your dashboard.",
  ogTitle: "Login - jovVix",
  ogDescription:
    "Log in to jovVix to create, host, and manage your real-time quizzes, view reports, and track participant scores from your dashboard.",
  ogUrl: seoCanonical,
});

const userData = useUsersStore();
const { getUserData } = userData;
const route = useRoute();
const router = useRouter();
const toast = usePush();
const csrfToken = ref();
const loginURLWithFlowQuery = ref("");
const urls = useRuntimeConfig().public;
const email = ref("");
const password = ref("");
const isIdentityLocked = ref(false);
const unverified = ref(false);
const signedIn = ref(false);
const tries = ref(0);
const awake = useAwake();
let sending = false;
const returnTo = ref(route.query.returnTo || "");
const createAccountLink = computed(() =>
  returnTo.value
    ? `/account/register?returnTo=${encodeURIComponent(returnTo.value)}`
    : "/account/register"
);
const errors = ref({
  email: "",
  password: "",
  code: "",
});
const kratosUrl = urls.kratosUrl;
const NOT_VERIFIED = 4000010;
const BAD_CREDENTIALS =
  "The provided credentials are invalid, check for spelling mistakes in your password or email";
const { known, looked } = useFlowVerdict("login", (ids) => {
  if (ids[0] === NOT_VERIFIED) unverified.value = true;
  else if (ids.length) errors.value.password = BAD_CREDENTIALS;
});

/* What the letter wall behind the form says. */
const wall = computed(() => {
  if (signedIn.value)
    return {
      ...WELCOMED,
      rows: [WELCOMED.rows[0], { text: "in", fill: "sun" }],
    };
  if (errors.value.password) return REFUSED;
  if (unverified.value)
    return {
      say: "unverified",
      rows: [
        { text: "Check", fill: "" },
        { text: "email", fill: "sun" },
      ],
    };
  return {
    say: "login",
    rows: [
      { text: "Welcome", fill: "" },
      { text: "back", fill: "sun" },
    ],
  };
});

function readRefusal(messages) {
  if (messages?.[0]?.type !== "error") return;
  // error indicating unverified email
  if (messages[0].id === NOT_VERIFIED) {
    errors.value.password = "";
    unverified.value = true;
    toast.info("Please verify your email before logging in.");
    return;
  }
  errors.value.password = BAD_CREDENTIALS;
}

async function onSubmit(event) {
  if (sending || signedIn.value) return;
  sending = true;
  try {
    // Pressed before Kratos has given the form its flow: it is sent as soon as that is there.
    await flowReady;
    if (!loginURLWithFlowQuery.value) await setFlowIDAndCSRFToken();
    await nextTick();
    const { ok, leaving, data } = await sendForm(
      event.target,
      loginURLWithFlowQuery.value
    );
    if (leaving) return;
    if (ok) {
      errors.value.password = "";
      signedIn.value = true;
      await goIn(returnTo.value);
      return;
    }
    if (data?.ui) {
      takeFlow(data);
      readRefusal(
        data.ui.messages || data.ui.nodes?.flatMap((n) => n.messages || [])
      );
      tries.value += 1;
      document.getElementById("password")?.select();
      return;
    }
    // The flow is too old, or already used: take a new one, and the form can be sent again.
    await setFlowIDAndCSRFToken();
    toast.warning("That took too long. Please sign in again.");
  } catch (error) {
    console.error(error);
    signedIn.value = false;
    toast.error("Something went wrong. Please try again.");
  } finally {
    sending = false;
  }
}

const flowReady = (async () => {
  if (import.meta.client) {
    const user = getUserData();
    const isReauth = !!route.query.returnTo;

    if (!isReauth && user && user.role !== "guest-user") {
      navigateTo("/");
      return;
    }
    if (route.query.flow) {
      try {
        await $fetch(kratosUrl + "/self-service/login/flows", {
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
            readRefusal(response?._data?.ui?.messages);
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
  loginURLWithFlowQuery.value = flow?.ui?.action;
}

async function setFlowIDAndCSRFToken() {
  try {
    // Build return_to URL
    const returnToUrl = returnTo.value
      ? `${window.location.origin}${returnTo.value}`
      : `${window.location.origin}/`;

    const kratosResponse = await $fetch(
      kratosUrl + "/self-service/login/browser",
      {
        method: "GET",
        headers: {
          Accept: "application/json",
        },
        credentials: "include",
        query: {
          refresh: true,
          return_to: returnToUrl,
        },
        onResponseError({ response }) {
          console.error(
            "error while getting the flow id from the server",
            response
          );
        },
      }
    );
    const queryParams = returnTo.value
      ? `?flow=${kratosResponse?.id}&returnTo=${encodeURIComponent(
          returnTo.value
        )}`
      : `?flow=${kratosResponse?.id}`;

    router.replace(queryParams);
    takeFlow(kratosResponse);

    const identifierNode = kratosResponse?.ui?.nodes.find(
      (node) => node.attributes.name === "identifier"
    );
    isIdentityLocked.value = !!identifierNode?.attributes?.value;
    if (isIdentityLocked.value) {
      email.value = identifierNode.attributes.value;
    }
  } catch (error) {
    console.error(error);
  }
}
</script>
