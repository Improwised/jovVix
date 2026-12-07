import { mount } from "@vue/test-utils";
import { describe, it, expect } from "vitest";
import QuestionDetailModal from "~/components/Quiz/QuestionDetailModal.vue";
import { groupReportAnswers } from "~/composables/report_pdf";

const question = (type, correct, picks) =>
  groupReportAnswers({
    question: "Which of these are programming languages?",
    type,
    options: { 1: "Go", 2: "HTML", 3: "Rust", 4: "CSS" },
    correct_answer: correct,
    selected_answers: picks,
    avg_response_time: 1000,
  });
const open = (q) =>
  mount(QuestionDetailModal, {
    props: { isOpen: true, question: q, index: 0, rows: [] },
    global: { stubs: { teleport: true, NuxtImg: true } },
  });

describe("QuestionDetailModal", () => {
  it("lists a multiple answer player once, correct only for an exact match", () => {
    const w = open(question(3, [1, 3], { ann: [1, 3], bob: [1], cy: [2] }));
    expect(w.vm.correctCount).toBe(1);
    expect(w.vm.incorrectCount).toBe(2);
    expect(w.text()).toContain("Selected A, C · Go, Rust");
    expect(w.text()).toContain("Picked A · Go");
    expect(w.text()).toContain("Picked B · HTML");
  });

  it("keeps single answer buckets", () => {
    const w = open(question(1, [1], { ann: [1], bob: [2], cy: [1] }));
    expect(w.vm.correctCount).toBe(2);
    expect(w.vm.incorrectCount).toBe(1);
    expect(w.text()).toContain("Selected A · Go");
    expect(w.text()).toContain("Picked B · HTML");
  });
});
