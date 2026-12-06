import { mount, flushPromises } from "@vue/test-utils";
import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import { registerEndpoint } from "@nuxt/test-utils/runtime";
import { readBody } from "h3";
import EditQuestion from "~/components/Quiz/EditQuestion.vue";

const props = {
  question: {
    question: "What is the capital of France?",
    question_media: "text",
    options: { 0: "Paris", 1: "Berlin", 2: "Madrid", 3: "Rome" },
    correct_answer: "[0]",
    question_id: "123",
    question_type_id: 1,
    options_media: "text",
  },
  quizId: "quiz-123",
  questionId: "q-123",
};

const mountComponent = () => {
  return mount(EditQuestion, {
    props,
    global: {
      stubs: {
        NuxtImg: true,
        CodeBlockComponent: true,
      },
    },
  });
};
// @nuxt/test-utils starts the Nuxt app in a beforeAll hook, so mount
// there rather than at import time.
let wrapper;
beforeAll(() => {
  wrapper = mountComponent();
});

describe("EditQuestion.vue", () => {
  it("renders the component with the provided props", () => {
    expect(wrapper.find("input").exists()).toBe(true);
    expect(wrapper.find("input").element.value).toBe(props.question.question);
    expect(wrapper.findAll('[class*="jv-card"]').length).toBeGreaterThanOrEqual(
      1
    );
  });

  it("updates question text on input", async () => {
    const input = wrapper.find("input");
    await input.setValue("What is the largest planet?");

    expect(wrapper.vm.editableQuestion.question).toBe(
      "What is the largest planet?"
    );
  });

  it('renders image input when question_media is "image"', async () => {
    props.question.question_media = "image";
    wrapper = mountComponent();
    expect(wrapper.find("#image-attachment-question").exists()).toBe(true);
  });

  it('renders code editor when question_media is "code"', async () => {
    props.question.question_media = "code";
    props.question.resource = "console.log('test')";
    wrapper = mountComponent();
    expect(wrapper.findComponent({ name: "CodeBlockComponent" }).exists()).toBe(
      true
    );
  });

  it("updates correct answer on radio button change", async () => {
    const radioButton = wrapper.find('input[type="radio"][value="1"]');
    expect(radioButton.exists()).toBe(true);
    await radioButton.setChecked();
    expect(wrapper.vm.picked).toBe("1");
  });
});

describe("EditQuestion.vue multiple answer", () => {
  const multipleProps = () => ({
    question: {
      question: "Which of these are programming languages?",
      question_media: "text",
      options: { 1: "Go", 2: "HTML", 3: "Rust", 4: "CSS" },
      correct_answer: "[1,3]",
      question_id: "q-ma",
      question_type_id: 3,
      options_media: "text",
      points: 10,
      duration_in_seconds: 30,
    },
    quizId: "quiz-123",
    questionId: "q-ma",
  });
  const mountMultiple = () =>
    mount(EditQuestion, {
      props: multipleProps(),
      global: { stubs: { NuxtImg: true, CodeBlockComponent: true } },
    });
  const save = async (w) => {
    await w
      .findAll("button")
      .find((b) => b.text().includes("Save Changes"))
      .trigger("click");
    await flushPromises();
  };

  // The edit page saves with PUT; capture each body the API would receive.
  const saved = [];
  beforeAll(() => {
    const { apiUrl } = useRuntimeConfig().public;
    registerEndpoint(`${apiUrl}/quizzes/quiz-123/questions/q-ma`, {
      method: "PUT",
      handler: async (event) => {
        saved.push(await readBody(event));
        return { status: "success" };
      },
    });
  });
  beforeEach(() => {
    saved.length = 0;
  });

  it("loads the correct options as ticked checkboxes", () => {
    const w = mountMultiple();
    const ticks = w.findAll('input[type="checkbox"]');
    expect(ticks.map((t) => t.element.checked)).toEqual([
      true,
      false,
      true,
      false,
    ]);
    expect(w.findAll('input[type="radio"]')).toHaveLength(0);
  });

  it("saves every ticked option", async () => {
    const w = mountMultiple();
    await w.findAll('input[type="checkbox"]')[1].setValue(true);
    await save(w);
    expect(saved).toHaveLength(1);
    expect(saved[0].type).toBe(3);
    expect(saved[0].answers).toEqual([1, 2, 3]);
  });

  it("blocks save with one tick and says why", async () => {
    const w = mountMultiple();
    await w.findAll('input[type="checkbox"]')[2].setValue(false);
    await save(w);
    expect(saved).toHaveLength(0);
    expect(w.text()).toContain("Tick two or more correct answers.");
  });
});
