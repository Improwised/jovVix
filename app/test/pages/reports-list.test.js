import { mockNuxtImport } from "@nuxt/test-utils/runtime";
import { flushPromises, mount } from "@vue/test-utils";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { ref } from "vue";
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
});

let quizData;
let quizPending;
let roomData;
let roomStatus;
const fetchReports = vi.hoisted(() => vi.fn());
const loadReports = vi.hoisted(() => vi.fn());
mockNuxtImport("useFetch", () => (url, options) => {
  if (String(url).endsWith("/room-reports")) {
    return { data: roomData, error: ref(null), status: roomStatus };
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
  wrapper = mount(Reports, {
    global: { stubs: { Pagination: true } },
  });
  await flushPromises();
});

describe("Reports list states", () => {
  it("shows placeholders during loading, then explains an empty quiz list", async () => {
    quizPending.value = true;
    quizData.value = null;
    await flushPromises();
    expect(wrapper.get('[role="status"]').text()).toBe("Loading quiz reports…");
    expect(wrapper.find('[data-slot="skeleton"]').exists()).toBe(true);
    expect(wrapper.find("pagination-stub").exists()).toBe(false);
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

  it("keeps pagination available when other pages still have reports", async () => {
    quizData.value = { data: { count: 12, data: [] } };
    await flushPromises();

    expect(wrapper.get('[role="status"]').text()).toContain(
      "No quiz reports on this page"
    );
    expect(wrapper.find("pagination-stub").exists()).toBe(true);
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
    expect(tip.classes()).toEqual(
      expect.arrayContaining([
        "invisible",
        "group-hover:visible",
        "group-focus-within:visible",
      ])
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
    global: { stubs: { RoomReportList: true, Pagination: true } },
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
