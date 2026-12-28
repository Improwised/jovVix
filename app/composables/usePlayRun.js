import { avatarColorFor } from "@/lib/stage/avatar";

/* What a live game remembers from one question to the next, on this screen only: how each
   question went for this player, their score, rank and streak, and where everyone on the rank
   board stood before, so the board can show who climbed and by how much. The question and the
   score screens come and go; this stays for the whole game. */
const fresh = (id) => ({
  id,
  marks: [],
  score: 0,
  rank: 0,
  streak: 0,
  gain: 0,
  total: 0,
  before: {},
  rows: [],
  seen: 0,
});

export const usePlayRun = (id) => {
  const run = useState("play-run", () => fresh(""));
  if (id && run.value.id !== String(id)) run.value = fresh(String(id));

  /* One score message, taken in once: returns the rank board's rows, each with where that
     player stood before this question. A player we have not seen before has no "before", so
     their row shows no gain and no move instead of an invented one. */
  const takeScore = ({ no, rankList, total, me, mark }) => {
    const r = run.value;
    if (Number(no) === r.seen) return r.rows;
    const first = !Object.keys(r.before).length;
    const rows = (rankList || []).map((user) => {
      const was = r.before[user.username],
        score = Number(user.score) || 0,
        rank = Number(user.rank) || 0;
      return {
        key: user.username,
        name: user.firstname || "Player",
        color: avatarColorFor(user.firstname || user.username),
        rank,
        score,
        prev: was ? was.score : first ? 0 : score,
        prevRank: was ? was.rank : rank,
        gain: was ? score - was.score : first ? score : 0,
        streak: Number(user.streak_count) || 0,
        you: !!me && user.username === me,
      };
    });
    const before = {};
    rows.forEach((row) => {
      before[row.key] = { score: row.score, rank: row.rank };
    });
    const mine = rows.find((row) => row.you);
    r.before = { ...r.before, ...before };
    r.rows = rows;
    r.total = Number(total) || rows.length;
    r.seen = Number(no) || 0;
    if (mine) {
      r.gain = mine.gain;
      r.score = mine.score;
      r.rank = mine.rank;
      r.streak = mine.streak;
    }
    if (mark && Number(no) > 0) r.marks[Number(no) - 1] = mark;
    return rows;
  };

  return { run, takeScore };
};
