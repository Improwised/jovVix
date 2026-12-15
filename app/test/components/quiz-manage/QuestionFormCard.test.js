import { mount } from "@vue/test-utils";
import { describe, it, expect } from "vitest";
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
