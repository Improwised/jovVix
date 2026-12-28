/* The colours a player's clay ball can wear on the stage, and the one a name gets.
   The colour comes from the name, so a player keeps it as the room's list changes. */
export const AVATAR_COLORS = [
  "#ff6b6b",
  "#fde047",
  "#cdecd8",
  "#e4dff4",
  "#f8a1a3",
  "#43b581",
  "#8a7bb8",
  "#d97b4f",
];

export const avatarColorFor = (name) => {
  let hash = 0;
  for (const char of String(name || "")) {
    hash = (hash * 31 + char.codePointAt(0)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
};
