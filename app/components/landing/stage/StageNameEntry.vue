<template>
  <!-- Asks for the name (and face) someone plays under. Two shapes of the same form:
       "bar" is one row, for a screen where the stage itself asks the question and the page
       only has to take the answer; "card" stands alone and carries the question too. -->
  <form
    class="stage-name-entry flex rounded-[18px] border-[2.5px] border-jv-ink bg-jv-white font-stage text-jv-ink shadow-brutal"
    :class="
      bar
        ? 'flex-wrap items-center gap-3 py-2.5 pl-3 pr-3'
        : 'flex-col gap-4 p-[clamp(16px,4vw,26px)]'
    "
    :aria-labelledby="headingId"
    @submit.prevent="submit"
  >
    <div :class="bar || hideHeading ? 'sr-only' : 'flex flex-col gap-1.5'">
      <h1
        :id="headingId"
        class="font-stage-display text-[clamp(1.35rem,5.4vw,1.9rem)] font-bold leading-[1.1] tracking-[-0.02em] text-balance"
      >
        {{ heading }}
      </h1>
      <p v-if="lede" class="text-[.95rem] text-jv-muted">{{ lede }}</p>
    </div>

    <div class="flex min-w-0 flex-1 items-stretch gap-2.5">
      <button
        type="button"
        class="group relative size-[50px] shrink-0 cursor-pointer rounded-[12px] border-[2.5px] border-jv-ink bg-jv-mint shadow-[0_4px_0_var(--jv-ink)] [transition:transform_.08s,box-shadow_.08s] active:translate-y-[3px] active:shadow-[0_1px_0_var(--jv-ink)]"
        :aria-label="`Change picture (now ${avatarName})`"
        title="Change picture"
        @click="reroll"
      >
        <img
          v-if="avatarUrl"
          :key="avatarName"
          :src="avatarUrl"
          alt=""
          width="96"
          height="96"
          class="stage-name-face absolute inset-0 size-full rounded-[9px] object-cover"
        />
        <span
          class="absolute -bottom-1.5 -right-1.5 grid size-[22px] place-items-center rounded-full border-2 border-jv-white bg-jv-ink text-white"
          aria-hidden="true"
        >
          <RefreshCw
            class="size-3 [transition:rotate_.3s] group-hover:rotate-180"
            :stroke-width="2.6"
          />
        </span>
      </button>
      <label
        class="flex min-w-0 flex-1 cursor-text items-center gap-2 rounded-[12px] border-[2.5px] border-jv-ink bg-jv-white px-[.9em] focus-within:outline-[3px] focus-within:outline-offset-[3px] focus-within:outline-jv-ink"
      >
        <span class="sr-only">{{ label }}</span>
        <input
          ref="input"
          v-model="name"
          type="text"
          name="username"
          maxlength="12"
          autocomplete="off"
          autocapitalize="words"
          spellcheck="false"
          enterkeyhint="go"
          :placeholder="placeholder"
          class="h-[45px] w-full min-w-0 bg-transparent text-[1.05rem] font-semibold text-jv-ink outline-none placeholder:font-normal placeholder:text-jv-muted/70"
        />
        <span
          class="shrink-0 text-[.78rem] tabular-nums text-jv-muted"
          aria-hidden="true"
        >
          {{ cleanName.length }}/12
        </span>
      </label>
    </div>

    <!-- Guests agree to the terms here, only when the consent flow is on, before they press
         the button. In the one-row shape it takes a row of its own under the name. -->
    <div
      v-if="consentConfig.enabled || configError"
      class="flex flex-col gap-1.5"
      :class="{ 'order-last basis-full px-1 pb-1': bar }"
    >
      <ConsentCheckbox
        :id="consentId"
        v-model="consentTicked"
        :config="consentConfig"
        :text="consentConfig.join_text"
        :default-text="DEFAULT_JOIN_TEXT"
      />
      <p
        v-if="configError"
        role="alert"
        class="text-[.86rem] font-bold text-jv-accent-red"
      >
        Could not load the privacy settings. Please try again.
      </p>
    </div>

    <div class="flex items-center gap-3" :class="{ 'flex-wrap': !bar }">
      <StageButton
        type="submit"
        variant="coral"
        :class="{ 'flex-1': !bar }"
        :disabled="!canSubmit"
      >
        <Loader2
          v-if="submitting"
          class="size-[1.15em] animate-spin"
          :stroke-width="2.6"
        />
        {{ submitting ? busyLabel : submitLabel }}
        <ArrowRight
          v-if="!submitting"
          class="size-[1.15em]"
          :stroke-width="2.6"
        />
      </StageButton>
      <slot name="aside" />
    </div>
  </form>
</template>

<script setup>
import { computed, onMounted, ref, useId, watch } from "vue";
import { ArrowRight, Loader2, RefreshCw } from "lucide-vue-next";
import ConsentCheckbox from "@/components/common/ConsentCheckbox.vue";
import StageButton from "@/components/landing/stage/StageButton.vue";
import { getAvatarUrlByName, getRandomAvatarName } from "@/composables/avatar";
import { DEFAULT_JOIN_TEXT, loadConsentConfig } from "@/composables/consent";

const props = defineProps({
  layout: { type: String, default: "card" },
  heading: { type: String, default: "Pick your name" },
  // When something else on the screen already asks, the heading is kept for screen readers only.
  hideHeading: { type: Boolean, default: false },
  lede: { type: String, default: "" },
  label: { type: String, default: "Your name" },
  placeholder: { type: String, default: "Type your name" },
  submitLabel: { type: String, default: "Continue" },
  busyLabel: { type: String, default: "Setting up…" },
  initialName: { type: String, default: "" },
  // A returning guest's current face; empty means a random one.
  initialAvatar: { type: String, default: "" },
  submitting: { type: Boolean, default: false },
  autofocus: { type: Boolean, default: true },
});
// `typing` carries the name as it stands, so a stage can show it while it is typed.
const emit = defineEmits(["submit", "typing"]);

const bar = computed(() => props.layout === "bar");
const headingId = `${useId()}-heading`;

const input = ref(null);
const oneWord = (value) => (value || "").trim().replace(/\s+/g, "");
const startName = (props.initialName || "").slice(0, 12);
const name = ref(startName);
// A name is one word: the same rule the old form applied.
const cleanName = computed(() => oneWord(name.value));

// Guests tick the same consent box as on the join page, only when the consent flow is on.
// With the flow off nothing shows and nothing changes.
const consentId = `${useId()}-consent`;
const consentConfig = ref({ enabled: false, loaded: false });
const consentTicked = ref(false);
// Shown when the consent settings could not be loaded, so the box cannot show.
const configError = ref(false);
const consentMissing = computed(
  () => consentConfig.value.enabled && !consentTicked.value
);
const canSubmit = computed(
  () => !props.submitting && !consentMissing.value && cleanName.value.length > 0
);
watch(cleanName, (value) => emit("typing", value), { immediate: true });

// The face is picked in the browser, so the server and the first paint agree on none.
const avatarName = ref("");
const avatarUrl = computed(() =>
  avatarName.value ? getAvatarUrlByName(avatarName.value) : ""
);
const reroll = () => {
  avatarName.value = getRandomAvatarName();
};

const submit = async () => {
  if (!canSubmit.value) return;
  configError.value = false;
  // The settings load in the background. If they have not loaded yet, try once more now:
  // when the flow is on, the box then shows and must be ticked before the guest is created.
  if (!consentConfig.value.loaded) {
    consentConfig.value = await loadConsentConfig();
    // Still not loaded: nobody can tell whether consent is needed, so nothing is sent.
    if (!consentConfig.value.loaded) {
      configError.value = true;
      return;
    }
    if (consentMissing.value) return;
  }
  emit("submit", {
    name: cleanName.value,
    avatarName: avatarName.value,
    consent: consentConfig.value.enabled && consentTicked.value,
    // True when a returning guest kept the name and face the form opened with, so the page
    // can keep that guest instead of making a new one.
    unchanged:
      Boolean(props.initialName) &&
      cleanName.value === oneWord(startName) &&
      avatarName.value === props.initialAvatar,
  });
};

onMounted(async () => {
  if (props.initialAvatar) avatarName.value = props.initialAvatar;
  else reroll();
  if (props.autofocus) input.value?.focus({ preventScroll: true });
  consentConfig.value = await loadConsentConfig();
});
</script>

<style scoped>
/* a new face pops in */
.stage-name-face {
  animation: stage-name-face 0.22s cubic-bezier(0.2, 1.5, 0.4, 1);
}

@keyframes stage-name-face {
  from {
    transform: scale(0.6);
  }
}

@media (prefers-reduced-motion: reduce) {
  .stage-name-face {
    animation: none;
  }
}
</style>
