import { useRuntimeConfig } from "#imports";
import { mockNuxtImport, registerEndpoint } from "@nuxt/test-utils/runtime";
import { flushPromises, mount } from "@vue/test-utils";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { defineComponent, h, Suspense } from "vue";
import PublicQuizSection from "~/components/landing/PublicQuizSection.vue";

const vue = await vi.hoisted(() => import("vue"));

// Record where the section tries to go instead of really navigating.
const { navigateToMock } = vi.hoisted(() => ({ navigateToMock: vi.fn() }));
mockNuxtImport("navigateTo", () => navigateToMock);

const quizzes = [
  {
    id: "1",
    title: "Solar System",
    category_name: { String: "Science", Valid: true },
  },
  {
    id: "2",
    title: "Capital Cities",
    category_name: { String: "Geography", Valid: true },
  },
  { id: "3", title: "World Flags", category_name: null },
];

const trending = [
  ...quizzes,
  { id: "4", title: "Music Theory", category_name: null },
  { id: "5", title: "Ancient Rome", category_name: null },
  { id: "6", title: "Ocean Life", category_name: null },
];

const calls = [];

mockNuxtImport("useFetch", () => (url, options) => {
  const href = String(url);
  calls.push({ href, query: options?.query });
  const isCategories = href.endsWith("/categories");
  const isTrending = options?.query?.sort === "trending";
  return {
    data: vue.ref(
      isCategories
        ? { data: [{ name: "Science" }] }
        : { data: isTrending ? trending : quizzes }
    ),
    error: vue.ref(null),
  };
});

const mountSection = async (props = {}) => {
  const Parent = defineComponent({
    render: () =>
      h(Suspense, null, { default: () => h(PublicQuizSection, props) }),
  });
  const wrapper = mount(Parent, {
    global: {
      stubs: { NuxtImg: true },
    },
  });
  await flushPromises();
  return wrapper;
};

const cardText = (wrapper) => wrapper.text();
const chip = (wrapper, label) =>
  wrapper.findAll("button").find((button) => button.text() === label);

describe("PublicQuizSection catalogue", () => {
  it("defaults to All and shows every quiz", async () => {
    const wrapper = await mountSection();
    expect(chip(wrapper, "All").attributes("aria-pressed")).toBe("true");
    expect(cardText(wrapper)).toContain("Solar System");
    expect(cardText(wrapper)).toContain("Capital Cities");
    expect(cardText(wrapper)).toContain("World Flags");
  });

  it("filters by the selected category", async () => {
    const wrapper = await mountSection();
    await chip(wrapper, "Science").trigger("click");
    expect(chip(wrapper, "Science").attributes("aria-pressed")).toBe("true");
    expect(cardText(wrapper)).toContain("Solar System");
    expect(cardText(wrapper)).not.toContain("Capital Cities");
  });

  it("searches the whole catalogue and switches back to All", async () => {
    const wrapper = await mountSection();
    await chip(wrapper, "Science").trigger("click");
    await wrapper.find('input[type="search"]').setValue("flags");
    expect(chip(wrapper, "All").attributes("aria-pressed")).toBe("true");
    expect(cardText(wrapper)).toContain("World Flags");
    expect(cardText(wrapper)).not.toContain("Solar System");
  });
});

describe("PublicQuizSection trending", () => {
  it("asks for the trending sort and renders the trending row", async () => {
    const wrapper = await mountSection({ trending: true });
    expect(calls.some(({ query }) => query?.sort === "trending")).toBe(true);
    expect(wrapper.text()).toContain("Trending quizzes");
    expect(wrapper.find('input[type="search"]').exists()).toBe(false);
    expect(wrapper.findAll("article")).toHaveLength(6);
  });
});

describe("PublicQuizSection launch actions", () => {
  let launchResponse;
  const startFirstQuiz = vi.fn(() => launchResponse);
  const startSecondQuiz = vi.fn(() => ({}));

  beforeAll(() => {
    const { apiUrl } = useRuntimeConfig().public;
    registerEndpoint(`${apiUrl}/user/who`, () => ({ data: { role: "user" } }));
    registerEndpoint(`${apiUrl}/quizzes/1/public_session`, {
      method: "POST",
      handler: startFirstQuiz,
    });
    registerEndpoint(`${apiUrl}/quizzes/2/public_session`, {
      method: "POST",
      handler: startSecondQuiz,
    });
    // The API refuses a signed-in user who has not agreed to the current
    // policy version (consent flow on).
    registerEndpoint(`${apiUrl}/quizzes/3/public_session`, {
      method: "POST",
      handler: () =>
        new Response(
          JSON.stringify({ status: "error", message: "consent_required" }),
          { status: 403, headers: { "Content-Type": "application/json" } }
        ),
    });
  });

  it("sends a signed-in user to the consent page when the API asks for consent", async () => {
    navigateToMock.mockClear();
    const wrapper = await mountSection();
    const card = wrapper.findAll("article")[2];
    await chip(card, "Play solo").trigger("click");

    await vi.waitFor(() =>
      expect(navigateToMock).toHaveBeenCalledWith({
        path: "/consent",
        query: { next: expect.any(String) },
      })
    );
    await vi.waitFor(() => expect(wrapper.text()).not.toContain("Starting..."));
    wrapper.unmount();
  });

  it.each([false, true])(
    "disables all launch buttons until a failed launch settles (trending: %s)",
    async (trending) => {
      const launch = Promise.withResolvers();
      launchResponse = launch.promise;
      startFirstQuiz.mockClear();
      startSecondQuiz.mockClear();
      navigateToMock.mockClear();
      const wrapper = await mountSection({ trending });

      const cards = wrapper.findAll("article");
      const buttons = cards.flatMap((card) => card.findAll("button"));
      await chip(cards[0], "Play solo").trigger("click");
      await vi.waitFor(() => expect(startFirstQuiz).toHaveBeenCalledOnce());

      try {
        expect(cards[0].text()).toContain("Starting...");
        for (const card of cards.slice(1)) {
          expect(card.text()).not.toContain("Starting...");
        }
        for (const button of buttons) {
          expect(button.element.disabled).toBe(true);
        }
      } finally {
        launch.resolve(new Response(null, { status: 503 }));
      }

      await vi.waitFor(() =>
        expect(wrapper.text()).not.toContain("Starting...")
      );
      for (const button of buttons) {
        expect(button.element.disabled).toBe(false);
      }
      // An ordinary failure only shows a toast; it does not leave the page.
      expect(navigateToMock).not.toHaveBeenCalled();
      await chip(cards[1], "Host Live").trigger("click");
      await vi.waitFor(() => expect(startSecondQuiz).toHaveBeenCalledOnce());
      await vi.waitFor(() =>
        expect(wrapper.text()).not.toContain("Starting...")
      );
      wrapper.unmount();
    }
  );
});
