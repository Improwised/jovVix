import { mockNuxtImport } from "@nuxt/test-utils/runtime";
import { flushPromises, mount } from "@vue/test-utils";
import { describe, it, expect, beforeAll, vi } from "vitest";
import { defineComponent, h, Suspense } from "vue";
import Report from "~/pages/admin/reports/[id]/index.vue";

const { ref } = await vi.hoisted(() => import("vue"));

mockNuxtImport("useRoute", () => () => ({
  path: "/admin/reports/s1",
  params: { id: "s1" },
  query: {},
}));

// The analysis API's rows: each player's picks, before the page groups them.
const question = (n, text, type, correct, picks) => ({
  question_id: `q${n}`,
  question: text,
  type,
  options: { 1: "Go", 2: "HTML", 3: "Rust", 4: "CSS" },
  question_media: "text",
  options_media: "text",
  resource: "",
  correct_answer: correct,
  selected_answers: picks,
  duration: 30,
  avg_response_time: 1000,
});
const analysis = {
  data: [
    question(1, "Pick the languages", 3, [1, 3], {
      ann: [1, 3],
      bob: [1],
      cy: [2],
    }),
    question(2, "Pick one language", 1, [1], { ann: [1], bob: [2] }),
    question(3, "Favourite language", 2, [1, 2, 3, 4], { ann: [4] }),
  ],
};
// The page reads the analysis through useFetch and its transform.
mockNuxtImport("useFetch", () => (url, opts) => ({
  data: ref(opts.transform(structuredClone(analysis))),
  error: ref(null),
  pending: ref(false),
}));

let wrapper;
beforeAll(async () => {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
    }
  );
  const Parent = defineComponent({
    render: () => h(Suspense, null, { default: () => h(Report) }),
  });
  wrapper = mount(Parent, {
    global: {
      stubs: { NuxtLink: true, NuxtImg: true },
      mocks: { $route: { query: {} } },
    },
  });
  await flushPromises();
});

const card = (n) =>
  wrapper.find(`#question-${n}`).text().replace(/\s+/g, " ").trim();

describe("report page question cards", () => {
  it("names each question's type", () => {
    expect(card(1)).toContain("Question 1 · Multiple answer");
    expect(card(2)).toContain("Question 2 · Multiple Choice");
    expect(card(3)).toContain("Question 3 · Survey");
  });

  it("counts a multiple answer question by exact match and every pick", () => {
    expect(card(1)).toMatch(/Correct 1 Incorrect 2/);
    expect(card(1)).toMatch(/A\. Go 2\s*B\. HTML 1\s*C\. Rust 1\s*D\. CSS 0/);
  });
});
