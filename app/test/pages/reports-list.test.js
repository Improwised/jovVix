import { readFileSync } from "node:fs";
import { mockNuxtImport } from "@nuxt/test-utils/runtime";
import { flushPromises, mount } from "@vue/test-utils";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { computed, ref } from "vue";
import Reports from "~/pages/admin/reports/index.vue";

const route = vi.hoisted(() => ({ path: "/admin/reports", query: {} }));
mockNuxtImport("useRoute", () => () => route);

const navigate = vi.hoisted(() => vi.fn());
mockNuxtImport("navigateTo", () => navigate);

const session = (id, quizId, sessions) => ({
  id,
  quiz_id: quizId,
  sessions,
  title: "Space%20Quiz",
  description: { String: "" },
  activated_from: { Time: "01-Nov-2026 10:00:00" },
  activated_to: { Time: "01-Nov-2026 10:10:00" },
  participants: 2,
  questions: 2,
  correct_answers: 2,
  winner: "Priya",
  accuracy: 50,
});
const bar = ({ id, title }) => ({
  id,
  title,
  started: "2026-11-01T10:00:00Z",
  participants: 2,
  accuracy: 50,
});

let quizData;
let quizPending;
let roomData;
let roomStatus;
const fetchReports = vi.hoisted(() => vi.fn());
const loadReports = vi.hoisted(() => vi.fn());
mockNuxtImport("useFetch", () => (url, options) => {
  if (String(url).endsWith("/room-reports")) {
    return {
      data: roomData,
      error: ref(null),
      status: roomStatus,
      execute: vi.fn(),
    };
  }
  if (String(url).endsWith("/reports/chart")) {
    return {
      data: computed(() => ({
        data: (quizData.value?.data.data || []).map(bar),
      })),
      error: ref(null),
      pending: ref(false),
      execute: vi.fn(),
    };
  }
  fetchReports(options);
  return {
    data: quizData,
    error: ref(null),
    pending: quizPending,
    execute: loadReports,
  };
});

let wrapper;
beforeEach(async () => {
  navigate.mockClear();
  loadReports.mockClear();
  fetchReports.mockClear();
  quizData = ref({
    data: {
      count: 2,
      data: [session("s1", "quiz-a", 2), session("s9", "quiz-b", 1)],
    },
  });
  quizPending = ref(false);
  roomData = ref(null);
  roomStatus = ref("idle");
  wrapper = mount(Reports);
  await flushPromises();
});

describe("Reports list states", () => {
  it("shows placeholders during loading, then explains an empty quiz list", async () => {
    quizPending.value = true;
    quizData.value = null;
    wrapper = mount(Reports);
    await flushPromises();
    expect(wrapper.get('[role="status"]').text()).toBe("Loading quiz reports…");
    expect(wrapper.find('[data-slot="skeleton"]').exists()).toBe(true);
    expect(wrapper.text()).not.toContain("No quiz reports yet");

    quizPending.value = false;
    quizData.value = { data: { count: 0, data: [] } };
    await flushPromises();
    expect(wrapper.get('[role="status"]').text()).toContain(
      "No quiz reports yet"
    );

    await wrapper
      .get('input[type="datetime-local"]')
      .setValue("2026-12-01T12:00");
    expect(wrapper.get('[role="status"]').text()).toContain(
      "No matching quiz reports"
    );
  });

  it("keeps the list on the page while the next one loads", async () => {
    quizPending.value = true;
    await flushPromises();
    expect(wrapper.findAll(".rl-r")).toHaveLength(2);
    expect(wrapper.find('[data-slot="skeleton"]').exists()).toBe(false);
    expect(wrapper.find('[aria-busy="true"]').exists()).toBe(true);
  });

  it("sorts names from A, everything else from the most, and turns the list round", async () => {
    const press = (name) =>
      wrapper.get(`button[aria-label="Sort by ${name}"]`).trigger("click");
    const sorted = () => navigate.mock.lastCall[0].query;
    await press("Quiz");
    expect(sorted()).toMatchObject({ orderBy: "title", order: "asc" });
    await press("Participants");
    expect(sorted()).toMatchObject({ orderBy: "participants", order: "desc" });
    await press("Ended at");
    expect(sorted()).toMatchObject({ orderBy: "activated_to", order: "desc" });
  });

  it("shows which part of a long list is on the page, with links to the others", async () => {
    quizData.value = {
      data: { count: 12, data: [session("s1", "quiz-a", 1)] },
    };
    await flushPromises();
    expect(wrapper.get(".rpt-foot").text()).toMatch(/Showing 1 to 1 of\s+12/);
    const pager = wrapper.get('nav[aria-label="Pagination"]');
    expect(pager.get('[aria-current="page"]').text()).toBe("1");
    expect(pager.find('[aria-label="Page 2"]').exists()).toBe(true);

    /* a page that is no longer there still leads back */
    quizData.value = { data: { count: 12, data: [] } };
    await flushPromises();
    expect(wrapper.text()).toContain("No quiz reports on this page");
    expect(wrapper.find('nav[aria-label="Pagination"]').exists()).toBe(true);
  });

  it("shows room placeholders before and during the fetch and a date-specific empty state afterward", async () => {
    const roomTab = wrapper
      .findAll("button")
      .find((button) => button.text() === "Room reports");
    await roomTab.trigger("click");
    expect(wrapper.get('[role="status"]').text()).toBe("Loading room reports…");
    roomStatus.value = "pending";
    await flushPromises();
    expect(wrapper.find('[data-slot="skeleton"]').exists()).toBe(true);

    roomData.value = { data: [] };
    roomStatus.value = "success";
    await flushPromises();
    expect(wrapper.get('[role="status"]').text()).toContain(
      "No room reports yet"
    );

    await wrapper
      .get('input[type="datetime-local"]')
      .setValue("2026-12-01T12:00");
    expect(wrapper.get('[role="status"]').text()).toContain(
      "No rooms match the selected date"
    );
  });
});

describe("Reports list combined report button", () => {
  it("shows only on quizzes with more than one ended session", () => {
    const buttons = wrapper
      .findAll("button")
      .filter((b) => b.text().includes("Combine"));
    expect(buttons.map((b) => b.text())).toEqual(["Combine 2 sessions"]);
  });

  it("explains the combine button in a tooltip on hover and focus", () => {
    const button = wrapper
      .findAll("button")
      .find((b) => b.text().includes("Combine"));
    const tip = wrapper.find(`#${button.attributes("aria-describedby")}`);
    expect(tip.attributes("role")).toBe("tooltip");
    expect(tip.text()).toBe(
      "Combine results from multiple sessions of this quiz into one leaderboard."
    );
    // Hidden until the button's wrapper is hovered or holds keyboard focus.
    expect(tip.element.parentElement).toBe(button.element.parentElement);
    const css = readFileSync("assets/css/reports.css", "utf8");
    expect(css.match(/^\.rpt-tip \{[^}]*\}/m)[0]).toMatch(/opacity: 0;/);
    expect(css).toMatch(
      /\.rpt-combs:hover \.rpt-tip,\s*\.rpt-combs:focus-within \.rpt-tip \{\s*opacity: 1;/
    );
  });

  it("opens the combined report, not the session report", async () => {
    const button = wrapper
      .findAll("button")
      .find((b) => b.text().includes("Combine"));
    await button.trigger("click");
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith("/admin/reports/combined/quiz-a");
  });
});

it("waits until the quiz tab is selected when opening room reports", async () => {
  route.query.type = "rooms";
  loadReports.mockClear();
  const rooms = mount(Reports, {
    global: { stubs: {} },
  });
  try {
    expect(fetchReports.mock.lastCall[0].immediate).toBe(false);
    expect(loadReports).not.toHaveBeenCalled();
    await rooms.get('button[aria-pressed="false"]').trigger("click");
    expect(loadReports).toHaveBeenCalledTimes(1);
  } finally {
    rooms.unmount();
    delete route.query.type;
  }
});
