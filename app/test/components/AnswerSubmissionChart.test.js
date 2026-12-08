import { mount } from "@vue/test-utils";
import { describe, it, expect, vi } from "vitest";
import AnswerSubmissionChart from "~/components/AnswerSubmissionChart.vue";

// Chart.js needs a canvas; a stub keeps the data the chart would draw.
vi.mock("vue-chartjs", () => ({
  Bar: { name: "Bar", props: ["data", "options"], template: "<div />" },
}));

const options = {
  1: { value: "Go", isAnswer: true },
  2: { value: "HTML", isAnswer: false },
  3: { value: "Rust", isAnswer: true },
  4: { value: "CSS", isAnswer: false },
};
const response = (answers, valid = true) => ({
  answers: { String: answers, Valid: valid },
});

// The chart's bars, as { label: count }, read from the props given to Bar.
const counts = (responses) => {
  const w = mount(AnswerSubmissionChart, {
    props: { options, optionsMedia: "text", responses },
  });
  const { labels, datasets } = w.findComponent({ name: "Bar" }).props("data");
  return Object.fromEntries(labels.map((l, i) => [l, datasets[0].data[i]]));
};

describe("AnswerSubmissionChart", () => {
  it("counts each option a player picked on a multiple answer question", () => {
    expect(
      counts([response("[1,3]"), response("[1]"), response("", false)])
    ).toEqual({ 1: 2, 2: 0, 3: 1, 4: 0, "Not Attempted": 1 });
  });

  it("still counts a single answer once", () => {
    expect(counts([response("[2]")])).toEqual({
      1: 0,
      2: 1,
      3: 0,
      4: 0,
      "Not Attempted": 0,
    });
  });
});
