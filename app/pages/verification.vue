<template>
  <AccountWall
    title="Verify Your Email"
    note="Enter the verification code sent to your email."
    :alert="alert"
    tone="sun"
    :known="known"
    :tall="327"
    :say="wall.say"
    :rows="wall.rows"
  >
    <form
      method="post"
      :action="verificationUrl"
      enctype="application/json"
      @submit.prevent="onSubmit"
    >
      <AccountField
        id="code"
        v-model="code"
        label="Verification Code"
        name="code"
        maxlength="6"
        code
        :wrong="refused"
        :tries="tries"
        :icon="ShieldCheck"
        autocomplete="one-time-code"
        inputmode="numeric"
        placeholder="123456"
        required
      />
      <input type="hidden" name="method" value="code" />
      <input type="hidden" name="csrf_token" :value="csrfToken" />
      <StageButton
        type="submit"
        class="ac-go"
        :class="{ waking: !awake }"
        :disabled="!awake"
      >
        Verify
        <ArrowRight :stroke-width="2.4" />
      </StageButton>
    </form>
  </AccountWall>
</template>

<script setup>
import { usePush } from "notivue";
import { ShieldCheck, ArrowRight } from "lucide-vue-next";
import AccountWall from "@/components/account/Wall.vue";
import AccountField from "@/components/account/Field.vue";
import StageButton from "@/components/landing/stage/StageButton.vue";
import {
  goIn,
  REFUSED,
  sendForm,
  useAwake,
  useFlowVerdict,
} from "@/composables/account_flow";

definePageMeta({
  layout: "stage",
  hideFooter: true,
});

useSeoMeta({
  title: "Verify Account - jovVix",
  description:
    "Verify your jovVix account email to activate quiz hosting and account features.",
  robots: "noindex, nofollow",
});

const { kratosUrl } = useRuntimeConfig().public;
const route = useRoute("");
const toast = usePush();

const code = ref("");
const csrfToken = ref("");
const refused = ref(false);
const alert = ref("");
const verified = ref(false);
const tries = ref(0);
const awake = useAwake();
let sending = false;
const { known, looked } = useFlowVerdict("verification", (ids) => {
  refused.value = ids.length > 0;
});
const wall = computed(() => {
  if (verified.value)
    return {
      say: "verified",
      rows: [
        { text: "All", fill: "" },
        { text: "set", fill: "white" },
      ],
    };
  if (refused.value) return REFUSED;
  return {
    say: "verification",
    rows: [
      { text: "Almost", fill: "" },
      { text: "there", fill: "white" },
    ],
  };
});

onMounted(async () => {
  await fetchFlowIdAndCsrfToken();
  looked();
});

const fetchFlowIdAndCsrfToken = async () => {
  try {
    const response = await fetch(
      `${kratosUrl}/self-service/verification/flows?id=${route.query.flow}`,
      {
        method: "GET",
        headers: {
          Accept: "application/json",
        },
        credentials: "include",
      }
    );

    if (!response.ok) {
      throw new Error(`Failed to fetch CSRF token: ${response.statusText}`);
    }

    const data = await response.json();
    csrfToken.value = data.ui.nodes.find(
      (node) => node.attributes.name === "csrf_token"
    ).attributes.value;

    data?.ui?.messages?.forEach((element) => {
      if (element.type === "error") {
        refused.value = true;
        alert.value = element.text;
      } else if (element.id === 1080001 || element.id === 1080003) {
        toast.success("Verification code sent to your email.");
      } else {
        toast.success(element.text);
      }
    });
    if (data.state === "passed_challenge") {
      navigateTo(data.ui.action, { external: true });
    }
  } catch (error) {
    console.error("Error fetching flow ID and CSRF token:", error.message);
  }
};

/* The code is sent without leaving the page. A right one goes on to the app when this browser is
   signed in, and to sign in when it is not. */
async function onSubmit(event) {
  if (sending || verified.value) return;
  sending = true;
  try {
    const { ok, leaving, data } = await sendForm(
      event.target,
      verificationUrl.value
    );
    if (leaving) return;
    if (ok && data?.state === "passed_challenge") {
      refused.value = false;
      alert.value = "";
      verified.value = true;
      const next = returnToPathFromUrl(data.return_to);
      await goIn(next || "/", { guest: "/account/login" });
      return;
    }
    const wrong = [
      ...(data?.ui?.messages || []),
      ...(data?.ui?.nodes || []).flatMap((node) => node.messages || []),
    ].find((message) => message.type === "error");
    refused.value = true;
    alert.value =
      wrong?.text || "This link is too old. Please ask for a new code.";
    tries.value += 1;
  } catch (error) {
    console.error(error);
    toast.error("Something went wrong. Please try again.");
  } finally {
    sending = false;
  }
}

const verificationUrl = computed(
  () =>
    `${kratosUrl}/self-service/verification?token=${code.value}&flow=${route.query.flow}`
);
</script>
