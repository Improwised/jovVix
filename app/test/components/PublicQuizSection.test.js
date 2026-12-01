import { mockNuxtImport } from "@nuxt/test-utils/runtime";
import { flushPromises, mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import { defineComponent, h, Suspense } from "vue";
import PublicQuizSection from "~/components/landing/PublicQuizSection.vue";

const vue = await vi.hoisted(() => import("vue"));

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
