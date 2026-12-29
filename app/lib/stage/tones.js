/* How a share of right answers is coloured, on the stage and on the pages alike. */
export const TONE = {
  green: "#43b581",
  sun: "#fde047",
  coral: "#ff6b6b",
  /* nothing to grade: a survey, or nobody has played yet */
  lav: "#e4dff4",
};
export const toneOf = (percent) =>
  percent == null
    ? TONE.lav
    : TONE[percent >= 60 ? "green" : percent >= 40 ? "sun" : "coral"];
