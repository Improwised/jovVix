import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import QuestionAnalysis from "~/components/Quiz/QuestionAnalysis.vue";
import CodeBlockComponent from "~/components/CodeBlockComponent.vue";
import DeleteDialog from "~/components/DeleteDialog.vue";

const defaultProps = {
  question: {
    question_id: "1",
    question: "What is the color of the Strawberry?",
    type: 1,
    options: {
      1: "red",
      2: "pink",
      3: "black",
      4: "yellow",
    },
    question_media: "text",
    options_media: "text",
    resource: "",
    correct_answer: [1],
    selected_answers: { 1: ["husen_eSE1"] },
    duration: 30,
    avg_response_time: 6333,
    userParticipants: 1,
    correctPercentage: 100,
  },
  order: 1,
  isAdminAnalysis: true,
  isForQuiz: false,
  isEditable: true,
};

const mountComponent = () => {
  return mount(QuestionAnalysis, {
    props: defaultProps,
    global: {
      stubs: {
        NuxtImg: {
          template: '<img :src="$attrs.src" :alt="$attrs.alt" />',
        },
        NuxtLink: true,
        DeleteDialog: true,
        CodeBlockComponent: true,
      },
    },
  });
};

let wrapper = mountComponent();

describe("QuestionDetail.vue", () => {
  it("renders the question order and text", () => {
    expect(wrapper.find("h3").text()).toBe(defaultProps.question.question);
  });

  it("renders an image if question_media is 'image'", async () => {
    defaultProps.question.resource = "https://example.com/test-image";
    defaultProps.question.question_media = "image";
    defaultProps.question.question = "lol";

    wrapper.unmount();
    wrapper = mountComponent();

    await wrapper.setProps(defaultProps);
    const image = wrapper.find("img");
    expect(image.exists()).toBe(true);
    expect(image.attributes("src")).toBe(defaultProps.question.resource);
  });

  it("renders a code block if question_media is 'code'", () => {
    defaultProps.question.resource = "console.log('Hello!');";
    defaultProps.question.question_media = "code";

    wrapper.unmount();
    wrapper = mountComponent();

    const codeBlock = wrapper.findComponent(CodeBlockComponent);
    expect(codeBlock.exists()).toBe(true);
    expect(codeBlock.props("code")).toBe("console.log('Hello!');");
  });

  it("renders admin analysis section", () => {
    expect(wrapper.text()).toContain("AVG.");
    expect(wrapper.text()).toContain("6.33s");
    expect(wrapper.text()).toContain("M.C.Q.");
    expect(wrapper.text()).toContain("100% correct");
  });

  it("labels a multiple answer question", () => {
    const w = mount(QuestionAnalysis, {
      props: {
        ...defaultProps,
        question: { ...defaultProps.question, type: 3, correct_answer: [1, 2] },
      },
      global: {
        stubs: {
          NuxtImg: true,
          NuxtLink: true,
          DeleteDialog: true,
          CodeBlockComponent: true,
        },
      },
    });
    expect(w.text()).toContain("Multiple answer");
    expect(w.text()).not.toContain("Survey");
  });

  it("renders user response details for non-admin analysis", () => {
    defaultProps.isAdminAnalysis = false;
    defaultProps.question.response_time = 1924;
    defaultProps.question.is_attend = true;
    defaultProps.question.selected_answer = { String: "[1]", Valid: true };

    wrapper.unmount();
    wrapper = mountComponent();

    expect(wrapper.text()).toContain("1.92s");
    expect(wrapper.text()).toContain("Correct");
  });

  it("renders not attempted badge when user has not attempted the question", () => {
    defaultProps.question.is_attend = false;
    wrapper.unmount();
    wrapper = mountComponent();
    expect(wrapper.text()).toContain("Not Attempted");
  });

  it("renders edit and delete buttons for editable questions", async () => {
    defaultProps.isEditable = true;
    const editButton = wrapper.find("button[title='Edit question']");
    expect(editButton.exists()).toBe(true);

    const deleteButton = wrapper.find("button[title='Delete question']");
    expect(deleteButton.exists()).toBe(true);

    const deleteDialog = wrapper.findComponent(DeleteDialog);
    expect(deleteDialog.exists()).toBe(true);

    await editButton.trigger("click");
    expect(wrapper.emitted("editQuestion")[0]).toEqual(["1"]);

    deleteDialog.vm.$emit("confirm-delete");
    expect(wrapper.emitted("deleteQuestion")[0]).toEqual(["1"]);
  });

  it("does not render edit and delete buttons if not editable", () => {
    defaultProps.isEditable = false;

    wrapper.unmount();
    wrapper = mountComponent();

    const editButton = wrapper.find("button[title='Edit question']");
    const deleteButton = wrapper.find("button[title='Delete question']");

    expect(editButton.exists()).toBe(false);
    expect(deleteButton.exists()).toBe(false);
  });

  it("handles missing question props gracefully", () => {
    defaultProps.question = {};
    wrapper.unmount();
    wrapper = mountComponent();

    expect(wrapper.find("h3").text()).toBe("");
    expect(wrapper.find("img").exists()).toBe(false);
  });
});
