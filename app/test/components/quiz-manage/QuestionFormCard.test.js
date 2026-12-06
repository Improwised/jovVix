import { mount } from "@vue/test-utils";
import { describe, it, expect, afterEach } from "vitest";
import QuestionFormCard from "~/components/quiz-manage/QuestionFormCard.vue";

const sampleQuestion = {
  question_id: "q-1",
  question: "What is 2 + 2?",
  question_type_id: 1,
  question_media: "text",
  options_media: "text",
  resource: "",
  options: {
    1: "3",
    2: "4",
    3: "5",
    4: "6",
  },
  correct_answer: "[2]",
};

describe("QuestionFormCard", () => {
  it("emits cancel without submitting or saving edited changes when Cancel is clicked", async () => {
    const wrapper = mount(QuestionFormCard, {
      props: {
        mode: "edit",
        question: sampleQuestion,
      },
      attachTo: document.body,
    });

    try {
      const questionInput = wrapper.find('input[aria-label="Question"]');
      await questionInput.setValue("Edited question to discard");

      const cancelButton = wrapper
        .findAll("button")
        .find((button) => button.text().trim() === "Cancel");

      expect(cancelButton).toBeTruthy();
      expect(cancelButton.attributes("type")).toBe("button");

      cancelButton.element.click();
      await wrapper.vm.$nextTick();

      expect(wrapper.emitted("cancel")).toHaveLength(1);
      expect(wrapper.emitted("save")).toBeUndefined();
    } finally {
      wrapper.unmount();
    }
  });

  it("submits and emits save when the submit button is clicked", async () => {
    const wrapper = mount(QuestionFormCard, {
      props: {
        mode: "edit",
        question: sampleQuestion,
      },
      attachTo: document.body,
    });

    try {
      const saveButton = wrapper
        .findAll("button")
        .find((button) => button.text().trim() === "Save Changes");

      expect(saveButton).toBeTruthy();
      expect(saveButton.attributes("type")).toBe("submit");

      saveButton.element.click();
      await wrapper.vm.$nextTick();

      expect(wrapper.emitted("save")).toHaveLength(1);
      expect(wrapper.emitted("cancel")).toBeUndefined();
    } finally {
      wrapper.unmount();
    }
  });
});

describe("QuestionFormCard multiple answer", () => {
  const multipleQuestion = {
    ...sampleQuestion,
    question: "Which of these are programming languages?",
    question_type_id: 3,
    options: { 1: "Go", 2: "HTML", 3: "Rust", 4: "CSS" },
    correct_answer: "[1,3]",
  };
  const mountForm = (question) =>
    mount(QuestionFormCard, {
      props: { mode: "edit", question },
      attachTo: document.body,
    });
  const save = async (w) => {
    w.findAll("button")
      .find((b) => b.text().trim() === "Save Changes")
      .element.click();
    await w.vm.$nextTick();
  };
  const ticks = (w) => w.findAll('input[type="checkbox"]');

  let w;
  afterEach(() => w?.unmount());

  it("offers Multiple answer as a question type", () => {
    w = mountForm(sampleQuestion);
    const labels = w.findAll("select option").map((o) => o.text());
    expect(labels).toContain("Multiple answer");
  });

  it("loads a multiple answer question with its correct options ticked and saves them", async () => {
    w = mountForm(multipleQuestion);
    expect(w.findAll('input[type="radio"]')).toHaveLength(0);
    expect(ticks(w).map((t) => t.element.checked)).toEqual([
      true,
      false,
      true,
      false,
    ]);
    await save(w);
    const { payload } = w.emitted("save")[0][0];
    expect(payload.type).toBe(3);
    expect(payload.answers).toEqual([1, 3]);
  });

  it("blocks save with one tick and says why", async () => {
    w = mountForm(multipleQuestion);
    await ticks(w)[2].setValue(false);
    await save(w);
    expect(w.emitted("save")).toBeUndefined();
    expect(w.text()).toContain("Tick two or more correct answers.");
  });

  it("switching to Multiple answer keeps the options and clears the correct marks", async () => {
    w = mountForm(sampleQuestion);
    await w.find("select").setValue("3");
    expect(ticks(w)).toHaveLength(4);
    expect(ticks(w).some((t) => t.element.checked)).toBe(false);
    expect(w.find('input[placeholder="Option B"]').element.value).toBe("4");
    await ticks(w)[0].setValue(true);
    await ticks(w)[1].setValue(true);
    await save(w);
    expect(w.emitted("save")[0][0].payload.answers).toEqual([1, 2]);
  });

  it("still sends one answer for a single answer question", async () => {
    w = mountForm(sampleQuestion);
    await save(w);
    const { payload } = w.emitted("save")[0][0];
    expect(payload.type).toBe(1);
    expect(payload.answers).toEqual([2]);
  });
});
