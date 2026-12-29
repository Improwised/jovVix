import { avatarColorFor } from "@/lib/stage/avatar";

/* A finished quiz, in the shape the analysis page draws: every question with how the room
   answered it, and every player with their answer to every question. */
export const ANSWER_LETTERS = "ABCDEF";
/* the answer blocks' own colours on the stage, for the letter tiles beside them */
export const ANSWER_COLORS = [
  "var(--jv-coral)",
  "var(--jv-yellow)",
  "var(--jv-mint)",
  "var(--jv-lavender)",
  "#f2a57c",
  "#bcd9ee",
];

const keysOf = (value) => {
  if (value == null) return [];
  if (Array.isArray(value)) return value.map(Number);
  try {
    return [].concat(JSON.parse(value)).map(Number);
  } catch {
    return [];
  }
};
const mean = (list) =>
  list.length ? list.reduce((sum, n) => sum + n, 0) / list.length : 0;
const share = (part, whole) => (whole ? Math.round((part / whole) * 100) : 0);

/* `data` is the analysis API's list, before or after the page groups its answers for the PDF:
   `answersByUser` keeps what each player chose. */
export const analysisQuestions = (data) =>
  (data || []).map((quiz, index) => {
    const survey = isReportSurvey(quiz),
      correct = survey ? [] : keysOf(quiz.correct_answer),
      options = Object.keys(quiz.options || {})
        .sort((a, b) => a - b)
        .map((key) => ({
          key: Number(key),
          text: quiz.options[key],
          right: correct.includes(Number(key)),
        })),
      chosen = Object.values(quiz.answersByUser || {}).map(keysOf),
      given = chosen.filter((keys) => keys.length),
      ok = given.filter((keys) => keys.every((key) => correct.includes(key)));
    return {
      no: index + 1,
      text: quiz.question,
      media: quiz.question_media || "text",
      resource: quiz.resource || "",
      optionsMedia: quiz.options_media || "text",
      options,
      survey,
      duration: Number(quiz.duration) || 0,
      avg: Math.abs(Number(quiz.avg_response_time) || 0) / 1000,
      counts: options.map(
        (option) => given.filter((keys) => keys.includes(option.key)).length
      ),
      players: chosen.length,
      answered: given.length,
      right: survey ? 0 : ok.length,
      wrong: survey ? 0 : given.length - ok.length,
      skipped: chosen.length - given.length,
      percent: share(ok.length, chosen.length),
    };
  });

/* The whole quiz in numbers. A survey has no right answer, so it is left out of the score:
   with nothing graded there is no score at all (null). */
export const analysisRecap = (questions) => {
  const graded = questions.filter((q) => !q.survey);
  return {
    questions: questions.length,
    players: questions.reduce((most, q) => Math.max(most, q.players), 0),
    /* over every answer given, so a question most people skipped does not weigh as much */
    avgTime:
      questions.reduce((sum, q) => sum + q.avg * q.answered, 0) /
      (questions.reduce((sum, q) => sum + q.answered, 0) || 1),
    score: graded.length
      ? mean(graded.map((q) => (q.players ? (q.right / q.players) * 100 : 0)))
      : null,
  };
};

/* One player's answer to one question. */
const pickOf = (question, row) => {
  const keys = row?.is_attend ? keysOf(row.selected_answer?.String) : [],
    at = keys
      .map((key) => question.options.findIndex((option) => option.key === key))
      .filter((i) => i >= 0);
  return {
    at,
    answered: keys.length > 0,
    ok:
      !question.survey &&
      keys.length > 0 &&
      at.length === keys.length &&
      at.every((i) => question.options[i].right),
    time: Math.max(0, Number(row?.response_time) || 0) / 1000,
    score: Number(row?.calculated_score) || 0,
  };
};

/* One player's own results: `rows` is their answer to every question, and the questions with
   them. Beside each answer the API says how the whole room did on that question. */
export const myAnalysis = (rows) => {
  const mine = (rows || []).filter((row) => row && row.question != null),
    questions = analysisQuestions(
      mine.map((row) => ({ ...row, type: row.question_type_id }))
    ).map((question, i) => ({
      ...question,
      avg: (Number(mine[i].room_avg_response_time) || 0) / 1000,
      players: Number(mine[i].room_players) || 0,
      percent: share(Number(mine[i].room_correct) || 0, mine[i].room_players),
    })),
    stats = questionsAnalysis(rows),
    name = mine[0]?.player_name?.trim() || "You";
  return {
    questions,
    me: {
      name,
      color: avatarColorFor(name),
      score: stats.totalScore,
      accuracy: stats.accuracy,
      right: stats.correctAnwers,
      wrong: stats.wrongAnwers,
      skipped: stats.unAttemptedQuestions,
      picks: questions.map((question, i) => pickOf(question, mine[i])),
    },
  };
};

/* `rows`: one row per player and question; `ranks`: the final scores, best first. */
export const analysisPlayers = (questions, rows, ranks) => {
  const byUser = new Map();
  (rows || []).forEach((row) => {
    if (!byUser.has(row.username)) byUser.set(row.username, []);
    byUser.get(row.username).push(row);
  });
  return (ranks || [])
    .filter((entry) => byUser.has(entry.username))
    .sort((a, b) => a.rank - b.rank)
    .map((entry) => {
      const mine = byUser.get(entry.username).slice(),
        stats = questionsAnalysis(mine),
        name = mine.find((row) => row.firstname)?.firstname || "Player",
        picks = questions.map((question) => {
          /* two questions may share their words: each row is used once, in playing order */
          const at = mine.findIndex((row) => row.question === question.text);
          return pickOf(question, at < 0 ? null : mine.splice(at, 1)[0]);
        });
      return {
        username: entry.username,
        name,
        color: avatarColorFor(name),
        rank: entry.rank,
        score: Number(entry.score) || 0,
        accuracy: Math.round(stats.accuracy),
        right: stats.correctAnwers,
        wrong: stats.wrongAnwers,
        skipped:
          stats.unAttemptedQuestions -
          (stats.totalSurveyQuestions - stats.attemptedSurveyQuestions),
        surveys: stats.totalSurveyQuestions,
        surveysAnswered: stats.attemptedSurveyQuestions,
        picks,
      };
    });
};

/* the colour of a question's share of right answers */
export const shareTone = (percent) =>
  percent >= 70 ? "mint" : percent >= 40 ? "sun" : "coral";

/* How one answer went: the word for it and the colour it wears. */
export const answerStatus = (question, pick) => {
  if (!pick?.answered) return { label: "Skipped", tone: "sk" };
  if (question.survey) return { label: "Survey", tone: "sv" };
  return pick.ok
    ? { label: "Correct", tone: "ok" }
    : { label: "Incorrect", tone: "no" };
};
