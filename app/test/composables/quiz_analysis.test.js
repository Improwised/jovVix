import { describe, it, expect } from "vitest";
import {
  analysisQuestions,
  analysisRecap,
  analysisPlayers,
  answerStatus,
} from "~/composables/quiz_analysis";

const graded = {
  question: "Capital of France?",
  type: 1,
  options: { 1: "Paris", 2: "Lyon", 10: "Nice" },
  correct_answer: [1],
  answersByUser: { ann: [1], bob: [2], cy: null },
  avg_response_time: 2000,
  duration: 15,
};
const survey = {
  question: "Favourite?",
  type: 2,
  options: { 1: "A", 2: "B" },
  correct_answer: [1],
  answersByUser: { ann: [2], bob: null, cy: [2] },
  avg_response_time: 4000,
};
const row = (username, question, answer, type = "single answer") => ({
  username,
  firstname: username.toUpperCase(),
  question,
  question_type: type,
  is_attend: !!answer,
  selected_answer: { String: answer ? `[${answer}]` : "" },
  correct_answer: "[1]",
  response_time: answer ? 1500 : -1,
});

describe("quiz analysis", () => {
  it("counts who was right, wrong and silent on each question", () => {
    const [q] = analysisQuestions([graded]);
    expect(q).toMatchObject({
      no: 1,
      players: 3,
      answered: 2,
      right: 1,
      wrong: 1,
      skipped: 1,
      percent: 33,
      counts: [1, 1, 0],
      avg: 2,
    });
    expect(q.options.map((o) => o.text)).toEqual(["Paris", "Lyon", "Nice"]);
  });

  it("leaves surveys out of the score", () => {
    const questions = analysisQuestions([graded, survey]);
    expect(questions[1].options.some((o) => o.right)).toBe(false);
    expect(analysisRecap(questions).score).toBeCloseTo(100 / 3);
    expect(analysisRecap([questions[1]]).score).toBeNull();
  });

  it("copes with nothing at all", () => {
    expect(analysisQuestions(null)).toEqual([]);
    expect(analysisRecap([])).toEqual({
      questions: 0,
      players: 0,
      avgTime: 0,
      score: null,
    });
    expect(analysisPlayers([], null, null)).toEqual([]);
  });

  it("gives every player one answer per question, best rank first", () => {
    const questions = analysisQuestions([graded, graded, survey]);
    const rows = [
      row("bob", graded.question, 2),
      row("bob", graded.question, 1),
      row("bob", survey.question, null, "survey"),
      row("ann", graded.question, 1),
      row("ann", graded.question, null),
      row("ann", survey.question, 2, "survey"),
    ];
    const players = analysisPlayers(questions, rows, [
      { username: "bob", rank: 2, score: 10 },
      { username: "ann", rank: 1, score: 20 },
      { username: "gone", rank: 3, score: 0 },
    ]);
    expect(players.map((p) => p.name)).toEqual(["ANN", "BOB"]);
    const tones = (player) =>
      player.picks.map((pick, i) => answerStatus(questions[i], pick).tone);
    expect(tones(players[0])).toEqual(["ok", "sk", "sv"]);
    /* the same question asked twice keeps its two answers apart */
    expect(tones(players[1])).toEqual(["no", "ok", "sk"]);
  });
});
