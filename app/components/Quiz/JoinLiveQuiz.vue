<template>
  <div
    class="relative mx-auto w-full max-w-4xl -rotate-1 bg-jv-yellow/85 p-4 text-center shadow-brutal jv-border-rough sm:p-5"
  >
    <div
      class="flex flex-col items-center gap-4 md:flex-row md:justify-between md:gap-6 md:text-left"
    >
      <div class="flex items-center gap-3">
        <div
          class="grid size-10 shrink-0 place-items-center bg-jv-coral text-white shadow-brutal-sm jv-border-rough"
          aria-hidden="true"
        >
          <Gamepad2 class="size-5" />
        </div>
        <div>
          <h2
            class="font-headings text-[20px] leading-tight text-jv-ink sm:text-[24px]"
          >
            Join a Live Quiz
          </h2>
          <p
            class="mt-1 font-body text-[13px] leading-snug text-jv-ink/80 sm:text-[15px]"
          >
            Enter your invitation code to jump straight in.
          </p>
        </div>
      </div>

      <form
        :action="`${baseUrl}/join`"
        method="get"
        class="flex w-full max-w-md shrink-0 items-stretch gap-2 bg-white p-1.5 shadow-brutal-sm jv-border-rough md:w-[20rem]"
      >
        <div class="jv-focus-within flex min-w-0 flex-1 items-center gap-2">
          <Hash class="ml-1.5 size-4 shrink-0 text-jv-ink/60" />
          <input
            type="text"
            name="code"
            inputmode="numeric"
            autocomplete="off"
            aria-label="Invitation code"
            placeholder="Enter 6-digit code"
            class="w-full min-w-0 bg-transparent px-1 py-2 text-left font-mono text-[17px] font-bold tracking-[0.15em] text-jv-ink outline-none placeholder:font-body placeholder:text-[13px] placeholder:font-normal placeholder:tracking-normal placeholder:text-jv-muted/70"
            @input="sanitizeCode"
          />
        </div>
        <button
          type="submit"
          class="h-10 shrink-0 self-center rounded-full border-2 border-jv-ink bg-jv-coral px-5 text-[16px] font-bold text-white shadow-brutal-sm transition-transform hover:-rotate-1 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
        >
          Join Game
        </button>
      </form>
    </div>
  </div>
</template>

<script setup>
import { Gamepad2, Hash } from "lucide-vue-next";

const { baseUrl } = useRuntimeConfig().public;

// Keep digits only so a pasted code like "123 456" still submits the right six digits.
const sanitizeCode = (event) => {
  event.target.value = event.target.value.replace(/\D/g, "").slice(0, 6);
};
</script>
