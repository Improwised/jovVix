import { mountSuspended } from "@nuxt/test-utils/runtime";
import { it, expect, describe } from "vitest";
import ScoreSpace from "~~/components/Quiz/ScoreSpace.vue";

const data = {
  status: "success",
  event: "show_score",
  component: "Score",
  data: {
    question_no: 1,
    totalQuestions: 2,
    duration: 20,
    question: "Which of these are programming languages?",
    question_media: "text",
    options_media: "text",
    options: {
      1: { value: "Go", isAnswer: true },
      2: { value: "HTML", isAnswer: false },
      3: { value: "Rust", isAnswer: true },
      4: { value: "CSS", isAnswer: false },
    },
    rankList: [],
  },
};

const show = (selectedAnswer) =>
  mountSuspended(ScoreSpace, {
    props: { data, isAdmin: false, quizState: "running", selectedAnswer },
  });
// The option rows that carry a mark: "Your pick" badge, correct or wrong icon.
const rowsWith = (w, selector) =>
  w
    .findAll(selector)
    .map((el) => el.element.closest("div.relative").textContent)
    .map((t) => ["Go", "HTML", "Rust", "CSS"].find((o) => t.includes(o)));
const picks = (w) =>
  w
    .findAll("span")
    .filter((s) => s.text() === "Your pick")
    .map((s) => s.element.parentElement.textContent)
    .map((t) => ["Go", "HTML", "Rust", "CSS"].find((o) => t.includes(o)));

describe("ScoreSpace shows every pick", () => {
  it("marks both picks and both correct options for [1, 3]", async () => {
    const w = await show([1, 3]);
    expect(picks(w)).toEqual(["Go", "Rust"]);
    expect(rowsWith(w, '[aria-label="Correct answer"]')).toEqual([
      "Go",
      "Rust",
    ]);
    expect(rowsWith(w, '[aria-label="Your incorrect answer"]')).toEqual([]);
    w.unmount();
  });

  it("marks a wrong pick among several", async () => {
    const w = await show([1, 2]);
    expect(picks(w)).toEqual(["Go", "HTML"]);
    expect(rowsWith(w, '[aria-label="Your incorrect answer"]')).toEqual([
      "HTML",
    ]);
    w.unmount();
  });

  it("marks one pick for [1]", async () => {
    const w = await show([1]);
    expect(picks(w)).toEqual(["Go"]);
    w.unmount();
  });

  it("still takes a single answer as a number", async () => {
    const w = await show(4);
    expect(picks(w)).toEqual(["CSS"]);
    expect(rowsWith(w, '[aria-label="Your incorrect answer"]')).toEqual([
      "CSS",
    ]);
    w.unmount();
  });

  it("marks nothing when the player did not answer", async () => {
    const w = await show([]);
    expect(picks(w)).toEqual([]);
    w.unmount();
  });
});
