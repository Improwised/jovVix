<template>
  <main class="ac" :style="{ '--guess': `${tall}px` }">
    <div ref="board" class="ac-board">
      <!-- where the words of the wall stand, one block large: the 3D wall takes its grid from it -->
      <i ref="probe" class="ac-probe" aria-hidden="true"></i>
      <!-- Only the wall's colour stands here until the 3D wall is ready. The words in flat blocks are
           for a browser without 3D. -->
      <div
        v-if="flat || ui.noGl"
        class="ac-flat"
        :class="{ fading, drawn: ui.noGl }"
        :data-tone="tone"
        aria-hidden="true"
      >
        <div v-if="ui.noGl && known" class="ac-words">
          <p
            v-for="(row, i) in rows"
            :key="i"
            :data-fill="row.fill"
            :style="{ '--off': startOf(row, true) }"
          >
            <span v-for="(letter, k) in blocks(row.text)" :key="k">{{
              letter
            }}</span>
          </p>
        </div>
      </div>
      <section
        ref="card"
        class="ac-card"
        :aria-label="title"
        @click.capture="remember"
        @submit="press"
      >
        <div ref="inner" class="ac-inner" :class="{ enter }">
          <header class="ac-head">
            <h1>{{ title }}</h1>
            <!-- What went wrong takes the place of the note, so nothing below it moves. -->
            <p v-if="alert" id="ac-alert" class="ac-alert" role="alert">
              <AlertCircle aria-hidden="true" :stroke-width="2.2" />{{ alert }}
            </p>
            <p v-else-if="note">{{ note }}</p>
          </header>
          <slot />
        </div>
      </section>
      <!-- Terms, Privacy and cookie settings. -->
      <div ref="legal" class="ac-legal"><AppFooter :known="links" /></div>
    </div>
  </main>
</template>

<script>
/* Where the last press was, in window pixels. The next page's wave starts there, so it outlives
   the page it happened on. */
let pressed = null;
</script>

<script setup>
import { onBeforeUnmount, onMounted, onServerPrefetch, ref, watch } from "vue";
import { AlertCircle } from "lucide-vue-next";
import { useEventListener, useResizeObserver } from "@vueuse/core";
import AppFooter from "@/components/common/AppFooter.vue";
import { useStage, useStageUi } from "@/composables/useStage";
import { loadConsentConfig } from "@/composables/consent";
import bodyFont from "@/assets/fonts/nunito-sans/nunito-sans-v19-latin-regular.woff2?url";
import linkFont from "@/assets/fonts/nunito-sans/nunito-sans-v19-latin-600.woff2?url";
import { lettersOf, startOf } from "@/lib/stage/wall";

/* An account page: a card that stands in the stage's letter wall (lib/stage/wall.js), on the same
   grid as its blocks. The wall says `rows`; when `say` changes the whole wall turns over, when only
   a word changes just its letters do. */
const props = defineProps({
  title: { type: String, required: true },
  note: { type: String, default: "" },
  alert: { type: String, default: "" },
  /* about how tall the card's content is, until a script has measured it before the first paint */
  tall: { type: Number, default: 440 },
  /* false while the page does not know yet what to say (a refused form, or a fresh one) */
  known: { type: Boolean, default: true },
  /* [{ text, fill }], fill: white, sun, coral, or empty for the wall's own colour */
  rows: { type: Array, required: true },
  tone: { type: String, default: "paper" },
  say: { type: String, required: true },
});

const stage = useStage(),
  ui = useStageUi(),
  router = useRouter(),
  card = ref(null),
  inner = ref(null),
  board = ref(null),
  probe = ref(null),
  legal = ref(null),
  flat = ref(!stage.on),
  /* only a page that is walked to comes in; one that is loaded or refreshed is simply there */
  enter = stage.on,
  fading = ref(false);
let gone = false;

/* The links under the card are in the page from the start. */
const links = useState("account-links", () => null);
onServerPrefetch(async () => {
  const { apiUrl } = useRuntimeConfig().public;
  const [consent, cookies] = await Promise.all([
    Promise.race([
      loadConsentConfig(),
      new Promise((resolve) => setTimeout(resolve, 1500)),
    ]),
    /* without the visitor's own choice, which only the browser may read */
    $fetch(`${apiUrl}/cookie-consents/config`, { timeout: 1500, retry: 0 })
      .then((answer) => answer?.data)
      .catch(() => null),
  ]);
  links.value = {
    terms: consent?.enabled ? consent.terms_url : "",
    privacy: consent?.enabled
      ? consent.privacy_url
      : cookies?.enabled
        ? cookies.privacy_url
        : "",
    cookies: !!cookies?.enabled,
  };
});

/* The height of the card is known before the first paint. */
const FIRST = `document.documentElement.style.setProperty("--ac-tall",document.querySelector(".ac-inner").offsetHeight+5+"px")`;
/* The small print is in the app's own letters. Added by a script and fetched early, they stay when
   the page's styles come in again; letters from a stylesheet are drawn anew at that moment. */
const FONTS = [
  [bodyFont, 400],
  [linkFont, 600],
]
  .map(
    ([file, weight]) =>
      `document.fonts.add(new FontFace('Account Body','url("${file}")',{weight:'${weight}',display:'swap'}));`
  )
  .concat("document.fonts.forEach(function(f){f.load().catch(function(){})});")
  .join("");
if (import.meta.server)
  useHead({
    script: [
      { tagPosition: "head", innerHTML: FONTS },
      { tagPosition: "bodyClose", innerHTML: FIRST },
    ],
    link: [bodyFont, linkFont].map((href) => ({
      rel: "preload",
      as: "font",
      type: "font/woff2",
      crossorigin: "",
      href,
    })),
  });
const blocks = (text) => {
  const word = text.trim().toLocaleUpperCase();
  return lettersOf(word) || [word];
};

/* account.css alone decides where everything stands at every size of window; the 3D wall is told what
   came out of it, so the words and the card cannot disagree. The height of the card's content is
   measured once for a width: a message or a bar more makes the card longer at the bottom, and
   nothing that is being read or typed in moves. */
const TALL = "--ac-tall",
  html = import.meta.client ? document.documentElement.style : null;
let seen = 0;
const fit = () => {
  if (!card.value || gone) return;
  const W = window.innerWidth;
  if (seen !== W) {
    /* the page's own script has measured it already on a load, and that is where the card stands */
    const there = !seen && html.getPropertyValue(TALL);
    seen = W;
    if (!there) html.setProperty(TALL, `${inner.value.offsetHeight + 5}px`);
  }
  if (!stage.on) return;
  const { left, top, width } = probe.value.getBoundingClientRect();
  stage.wall("fit", {
    left,
    top,
    tile: width,
    height: document.documentElement.scrollHeight,
    col: 0,
    row: 0,
    mid: +getComputedStyle(board.value).getPropertyValue("--mid") === 1,
  });
};
const speak = () => {
  if (gone || !stage.on || !props.known) return;
  stage.wall("from", pressed);
  pressed = null;
  stage.wall("say", {
    id: props.say,
    tone: props.tone,
    rows: props.rows.map((row) => ({ ...row })),
  });
};

/* a press with the keyboard has no place of its own: take the middle of what was pressed */
const placeOf = (event) => {
  if (event.clientX || event.clientY) return [event.clientX, event.clientY];
  const box = (event.submitter || event.target).getBoundingClientRect();
  return [box.left + box.width / 2, box.top + box.height / 2];
};
const remember = (event) => {
  pressed = event.target.closest?.("a") ? placeOf(event) : null;
};
const press = (event) => {
  if (stage.on) stage.wall("press", placeOf(event));
};

useEventListener("resize", fit);
useEventListener("scroll", fit, { passive: true });
useResizeObserver(inner, fit);
watch(() => [props.say, props.rows, props.tone, props.known], speak, {
  deep: true,
});

onMounted(() => {
  stage.route = "account";
  fit();
  stage.whenReady(() => {
    if (gone) return;
    fit();
    if (!flat.value) return speak();
    /* Every load begins the same way: blank blocks come up out of the page's colour while a wave
       goes over them and turns them to their words. */
    stage.wall("blank", props.tone);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        fading.value = true;
        speak();
        setTimeout(() => (flat.value = false), 320);
      })
    );
  });
});
/* The page goes in one frame; its card goes up with the wall. What does so is a still copy. */
const ACCOUNT = /^\/(account\/|recovery|verification)/;
const seeOff = () => {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const copy = document.createElement("div");
  copy.className = "ac ac-copy";
  copy.inert = true;
  copy.setAttribute("aria-hidden", "true");
  [card.value, legal.value].forEach((el) => {
    const box = el?.getBoundingClientRect();
    if (!box?.width) return;
    const twin = el.cloneNode(true),
      typed = el.querySelectorAll("input");
    twin.querySelectorAll("input").forEach((input, i) => {
      input.value = typed[i].value;
      input.checked = typed[i].checked;
      input.removeAttribute("name");
    });
    twin.querySelectorAll("[id]").forEach((x) => x.removeAttribute("id"));
    twin.style.cssText = `position:fixed;margin:0;left:${box.left}px;top:${box.top}px;width:${box.width}px;height:${box.height}px;min-height:0`;
    copy.append(twin);
  });
  document.body.append(copy);
  copy
    .animate(
      [
        { opacity: 1, transform: "none" },
        { opacity: 0, transform: "translateY(-56px)" },
      ],
      { duration: 340, easing: "cubic-bezier(0.5, 0, 0.8, 0.6)", fill: "both" }
    )
    .finished.finally(() => copy.remove());
};

onBeforeUnmount(() => {
  gone = true;
  html.removeProperty(TALL);
  /* The next page's words wait until the camera has left the wall, so they never lie on it. */
  const next = router.currentRoute.value;
  if (!stage.on || next.meta.layout !== "stage") return;
  if (!ACCOUNT.test(next.path)) seeOff();
  const top = document.documentElement.classList;
  top.add("off-wall");
  setTimeout(() => top.remove("off-wall"), 1500);
});
</script>

<style>
@import "@/assets/css/account.css";
</style>
