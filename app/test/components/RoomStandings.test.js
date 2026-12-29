import { mockNuxtImport } from "@nuxt/test-utils/runtime";
import { flushPromises, mount } from "@vue/test-utils";
import { describe, it, expect, vi } from "vitest";
import { defineComponent, h, Suspense } from "vue";
import RoomStandings from "~/components/RoomStandings.vue";

const ROOM = "11111111-0000-4000-8000-000000000001";
const SESSION = "6f1c2a3e-0000-4000-8000-000000000001";

const vue = await vi.hoisted(() => import("vue"));
const loaded = {
  data: {
    is_host: true,
    ended: true,
    standings: [],
    quizzes: [
      {
        id: SESSION,
        title: "Maps & Rivers",
        started: "2026-12-01T10:00:00Z",
        players: 1,
        questions: 10,
        correct_answers: 7,
        accuracy: 70,
      },
    ],
  },
};
let reply = { data: loaded, error: null, status: "success" };
mockNuxtImport("useFetch", () => () => ({
  data: vue.ref(reply.data),
  error: vue.ref(reply.error),
  status: vue.ref(reply.status),
  refresh: () => {},
}));
mockNuxtImport("useRoute", () => () => ({
  path: `/room/report/${ROOM}`,
  fullPath: `/room/report/${ROOM}?tab=quizzes`,
  query: { tab: "quizzes" },
}));

const show = async () => {
  const Parent = defineComponent({
    render: () =>
      h(Suspense, null, {
        default: () => h(RoomStandings, { roomId: ROOM }),
      }),
  });
  const wrapper = mount(Parent, {
    global: {
      stubs: {
        NuxtLink: {
          props: ["to"],
          template:
            '<a :href="to.query ? `${to.path}?${JSON.stringify(to.query)}` : to"><slot /></a>',
        },
      },
    },
  });
  await flushPromises();
  return wrapper;
};

describe("RoomStandings", () => {
  // GitHub #38: the host's report link carries the quiz title, which names the PDF.
  it("links the host to each quiz report with its title", async () => {
    reply = { data: loaded, error: null, status: "success" };
    const link = (await show())
      .findAll("a")
      .find((a) => a.text().includes("View analysis"));
    expect(link.attributes("href")).toBe(
      `/admin/reports/${SESSION}?room=${ROOM}&title=Maps%20%26%20Rivers`
    );
  });

  it("tells how big each quiz was and how well it went", async () => {
    reply = { data: loaded, error: null, status: "success" };
    const row = (await show()).get(".rr-quiz").text();
    expect(row).toMatch(/1 player · 10 questions · started \d\d:\d\d/);
    expect(row).toContain("70%");
  });

  it("says it is loading until the report arrives", async () => {
    reply = { data: null, error: null, status: "pending" };
    expect((await show()).get('[role="status"]').text()).toBe(
      "Loading room results…"
    );
  });

  it("offers a signed-out reader the way in, and back to this report", async () => {
    reply = { data: null, error: { statusCode: 401 }, status: "error" };
    const alert = (await show()).get('[role="alert"]');
    expect(alert.text()).toContain("to see this room's results.");
    expect(alert.get("a").attributes("href")).toContain(
      `/room/report/${ROOM}?tab=quizzes`
    );
    expect(alert.find("button").exists()).toBe(false);
  });

  it("offers another try after any other failure", async () => {
    reply = { data: null, error: { statusCode: 500 }, status: "error" };
    expect((await show()).get('[role="alert"] button').text()).toBe(
      "Try again"
    );
  });
});
