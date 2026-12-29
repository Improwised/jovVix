import { onBeforeUnmount, onMounted, ref, watch } from "vue";

/* The bridge between the page and the 3D stage.
   It is a plain object on purpose: the render loop reads it every frame, so it must not be
   reactive. Sections write scroll progress into it; the scene installs its hooks on it. */
const HOOKS = [
  "pulse",
  "reveal",
  "timer",
  "options",
  "code",
  "orb",
  "bars",
  "barHi",
  "burst",
  "me",
  "joinGo",
  "joinReset",
  "board",
  "go",
  "play",
  "cc",
  "room",
  "screen",
  "screenShow",
  "screenLift",
  "house",
  "spot",
  "hop",
  "chart",
  "wall",
];

const createBridge = () => {
  const stage = {
    route: "home",
    homeF: 0,
    scroll: 0,
    players: 0,
    on: false,
    paused: false,
  };
  HOOKS.forEach((name) => {
    stage[name] = () => {};
  });
  // Which answer block is under a point of the window: none until the scene says so.
  stage.playHit = () => -1;
  // How far the winners' ceremony has got: nothing to report until the scene runs it.
  stage.ccInfo = () => ({ phase: "" });
  // The scene builds a moment after the page: run `fn` once its hooks are live.
  const waiting = [];
  stage.whenReady = (fn) => {
    if (stage.on) fn();
    else waiting.push(fn);
  };
  stage.flushReady = () => {
    waiting.splice(0).forEach((fn) => fn());
  };
  return stage;
};

let bridge = null;

export const useStage = () => {
  // On the server every request gets a throwaway object, so nothing is shared.
  if (import.meta.server) return createBridge();
  if (!bridge) bridge = createBridge();
  return bridge;
};

/* Shared by the stage layout and its pages. `plain` puts the whole stage away, so a screen
   that has not moved onto it yet looks exactly as it did before. (Hiding the top nav is
   static instead: a page asks for it with `definePageMeta({ stageImmersive: true })`.)
   `noGl` is set by the layout when the browser cannot draw the stage at all, so a page can
   show in 2D what the stage would have shown. */
/* When the quiz ended, on this device's clock. The host's and the players' pages note it the
   moment the server says the quiz is over, and the winners' ceremony starts counting from it, so
   every screen in the room is at the same point of the ceremony however long its page took to
   open. Read once: a replay or a later visit starts from the top. */
export const useQuizEndedAt = () => useState("jv-quiz-ended-at", () => 0);

export const useStageUi = () =>
  useState("stage-ui", () => ({ plain: false, noGl: false }));

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

/* Tells the stage which page it is behind (`route` picks the camera) and feeds it the
   scroll position: `stage.scroll` is the whole page from 0 to 1, and on the home page
   `stage.homeF` is the index of the section at the top of the view plus how far through it
   we are. Works whether the window or a #main-content container does the scrolling. */
export const useStageScroll = (rootRef, onProgress, route = "home") => {
  const stage = useStage();
  let sections = [];
  let scroller = null;
  let inner = false;
  let content = null;
  let ticking = false;

  // Only the desktop layout makes #main-content the scroll container.
  const detect = () => {
    const el = document.getElementById("main-content");
    scroller =
      el && /auto|scroll/.test(getComputedStyle(el).overflowY) ? el : null;
    inner = !!scroller;
  };

  const measure = () => {
    ticking = false;
    const top = inner ? scroller.getBoundingClientRect().top : 0;
    let f = 0;
    for (let i = 0; i < sections.length; i++) {
      const r = sections[i].getBoundingClientRect();
      if (r.top - top > 0) continue;
      // A section can hold the stage still for whatever follows it before the next counted
      // section: `data-stage-cap="0.2"` stops its share of the index there.
      const cap = Number(sections[i].dataset.stageCap) || 1;
      f = i + clamp((top - r.top) / r.height, 0, cap);
    }
    stage.homeF = f;
    const el = inner ? scroller : document.documentElement;
    const y = inner ? scroller.scrollTop : window.scrollY;
    const span = Math.max(
      1,
      el.scrollHeight - (inner ? el.clientHeight : window.innerHeight)
    );
    stage.scroll = clamp(y / span, 0, 1);
    if (onProgress) onProgress(f);
  };

  const onScroll = () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(measure);
  };
  const onResize = () => {
    detect();
    onScroll();
  };

  onMounted(() => {
    stage.route = route;
    sections = rootRef?.value
      ? [...rootRef.value.querySelectorAll("[data-stage-section]")]
      : [];
    content = document.getElementById("main-content");
    detect();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize, { passive: true });
    if (content) {
      content.addEventListener("scroll", onScroll, { passive: true });
    }
    measure();
  });

  onBeforeUnmount(() => {
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("resize", onResize);
    if (content) content.removeEventListener("scroll", onScroll);
    sections = [];
    stage.homeF = 0;
    stage.scroll = 0;
  });
};

/* Cards are dealt and pillars rise when their section arrives. Returns the classes'
   state: `anim` (the entrance is in play at all) and `shown` (the section is in view).
   Without IntersectionObserver, or with reduced motion, things are simply there. */
export const useStageReveal = (elRef) => {
  const anim = ref(false);
  const shown = ref(false);
  let observer = null;
  let stopWatching = null;

  onMounted(() => {
    if (
      !("IntersectionObserver" in window) ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    observer = new IntersectionObserver(
      (entries) =>
        entries.forEach((entry) => {
          if (entry.isIntersecting) shown.value = true;
          else if (entry.boundingClientRect.top > 0) shown.value = false;
        }),
      { threshold: 0.3 }
    );
    // The element may not be on the page (an empty or failed list shows a note instead),
    // and may arrive or leave later: follow it.
    stopWatching = watch(
      () => elRef.value?.$el || elRef.value,
      (el) => {
        observer.disconnect();
        const there = el instanceof Element;
        anim.value = there;
        if (there) observer.observe(el);
        else shown.value = false;
      },
      { immediate: true, flush: "post" }
    );
  });

  onBeforeUnmount(() => {
    if (stopWatching) stopWatching();
    if (observer) observer.disconnect();
  });

  return { anim, shown };
};

/* Tells the stage which parts of the screen the page's cards cover, so no 3D player is left
   half hidden behind one. Mark each card with `data-stage-cover`; the list follows scrolling,
   resizing and the cards' own size. */
export const useStageCover = (rootRef) => {
  const stage = useStage();
  let observer = null;
  let ticking = false;

  const measure = () => {
    ticking = false;
    const root = rootRef.value?.$el || rootRef.value;
    if (!root) return;
    stage.cover = [...root.querySelectorAll("[data-stage-cover]")]
      .map((el) => el.getBoundingClientRect())
      // A hidden card covers nothing.
      .filter((box) => box.width > 0 && box.height > 0)
      .map((box) => [box.left, box.top, box.right, box.bottom]);
  };
  const queue = () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(measure);
  };

  onMounted(() => {
    measure();
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue, { passive: true });
    const root = rootRef.value?.$el || rootRef.value;
    if (root && "ResizeObserver" in window) {
      observer = new ResizeObserver(queue);
      observer.observe(root);
      root
        .querySelectorAll("[data-stage-cover]")
        .forEach((el) => observer.observe(el));
    }
  });

  onBeforeUnmount(() => {
    window.removeEventListener("scroll", queue);
    window.removeEventListener("resize", queue);
    if (observer) observer.disconnect();
    stage.cover = null;
  });

  return { refresh: queue };
};
