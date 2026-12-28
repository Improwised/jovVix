import { mountSuspended } from "@nuxt/test-utils/runtime";
import { afterEach, describe, expect, it, vi } from "vitest";
import PlayScreen from "~~/components/Quiz/PlayScreen.vue";

const score = {
  question_no: 2,
  totalQuestions: 2,
  duration: 10,
  question: "Which of these is a colour",
  question_media: "text",
  options_media: "text",
  rankList: [
    { rank: 1, score: 900, points: 900, username: "asha", firstname: "Asha" },
    { rank: 2, score: 0, points: 0, username: "ben", firstname: "Ben" },
  ],
  totalRanked: 2,
};
const showScore = {
  status: "success",
  event: "show_score",
  component: "Score",
  data: {
    ...score,
    options: {
      1: { value: "Table", isAnswer: false },
      2: { value: "Red", isAnswer: true },
    },
  },
};
// What the server asks the host's browser when the score has been up long enough. The
// options are plain text here, not { value, isAnswer }.
const nextQuestion = {
  status: "success",
  event: "next_question",
  component: "Score",
  data: { ...score, answers: [2], options: { 1: "Table", 2: "Red" } },
};

describe("PlayScreen", () => {
  afterEach(() => vi.useRealTimers());

  it("keeps the rank board up when the server asks for the next question", async () => {
    vi.useFakeTimers();
    const wrapper = await mountSuspended(PlayScreen, {
      props: { data: showScore, isAdmin: true, quizState: "running" },
    });
    vi.advanceTimersByTime(5000);
    await nextTick();
    expect(wrapper.text()).toContain("Rank board");

    await wrapper.setProps({ data: nextQuestion });

    expect(wrapper.text()).toContain("Rank board");
    expect(wrapper.text()).not.toContain("The room has voted");
    wrapper.unmount();
  });
});
