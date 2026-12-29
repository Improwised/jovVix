<script setup>
import { usePush } from "notivue";
import { Mail, ArrowRight } from "lucide-vue-next";
import AccountWall from "@/components/account/Wall.vue";
import AccountField from "@/components/account/Field.vue";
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
  title: "Reset Password - jovVix",
  description:
    "Reset your jovVix account password securely. Enter your email to receive a recovery link and regain access to your quiz dashboard.",
  ogTitle: "Reset Password - jovVix",
  ogDescription:
    "Reset your jovVix account password securely. Enter your email to receive a recovery link and regain access to your quiz dashboard.",
  ogUrl: seoCanonical,
});

const toast = usePush();
const urls = useRuntimeConfig().public;
const kratosUrl = urls.kratosUrl;
const email = ref("");
const isLoading = ref(false);

const handleForgotPassword = async () => {
  if (!email.value) {
    toast.error("Please enter your email first!");
    return;
  }

  isLoading.value = true;

  try {
    const recoveryResponse = await fetch(
      `${kratosUrl}/self-service/recovery/browser`,
      {
        credentials: "include",
        headers: {
          Accept: "application/json",
        },
      }
    );
    const recovery = await recoveryResponse.json();

    const recoverypage = recovery?.ui?.action;
    const csrfToken = recovery?.ui?.nodes?.find(
      (node) => node?.attributes?.name === "csrf_token"
    )?.attributes?.value;

    await fetch(recoverypage, {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        email: email.value ? email.value.trim() : "",
        csrf_token: csrfToken,
        method: "code",
      }),
    });

    navigateTo(`/recovery?flow=${recovery.id}`);
  } catch (error) {
    console.error(error);
    toast.error("Something went wrong. Please try again.");
  } finally {
    isLoading.value = false;
  }
};
</script>

<template>
  <AccountWall
    title="Forgot Password"
    note="Enter your email and we'll send you a reset code."
    :tall="327"
    say="forgot"
    :rows="[
      { text: 'Lost', fill: '' },
      { text: 'key', fill: 'sun' },
    ]"
  >
    <form @submit.prevent="handleForgotPassword">
      <AccountField
        id="email"
        v-model="email"
        label="Email Address"
        type="email"
        :icon="Mail"
        autocomplete="username"
        placeholder="you@example.com"
        required
      />
      <StageButton type="submit" class="ac-go" :disabled="isLoading">
        {{ isLoading ? "Sending..." : "Send Reset Code" }}
        <ArrowRight v-if="!isLoading" :stroke-width="2.4" />
      </StageButton>
    </form>
    <p class="ac-foot">
      <NuxtLink to="/account/login" class="ac-link">Back to Sign In</NuxtLink>
    </p>
  </AccountWall>
</template>
