import { mockNuxtImport } from "@nuxt/test-utils/runtime";
import { mount } from "@vue/test-utils";
import { describe, it, expect, beforeAll, vi } from "vitest";
import FinalScoreBoard from "~/components/FinalScoreBoard.vue";
import QuizResultsSheet from "~/components/Quiz/ResultsSheet.vue";

const route = vi.hoisted(() => ({
  path: "/admin/scoreboard",
  query: { aqi: "quiz123" },
}));
mockNuxtImport("useRoute", () => () => route);

const mountBoard = (props) =>
  mount(FinalScoreBoard, {
    props: { userURL: "/scoreboard", ...props },
    global: {
      stubs: {
        ClientOnly: { template: "<div><slot /></div>" },
        NuxtImg: true,
        NuxtLink: { template: "<a><slot /></a>" },
        RoomPanel: true,
        RoomFollower: true,
        QuizCurtainCall: true,
        QuizAnswerReview: true,
      },
    },
  });

// The page waits for the scoreboard and for the stage before it shows the results.
const showResults = async (wrapper, rows) => {
  wrapper.vm.requestPending = false;
  wrapper.vm.stageSettled = true;
  wrapper.vm.scoreboardData = rows;
  await wrapper.vm.$nextTick();
};

const twoPlayers = [
  { id: 1, firstname: "User 1", username: "user_1", rank: 1, score: 1000 },
  { id: 2, firstname: "User 2", username: "user_2", rank: 2, score: 900 },
];

// @nuxt/test-utils starts the Nuxt app in a beforeAll hook, so mount
// there rather than at import time.
let wrapper;
beforeAll(async () => {
  wrapper = mountBoard({ isAdmin: true });
  await showResults(wrapper, twoPlayers);
});

describe("FinalScoreBoard Test", () => {
  it("fetches scoreboard data for admin", () => {
    expect(wrapper.vm.scoreboardData).toHaveLength(2);
  });

  it("shows the results sheet with one row for each player", () => {
    const sheet = wrapper.findComponent(QuizResultsSheet);
    expect(sheet.exists()).toBe(true);
    expect(sheet.props("rows")).toHaveLength(2);
    expect(sheet.props("host")).toBe(true);
  });

  it("gives the host one tab and a player two, with no overall tab", () => {
    const labels = (board) => board.vm.sheetTabs.map((tab) => tab.label);
    expect(labels(wrapper)).toEqual(["This quiz"]);
    const player = mountBoard({ isAdmin: false, userPlayedQuiz: "upq-1" });
    expect(labels(player)).toEqual(["Standings", "Your answers"]);
    player.unmount();
  });

  it("says what the points are when the room played one quiz", async () => {
    wrapper.vm.resultsRoomId = "room123";
    wrapper.vm.roomQuizCount = 1;
    await wrapper.vm.$nextTick();
    expect(wrapper.text()).toContain("Total points across 1 completed quiz");
    expect(wrapper.text()).toContain("Missed quizzes add zero points");
  });

  it("points to the room report when the room played more quizzes", async () => {
    wrapper.vm.resultsRoomId = "room123";
    wrapper.vm.roomQuizCount = 3;
    await wrapper.vm.$nextTick();
    expect(wrapper.text()).toContain("Points from this quiz");
    expect(wrapper.text()).toContain("3 completed quizzes");
    expect(wrapper.text()).toContain("room report");
    wrapper.vm.resultsRoomId = "";
    wrapper.vm.roomQuizCount = 0;
  });

  it("shows player names without account usernames", async () => {
    const board = mountBoard({ isAdmin: true });
    await showResults(board, [
      { firstname: "Smit", username: "smit_one" },
      { firstname: "Smit", username: "smit_two" },
      { firstname: "Alex" },
    ]);
    expect(board.text()).not.toContain("smit_one");
    expect(board.text()).not.toContain("smit_two");
    expect(board.text()).toContain("Alex");
    expect(board.text()).not.toContain("undefined");
    board.unmount();
  });

  it("keeps a player with the room while the ceremony is on", async () => {
    const follower = (board) =>
      board.findComponent({ name: "RoomFollower" }).exists();
    const player = mountBoard({ isAdmin: false, userPlayedQuiz: "upq-1" });
    await showResults(player, twoPlayers);
    expect(follower(player)).toBe(false); // the results bar follows the room here

    player.vm.stageReady = true;
    await player.vm.$nextTick();
    expect(player.vm.showCeremony).toBe(true);
    expect(follower(player)).toBe(true);
    player.unmount();
  });
});
