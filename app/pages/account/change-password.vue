<template>
  <AccountWall
    title="Change Password"
    note="Please enter your new password."
    :tall="436"
    :say="wall.say"
    :rows="wall.rows"
  >
    <form @submit.prevent="handleChangePassword">
      <AccountField
        id="newPassword"
        v-model="password.new"
        label="New Password"
        secret
        :icon="Lock"
        autocomplete="new-password"
        placeholder="Enter new password"
        required
      >
        <AccountStrength :password="password.new" :errors="passwordErrors" />
      </AccountField>
      <AccountField
        id="confirmPassword"
        v-model="password.confirm"
        label="Confirm Password"
        secret
        :icon="Lock"
        autocomplete="new-password"
        placeholder="Confirm new password"
        required
      />
      <ul
        v-if="
          passwordRequestError || (passwordSubmitted && passwordErrors.length)
        "
        class="ac-errors"
        role="alert"
      >
        <li v-if="passwordRequestError" class="ac-error">
          <AlertCircle aria-hidden="true" :stroke-width="2.2" />{{
            passwordRequestError
          }}
        </li>
        <template v-if="passwordSubmitted">
          <li v-for="err in passwordErrors" :key="err" class="ac-error">
            <AlertCircle aria-hidden="true" :stroke-width="2.2" />{{ err }}
          </li>
        </template>
      </ul>
      <StageButton type="submit" class="ac-go">
        Change Password
        <ArrowRight :stroke-width="2.4" />
      </StageButton>
      <StageButton
        type="button"
        variant="ghost"
        class="ac-cancel"
        @click="handleCancel"
        >Cancel</StageButton
      >
    </form>
  </AccountWall>
</template>

<script setup>
import { usePush } from "notivue";
import { computed, toRef } from "vue";
import { Lock, AlertCircle, ArrowRight } from "lucide-vue-next";
import { useUserPasswordRules } from "@/composables/user_password_rules";

import AccountStrength from "@/components/account/Strength.vue";
import { REFUSED } from "@/composables/account_flow";
import AccountWall from "@/components/account/Wall.vue";
import AccountField from "@/components/account/Field.vue";
import StageButton from "@/components/landing/stage/StageButton.vue";

definePageMeta({
  layout: "stage",
  hideFooter: true,
});

useSeoMeta({
  title: "Change Password - jovVix",
  description:
    "Update your jovVix account password to keep your quizzes and data secure.",
  robots: "noindex, nofollow",
});

const toast = usePush();
const url = useRuntimeConfig().public;

const password = reactive({
  new: "",
  confirm: "",
});

const newPasswordRef = toRef(password, "new");

const { passwordErrors } = useUserPasswordRules(newPasswordRef);

const passwordRequestError = ref("");
const passwordSubmitted = ref(false);
const wall = computed(() =>
  passwordRequestError.value
    ? REFUSED
    : {
        say: "change",
        rows: [
          { text: "New", fill: "" },
          { text: "key", fill: "sun" },
        ],
      }
);
const flow = ref("");
const csrfToken = ref("");

const fetchFlowIdAndCsrfToken = async () => {
  try {
    const response = await fetch(
      `${url.kratosUrl}/self-service/settings/browser?aal=&refresh=&return_to=`,
      {
        method: "GET",
        headers: {
          Accept: "application/json",
        },
        credentials: "include",
      }
    );

    if (!response.ok) {
      throw new Error(`Error: ${response.statusText}`);
    }

    const data = await response.json();
    flow.value = data.id;
    csrfToken.value = data.ui.nodes.find(
      (node) => node.attributes.name === "csrf_token"
    ).attributes.value;
  } catch (error) {
    console.error("Error fetching flow ID and CSRF token:", error);
  }
};

const handleChangePassword = async () => {
  passwordSubmitted.value = true;

  try {
    if (passwordErrors.value.length > 0) {
      return;
    }

    if (password.new !== password.confirm) {
      passwordRequestError.value = "Passwords do not match.";
      return;
    }

    await fetchFlowIdAndCsrfToken();

    const response = await fetch(
      `${url.kratosUrl}/self-service/settings?flow=${flow.value}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        credentials: "include",
        body: JSON.stringify({
          password: password.new,
          csrf_token: csrfToken.value,
          method: "password",
        }),
      }
    );

    if (!response.ok) {
      const errorData = await response.json();
      if (errorData?.error?.id === "session_refresh_required") {
        window.location.href = errorData.redirect_browser_to;
        return;
      }

      const nodeError = errorData?.ui?.nodes
        ?.flatMap((n) => n.messages || [])
        ?.find((m) => m.type === "error")?.text;
      const uiError = errorData?.ui?.messages?.find(
        (m) => m.type === "error"
      )?.text;

      throw new Error(
        nodeError ||
          uiError ||
          errorData?.error?.message ||
          errorData?.message ||
          "Failed to update password"
      );
    }

    passwordRequestError.value = "";

    password.new = "";
    password.confirm = "";

    toast.success("Password updated successfully.");

    navigateTo("/admin");
  } catch (error) {
    passwordRequestError.value = error.message;
  }
};

const handleCancel = () => {
  navigateTo("/admin");
};
</script>
