<template>
  <section
    aria-labelledby="home-hero-title"
    :class="
      compact
        ? 'pt-0 items-start'
        : 'pt-12 sm:pt-16 xl:pt-10 items-center min-[900px]:min-h-[24rem] xl:min-h-[26rem]'
    "
    class="relative isolate grid gap-8 text-center pb-0 min-[900px]:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] xl:grid-cols-[minmax(0,2.9fr)_minmax(0,1fr)] min-[900px]:gap-8 min-[900px]:text-left xl:gap-10"
  >
    <div
      class="pointer-events-none absolute -inset-x-4 -top-4 bottom-0 -z-10 jv-grid sm:-inset-x-6 md:-inset-x-8 md:-top-5"
      aria-hidden="true"
    ></div>

    <div class="min-w-0">
      <p
        class="mb-5 inline-flex items-center gap-2.5 font-body text-sm font-black tracking-wider text-jv-ink"
      >
        <Sparkle
          class="size-4 fill-jv-coral text-jv-coral"
          aria-hidden="true"
        />
        <span
          class="underline decoration-jv-yellow decoration-[3px] underline-offset-[6px]"
        >
          EXPLORE, LEARN, QUIZ!
        </span>
      </p>
      <h1
        id="home-hero-title"
        class="font-headings text-[clamp(1.375rem,5.6vw,2.25rem)] leading-[1.15] text-jv-ink md:text-[2rem] lg:text-[1.625rem] xl:text-[clamp(2.75rem,3.4vw,3.5rem)] 2xl:text-[3.5rem]"
      >
        <span class="block">Run a Quiz Night</span>
        <span class="mt-3 block">
          for Your
          <span class="jv-highlight box-decoration-clone px-1.5"
            >Meetup, Party or Family</span
          >
        </span>
      </h1>
      <p class="mt-4 text-base text-jv-muted sm:text-lg">
        Everyone plays on their phone. Pick a ready-made quiz and host it now,
        no account needed.
      </p>
      <NuxtLink
        to="/quizzes"
        class="mt-4 inline-flex lg:hidden items-center justify-center gap-2 font-headings jv-border-uneven shadow-brutal transition-transform hover:rotate-[2deg] active:shadow-none bg-jv-coral text-white px-6 py-2.5 text-base"
      >
        <Play class="size-5" :stroke-width="2.5" />
        Host a quiz now
      </NuxtLink>
      <dl
        class="mx-auto mt-6 flex w-fit flex-wrap justify-start gap-x-9 gap-y-4 border-t border-dashed border-jv-ink/25 pt-4 text-left text-sm min-[900px]:mx-0"
      >
        <div>
          <dt class="flex items-center gap-2 font-black text-jv-ink">
            <Users
              class="size-5 rounded-sm bg-jv-yellow-soft p-0.5"
              aria-hidden="true"
            />
            Demo instance
          </dt>
          <dd class="mt-1 pl-7 text-jv-muted">
            Up to <strong class="text-jv-ink">100 concurrent users</strong>
          </dd>
        </div>
        <div>
          <dt class="flex items-center gap-2">
            <Server
              class="size-5 rounded-sm bg-jv-mint p-0.5 text-jv-ink"
              aria-hidden="true"
            />
            <a
              href="https://jovvix.com/docs/deployment-guide/"
              class="font-black text-jv-ink"
              >Deploy your own</a
            >
          </dt>
          <dd class="mt-1 pl-7 text-jv-muted">
            Full control on your infrastructure
          </dd>
        </div>
      </dl>
    </div>

    <figure
      class="hidden w-full max-w-[380px] justify-self-end px-2 min-[900px]:block"
    >
      <div class="relative mx-auto rotate-[3deg]">
        <span
          class="absolute left-1/2 top-[-10px] z-20 h-5 w-14 -translate-x-1/2 rounded-[7px] border-[2px] border-jv-ink bg-jv-slate shadow-brutal-sm"
          aria-hidden="true"
        ></span>
        <div
          class="relative overflow-hidden bg-jv-white p-2 shadow-brutal-lg jv-border-rough sm:p-3"
        >
          <NuxtImg
            src="/images/landing/homepage-hero-section.png"
            alt="Live quiz preview"
            width="334"
            height="258"
            densities="1x"
            format="webp"
            preload
            class="h-auto w-full"
          />
        </div>
        <div
          class="absolute bottom-[-15px] left-0 grid size-10 rotate-[-10deg] place-items-center rounded-[8px] border-[3px] border-jv-ink bg-white text-jv-coral shadow-brutal-sm sm:left-[-14px] sm:size-12"
        >
          <Users class="size-5 sm:size-6" :stroke-width="2.5" />
        </div>
      </div>
    </figure>
  </section>
</template>

<script setup>
defineProps({ compact: { type: Boolean, default: false } });

import { Play, Server, Sparkle, Users } from "lucide-vue-next";
</script>
