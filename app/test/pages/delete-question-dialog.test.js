import { useRuntimeConfig } from "#imports";
import { mockNuxtImport, registerEndpoint } from "@nuxt/test-utils/runtime";
import { flushPromises, mount } from "@vue/test-utils";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { defineComponent, h, Suspense } from "vue";
import QuizPage from "~/pages/admin/quiz/list-quiz/[quiz_id]/index.vue";

const vue = await vi.hoisted(() => import("vue"));
const question = (id, text) => ({
  question_id: id,
  question: text,
  type: 1,
  options: { 1: "Yes", 2: "No" },
  correct_answer: [1],
  question_media: "text",
  options_media: "text",
  points: 1,
  duration_in_seconds: 30,
});
mockNuxtImport("useRoute", () => () => ({
  params: { quiz_id: "quiz1" },
  query: {},
  path: "/admin/quiz/list-quiz/quiz1",
}));
mockNuxtImport("useFetch", () => (url) => ({
  data: vue.ref({
    data: String(url).endsWith("/questions")
      ? {
          quiz_title: "Trivia",
          quiz_played_count: 0,
          is_quiz_editable: true,
          permission: "write",
          data: [question("q1", "First?"), question("q2", "Second?")],
        }
      : [],
  }),
  error: vue.ref(null),
  pending: vue.ref(false),
  status: vue.ref("success"),
  refresh: vi.fn(),
}));
vi.mock("notivue", () => ({
  usePush: () => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn() }),
}));

const TITLE = "Delete question";
const dialog = () =>
  [...document.querySelectorAll('[role="dialog"]')].find(
    (el) => el.querySelector("h2")?.textContent.trim() === TITLE
  );
const dialogButton = (label) =>
  [...dialog().querySelectorAll("button")].find(
    (el) => el.textContent.trim() === label
  );

describe("deleting a question", () => {
  const deleted = [];
  const nativeConfirm = vi.fn(() => false);
  let wrapper;

  beforeAll(() => {
    const { apiUrl } = useRuntimeConfig().public;
    for (const id of ["q1", "q2"]) {
      registerEndpoint(`${apiUrl}/quizzes/quiz1/questions/${id}`, {
        method: "DELETE",
        handler: () => {
          deleted.push(id);
          return { data: "success" };
        },
      });
    }
  });

  beforeEach(async () => {
    deleted.length = 0;
    vi.stubGlobal("confirm", nativeConfirm);
    nativeConfirm.mockClear();
    const Parent = defineComponent({
      render: () => h(Suspense, null, { default: () => h(QuizPage) }),
    });
    wrapper = mount(Parent, {
      attachTo: document.body,
      global: {
        stubs: {
          NuxtLink: true,
          NuxtImg: true,
          GenerateWithAiModal: true,
          ShareQuizModal: true,
          ClientOnly: { template: "<div><slot /></div>" },
        },
      },
    });
    await flushPromises();
    await wrapper.findAll('[aria-label="Delete question"]')[1].trigger("click");
    await flushPromises();
  });
  afterEach(() => {
    wrapper.unmount();
    vi.unstubAllGlobals();
  });

  it("asks in the app's dialog, and Cancel deletes nothing", async () => {
    expect(dialog()).toBeTruthy();
    expect(nativeConfirm).not.toHaveBeenCalled();
    dialogButton("Cancel").click();
    await flushPromises();
    expect(deleted).toEqual([]);
  });

  it("deletes the chosen question once, even on a double click", async () => {
    // The dialog fades out, so its button can still take a second click.
    const confirm = dialogButton(TITLE);
    confirm.click();
    confirm.click();
    await vi.waitFor(() => expect(deleted).not.toEqual([]));
    await flushPromises();
    expect(deleted).toEqual(["q2"]);
  });
});
