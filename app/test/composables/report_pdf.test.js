import { describe, it, expect } from "vitest";
import { buildReportPdf, reportPdfFileName } from "~/composables/report_pdf";

// Rows as the report page holds them after its transform.
const questions = [
  {
    question: "Capital of France?",
    type: 1,
    options: { 1: "Paris", 2: "Lyon" },
    correct_answer: [1],
    selected_answers: { 1: ["ann", "bob"], 2: ["cy"] },
    userParticipants: 4,
    skippedParticipants: 1,
    avg_response_time: 2500,
  },
  {
    question: "Favourite colour?",
    // The analysis API sends the type as a number: 1 single answer, 2 survey.
    type: 2,
    options: { 1: "Red", 2: "Blue" },
    correct_answer: [1, 2],
    selected_answers: { 2: ["ann"] },
    userParticipants: 1,
    skippedParticipants: 0,
    avg_response_time: 1000,
  },
];
const participants = [
  { name: "Ann", rank: 1, score: 950, correct: 1, incorrect: 0, skipped: 0 },
  { name: "Bob", rank: 2, score: 700, correct: 1, incorrect: 0, skipped: 0 },
];

describe("report PDF", () => {
  it("names the file after the quiz title and date", () => {
    const date = new Date("2026-11-21T10:00:00Z");
    expect(reportPdfFileName("Week 3: Maps & Rivers!", date)).toBe(
      "week-3-maps-rivers-report-2026-11-21.pdf"
    );
    expect(reportPdfFileName("", date)).toBe("quiz-report-2026-11-21.pdf");
  });

  it("writes the recap, question cards and participant cards in report order", async () => {
    const doc = await buildReportPdf({
      title: "Geography",
      recap: {
        message: "A tough round.",
        accuracy: 50,
        players: 4,
        avgAnswerTime: 1.75,
      },
      questions,
      participants,
    });
    expect(doc.output().startsWith("%PDF-")).toBe(true);
    const pdf = doc.internal.pages.flat().join("\n");
    let previous = -1;
    for (const text of [
      "jovVix",
      "Quiz Analysis",
      "Geography",
      "GAME RECAP",
      "50%",
      "Questions",
      "Capital of France?",
      "2.50 sec",
      "Paris",
      "Correct | 2",
      "Favourite colour?",
      "Participants",
      "Ann",
      "Bob",
    ]) {
      const position = pdf.indexOf(`(${text}) Tj`);
      expect(position).toBeGreaterThan(previous);
      previous = position;
    }
    // A survey keeps its options and votes without a correct-option label.
    const survey = pdf
      .split("(Favourite colour?) Tj")[1]
      .split("(Participants) Tj")[0];
    expect(survey).toContain("(Blue) Tj");
    expect(survey).not.toContain("Correct |");
  });

  it("lists team totals with their members before the participants", async () => {
    const doc = await buildReportPdf({
      questions,
      teams: [{ name: "Red", rank: 1, score: 1650, members: ["Ann", "Bob"] }],
      participants,
    });
    const pdf = doc.internal.pages.flat().join("\n");
    const teams = pdf.split("(Teams) Tj")[1].split("(Participants) Tj")[0];
    expect(teams).toContain("(Red) Tj");
    expect(teams).toContain("(1650) Tj");
    expect(teams).toContain("(Ann, Bob) Tj");
  });

  it("continues long cards onto later pages and keeps their content", async () => {
    const doc = await buildReportPdf({
      questions: [
        {
          ...questions[0],
          question_media: "code",
          resource: Array.from(
            { length: 100 },
            (_, i) => `code line ${i + 1}`
          ).join("\n"),
        },
      ],
      participants: [participants[0]],
    });
    const pages = doc.internal.pages.slice(1).map((lines) => lines.join("\n"));
    expect(pages.length).toBeGreaterThan(1);
    expect(pages[0]).toContain("(code line 1) Tj");
    expect(pages.slice(1).join("\n")).toContain("QUESTION 1 \\(CONTINUED\\)");
    expect(pages.at(-1)).toContain("(code line 100) Tj");
    expect(pages.at(-1)).toContain("(Ann) Tj");
    for (const [index, page] of pages.entries()) {
      expect(page).toContain(`(Page ${index + 1} of ${pages.length}) Tj`);
    }
  });

  it("calculates participant accuracy from graded questions, including skips", async () => {
    const doc = await buildReportPdf({
      questions: [
        questions[0],
        { ...questions[0], question: "Capital of Italy?" },
        { ...questions[0], question: "Capital of Spain?" },
        questions[1],
      ],
      participants: [
        {
          ...participants[0],
          incorrect: 1,
          skipped: 1,
          totalSurveyQuestions: 1,
          attemptedSurveyQuestions: 1,
        },
      ],
    });
    const cards = doc.internal.pages
      .flat()
      .join("\n")
      .split("(Participants) Tj")[1];
    expect(cards).toContain("(33.33%) Tj");
    expect(cards).toContain("(Skipped: 1) Tj");
    expect(cards).toContain("(Surveys: 1 / 1) Tj");
  });

  it("shows N/A for recap and participant accuracy in a survey-only quiz", async () => {
    const doc = await buildReportPdf({
      recap: {
        message: "No graded results.",
        accuracy: null,
        players: 1,
        avgAnswerTime: 1,
      },
      questions: [questions[1]],
      participants: [
        {
          ...participants[1],
          correct: 0,
          totalSurveyQuestions: 1,
          attemptedSurveyQuestions: 1,
        },
      ],
    });
    const [recap, cards] = doc.internal.pages
      .flat()
      .join("\n")
      .split("(Participants) Tj");
    expect(recap).toContain("(N/A) Tj");
    expect(cards).toContain("(N/A) Tj");
    expect(cards).toContain("(Correct: 0) Tj");
    expect(cards).toContain("(Surveys: 1 / 1) Tj");
  });

  it("draws text outside Latin-1 as browser-rendered images", async () => {
    // 1x1 PNG; the real renderer draws the text on a canvas.
    const png =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
    const drawn = [];
    const textRenderer = {
      width: (text, fontSize) => text.length * fontSize * 0.5,
      image: (text) => {
        drawn.push(text);
        return png;
      },
    };
    const doc = await buildReportPdf({
      title: "ગુજરાતી ક્વિઝ",
      questions: [{ ...questions[0], question: "રાજધાની કઈ છે?" }],
      participants: [{ ...participants[0], name: "કિરણ" }],
      textRenderer,
    });
    const pdf = doc.output();
    expect(drawn).toEqual(
      expect.arrayContaining(["ગુજરાતી ક્વિઝ", "રાજધાની કઈ છે?", "કિરણ"])
    );
    expect(drawn).not.toContain("Ann");
    expect(pdf).toContain("/Subtype /Image");
    // Latin text stays real, searchable PDF text.
    expect(doc.internal.pages.flat().join("\n")).toContain("(Paris) Tj");
  });
});
