import { describe, it, expect, vi, afterEach, beforeAll } from "vitest";
import { mount } from "@vue/test-utils";
import { nextTick } from "vue";
import QuestionSpace from "~/components/Quiz/QuestionSpace.vue";
import constants from "~/config/constants";

vi.mock("notivue", async (importOriginal) => ({
  ...(await importOriginal()),
  usePush: vi.fn(() => ({
    error: vi.fn(),
    warning: vi.fn(),
  })),
}));

const props = {
  data: {
    status: "success",
    data: {
      duration: 30,
      id: "1",
      no: 3,
      options: {
        1: "Scenic landscapes",
        2: "Cultural experiences",
        3: "Local cuisine",
        4: "Historical sites",
        5: "Adventure activities",
      },
      options_media: "text",
      question:
        "What features of a travel destination are most important to you when planning a vacation?",
      question_media: "text",
      question_time: "",
      quiz_id: "1",
      resource: "",
      totalJoinUser: 1,
      totalQuestions: 3,
    },
    event: "send_question",
    action: "send single question to user",
    component: "Question",
  },
};

const mountComponent = () => {
  return mount(QuestionSpace, {
    props,
    global: {
      stubs: {
        NuxtImg: true,
        NuxtLink: true,
        Popover: true,
        PopoverContent: true,
        PopoverTrigger: true,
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

describe("QuestionSpace test", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("renders correctly when a question is present", () => {
    expect(wrapper.find("h3").exists()).toBe(true);
  });

  it("renders the question and options", () => {
    const options = wrapper.findAll("button");
    expect(options.length).toBe(6);
  });

  it("emits 'sendAnswer' when an answer is selected", async () => {
    const buttons = wrapper.findAll("button");
    const optionButton = buttons.find((b) =>
      b.text().includes("Scenic landscapes")
    );

    if (optionButton) {
      await optionButton.trigger("click");
      expect(wrapper.emitted("sendAnswer")).toBeTruthy();
    }
  });

  it("handles skipping the question", async () => {
    wrapper.vm.handleSkip({ preventDefault: vi.fn() });
    expect(wrapper.emitted("askSkip")).toBeTruthy();
  });

  it("renders the countdown if no question is present", async () => {
    props.data.event = constants.Counter;
    props.data.data.count = 3;

    wrapper.unmount();
    wrapper = mountComponent();

    expect(wrapper.text()).toContain("3");
  });

  it("renders admin skip button when not last question", async () => {
    props.isAdmin = true;
    props.data.event = "send_question";
    delete props.data.data.count;
    props.data.data.no = props.data.data.totalQuestions - 1;

    wrapper.unmount();
    wrapper = mountComponent();

    expect(wrapper.text()).toContain("Skip");
  });

  it("lets a participating host answer while retaining host controls", async () => {
    props.isAdmin = true;
    props.hostParticipates = true;
    props.data.event = "send_question";
    props.data.data.start_time = new Date().toISOString();

    wrapper.unmount();
    wrapper = mountComponent();

    const option = wrapper
      .findAll("button")
      .find((button) => button.text().includes("Scenic landscapes"));

    expect(option.attributes("disabled")).toBeUndefined();

    await option.trigger("click");

    expect(wrapper.emitted("sendAnswer")).toEqual([[[1]]]);
    expect(wrapper.text()).toContain("Skip");
  });

  it("restores a participating host's submitted answer", async () => {
    props.isAdmin = true;
    props.hostParticipates = true;
    props.restoredAnswer = 1;
    props.data.event = "send_question";

    wrapper.unmount();
    wrapper = mountComponent();

    const option = wrapper
      .findAll("button")
      .find((button) => button.text().includes("Scenic landscapes"));

    expect(option.attributes("disabled")).toBeDefined();
    expect(wrapper.text()).toContain("Answer locked");

    props.restoredAnswer = 0;
  });

  it("renders admin finish button when last question", async () => {
    props.isAdmin = true;
    props.data.event = "send_question";
    delete props.data.data.count;
    props.data.data.no = props.data.data.totalQuestions;

    wrapper.unmount();
    wrapper = mountComponent();

    expect(wrapper.text()).toContain("Finish Quiz");
  });

  // Accessibility tests

  it("renders an accessible screen reader announcement area", () => {
    const announcement = wrapper.find('[role="status"]');

    expect(announcement.exists()).toBe(true);
    expect(announcement.attributes("aria-live")).toBe("polite");
    expect(announcement.attributes("aria-atomic")).toBe("true");
  });

  it("announces the question number and text to screen readers", async () => {
    props.data.event = "send_question";
    props.data.data.no = 1;
    props.data.data.totalQuestions = 3;
    props.data.data.question = "What is accessibility?";

    wrapper.unmount();
    wrapper = mountComponent();

    await nextTick();

    const announcement = wrapper.find('[role="status"]');

    expect(announcement.text()).toContain("Question 1 of 3");
    expect(announcement.text()).toContain("What is accessibility?");
  });

  it("announces countdown updates to screen readers", async () => {
    vi.useFakeTimers();

    props.data.event = constants.Counter;
    props.data.data.count = 3;

    wrapper.unmount();
    wrapper = mountComponent();

    await nextTick();

    const announcement = wrapper.find('[role="status"]');

    // Initial countdown
    expect(announcement.text()).toBe("Get ready. 3");

    // Countdown: 2
    await vi.advanceTimersByTimeAsync(1000);
    await nextTick();
    expect(announcement.text()).toBe("2");

    // Countdown: 1
    await vi.advanceTimersByTimeAsync(1000);
    await nextTick();
    expect(announcement.text()).toBe("1");

    // Countdown finishes
    await vi.advanceTimersByTimeAsync(1000);
    await nextTick();
    expect(announcement.text()).toBe("Go!");
  });
});
