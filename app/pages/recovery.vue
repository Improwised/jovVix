<template>
  <AccountWall
    title="Recover Account"
    note="If an account exists for this email, you will receive a recovery code shortly."
    :tall="333"
    :alert="otpError"
    :say="wall.say"
    :rows="wall.rows"
  >
    <form @submit.prevent="verifyOTP">
      <AccountField
        id="otp"
        v-model="otp"
        label="OTP Code"
        code
        :icon="KeyRound"
        :wrong="!!otpError"
        :tries="tries"
        autocomplete="one-time-code"
        inputmode="numeric"
        placeholder="Enter OTP code"
      />
      <StageButton type="submit" class="ac-go" :disabled="isLoading">
        {{ isLoading ? "Verifying..." : "Submit" }}
        <ArrowRight v-if="!isLoading" :stroke-width="2.4" />
      </StageButton>
    </form>
    <p class="ac-foot">
      Back to
      <NuxtLink to="/account/login" class="ac-link">Sign in</NuxtLink>
    </p>
  </AccountWall>
</template>

<script setup>
import { computed, ref, onMounted } from "vue";
import { useRoute } from "vue-router";
import { KeyRound, ArrowRight } from "lucide-vue-next";
import AccountWall from "@/components/account/Wall.vue";
import AccountField from "@/components/account/Field.vue";
import StageButton from "@/components/landing/stage/StageButton.vue";
import { REFUSED } from "@/composables/account_flow";

const config = useRuntimeConfig();
const { kratosUrl } = config.public;

definePageMeta({
  layout: "stage",
  hideFooter: true,
});

useSeoMeta({
  title: "Account Recovery - jovVix",
  description:
    "Recover access to your jovVix account using your secure recovery link.",
  robots: "noindex, nofollow",
});

const otp = ref("");
const otpError = ref("");
const flow = ref("");
const csrfToken = ref("");
const isLoading = ref(false);
const tries = ref(0);
const wall = computed(() =>
  otpError.value
    ? REFUSED
    : {
        say: "recovery",
        rows: [
          { text: "Check", fill: "" },
          { text: "email", fill: "sun" },
        ],
      }
);

const route = useRoute();

onMounted(async () => {
  await fetchFlowIdAndCsrfToken();
});

const updateFlowState = (data) => {
  const tokenNode = data?.ui?.nodes?.find(
    (node) => node?.attributes?.name === "csrf_token"
  );
  if (tokenNode?.attributes?.value) {
    csrfToken.value = tokenNode.attributes.value;
  }

  const messages = data?.ui?.messages || [];
  const errorMsg = messages.find((m) => m.type === "error");
  if (errorMsg) {
    otpError.value = errorMsg.text;
  }
};

const fetchFlowIdAndCsrfToken = async () => {
  try {
    flow.value = route.query.flow;

    if (!flow.value) {
      otpError.value = "Recovery session not found. Please request a new code.";
      return;
    }

    const response = await fetch(
      `${kratosUrl}/self-service/recovery/flows?id=${flow.value}`,
      {
        method: "GET",
        headers: {
          Accept: "application/json",
        },
        credentials: "include",
      }
    );

    if (!response.ok) {
      throw new Error(`Failed to fetch recovery flow: ${response.statusText}`);
    }

    const data = await response.json();
    updateFlowState(data);
  } catch (error) {
    console.error("Error fetching flow ID and CSRF token:", error.message);
  }
};

const verifyOTP = async () => {
  try {
    otpError.value = "";
    const cleanOtp = otp.value ? otp.value.trim() : "";
    if (!cleanOtp) {
      otpError.value = "Please enter the OTP code";
      return;
    }

    if (!flow.value) {
      otpError.value = "Recovery session is missing. Please restart recovery.";
      return;
    }

    isLoading.value = true;

    const otpVerificationResponse = await fetch(
      `${kratosUrl}/self-service/recovery?flow=${flow.value}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        credentials: "include",
        body: JSON.stringify({
          code: cleanOtp,
          csrf_token: csrfToken.value,
          method: "code",
        }),
      }
    );

    const responseData = await otpVerificationResponse.json();

    // 1. Successful verification in Kratos returns 422 with browser_location_change_required
    if (
      otpVerificationResponse.status === 422 &&
      responseData?.error?.id === "browser_location_change_required"
    ) {
      navigateTo("/account/change-password");
      return;
    }

    // 2. Kratos returned HTTP 200 (re-rendered flow with error messages or status)
    if (otpVerificationResponse.ok) {
      updateFlowState(responseData);

      const uiError = responseData?.ui?.messages?.find(
        (m) => m.type === "error"
      )?.text;

      const nodeError = responseData?.ui?.nodes
        ?.flatMap((n) => n.messages || [])
        ?.find((m) => m.type === "error")?.text;

      if (uiError || nodeError) {
        otpError.value = uiError || nodeError;
        return;
      }

      if (responseData.state === "passed_challenge") {
        navigateTo("/account/change-password");
        return;
      }
    }

    // 3. Any other non-OK response from Kratos
    const uiError = responseData?.ui?.messages?.find(
      (m) => m.type === "error"
    )?.text;
    const generalError =
      responseData?.error?.message ||
      responseData?.message ||
      responseData?.error?.reason;
    otpError.value =
      uiError || generalError || "The recovery code is invalid or has expired.";
  } catch (error) {
    console.error("Error verifying OTP:", error.message);
    otpError.value = error.message || "Failed to verify OTP";
  } finally {
    if (otpError.value) tries.value += 1;
    isLoading.value = false;
  }
};
</script>
