import { useRuntimeConfig } from "#imports";
import { mockNuxtImport, registerEndpoint } from "@nuxt/test-utils/runtime";
import { flushPromises, mount } from "@vue/test-utils";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, Suspense } from "vue";
import PublicQuizSection from "~/components/landing/PublicQuizSection.vue";
import StartQuiz from "~/components/utils/StartQuiz.vue";
import QuizList from "~/pages/admin/quiz/list-quiz/index.vue";

const vue = await vi.hoisted(() => import("vue"));
const { toastError } = vi.hoisted(() => ({ toastError: vi.fn() }));
vi.mock("notivue", () => ({
  usePush: () => ({ success: vi.fn(), error: toastError, warning: vi.fn() }),
}));
mockNuxtImport("useFetch", () => (url) => ({
  data: vue.ref({
    data: /\/(quizzes|public)(\?|$)/.test(String(url))
      ? [{ id: "empty", title: "Trivia", created_at: "2026-12-01T10:00:00Z" }]
      : [],
  }),
  error: vue.ref(null),
  pending: vue.ref(false),
  status: vue.ref("success"),
  refresh: () => {},
}));

const message = "This quiz has no questions yet, so it can't be started.";

const mountAsync = async (component, props = {}) => {
  const Parent = defineComponent({
    render: () => h(Suspense, null, { default: () => h(component, props) }),
  });
  const wrapper = mount(Parent, {
    global: {
      stubs: {
        NuxtLink: true,
        NuxtImg: true,
        AdminQuizListCard: {
          emits: ["start-quiz"],
          template: `<button @click="$emit('start-quiz')">Host Live</button>`,
        },
        GenerateWithAiModal: true,
        ShareQuizModal: true,
        ClientOnly: { template: "<div><slot /></div>" },
      },
    },
  });
  await flushPromises();
  return wrapper;
};

describe("Host Live on a quiz with no questions shows the API's reason once", () => {
  beforeAll(() => {
    const { apiUrl } = useRuntimeConfig().public;
    const refuse = {
      method: "POST",
      handler: () =>
        new Response(JSON.stringify({ status: "fail", data: message }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        }),
    };
    registerEndpoint(`${apiUrl}/user/who`, () => ({ data: { role: "user" } }));
    registerEndpoint(`${apiUrl}/quizzes/empty/demo_session`, refuse);
    registerEndpoint(`${apiUrl}/quizzes/empty/public_session`, refuse);
  });
  beforeEach(() => toastError.mockClear());

  it.each([
    ["quiz list", QuizList, {}],
    ["shared quiz card", StartQuiz, { quizId: "empty" }],
    ["public quizzes", PublicQuizSection, {}],
  ])("%s", async (_, component, props) => {
    const wrapper = await mountAsync(component, props);
    await wrapper
      .findAll("button")
      .find((button) => button.text() === "Host Live")
      .trigger("click");

    await vi.waitFor(() => expect(toastError).toHaveBeenCalled());
    await flushPromises();
    expect(toastError.mock.calls).toEqual([[message]]);
    wrapper.unmount();
  });
});
