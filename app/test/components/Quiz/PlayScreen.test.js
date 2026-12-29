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

  it("shows the answer this player gave in another tab", async () => {
    const question = {
      status: "success",
      event: "send_question",
      component: "Question",
      data: {
        id: "q1",
        no: 1,
        totalQuestions: 2,
        duration: 30,
        start_time: new Date().toISOString(),
        question: "Which of these is a colour",
        question_media: "text",
        options_media: "text",
        options: { 1: "Table", 2: "Red" },
      },
    };
    const wrapper = await mountSuspended(PlayScreen, {
      props: { data: question, quizState: "running", restoredAnswer: 2 },
    });
    expect(wrapper.text()).not.toContain("Tap an answer");

    // Nothing given yet, then the other tab answers.
    await wrapper.setProps({
      data: { ...question, data: { ...question.data, id: "q2", no: 2 } },
      restoredAnswer: 0,
      selectedAnswer: 0,
    });
    expect(wrapper.text()).toContain("Tap an answer");
    await wrapper.setProps({ selectedAnswer: 1 });
    expect(wrapper.text()).not.toContain("Tap an answer");
    wrapper.unmount();
  });

  it("opens in the middle of a question at the time that is left", async () => {
    const wrapper = await mountSuspended(PlayScreen, {
      props: {
        quizState: "running",
        data: {
          status: "success",
          event: "send_question",
          component: "Question",
          data: {
            id: "q1",
            no: 1,
            totalQuestions: 2,
            duration: 30,
            start_time: new Date(Date.now() - 21500).toISOString(),
            server_time: new Date().toISOString(),
            question: "Which of these is a colour",
            question_media: "text",
            options_media: "text",
            options: { 1: "Table", 2: "Red" },
          },
        },
      },
    });
    expect(wrapper.find(".pq-sec").text()).toMatch(/^[89]s$/);
    wrapper.unmount();
  });

  it("corrects the verdict when the other tab's answer arrives after the score", async () => {
    const wrapper = await mountSuspended(PlayScreen, {
      props: { data: showScore, quizState: "running", userName: "asha" },
    });
    expect(wrapper.text()).toContain("Time is up");
    await wrapper.setProps({ selectedAnswer: 2 });
    expect(wrapper.text()).toContain("Correct");
    expect(wrapper.text()).not.toContain("Time is up");
    wrapper.unmount();
  });
});
