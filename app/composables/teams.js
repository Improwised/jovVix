// Team numbers from the API are 1-based positions in this list (max 8, as in the database).
const TEAMS = [
  { name: "Red", bg: "bg-red-300" },
  { name: "Blue", bg: "bg-blue-300" },
  { name: "Green", bg: "bg-green-300" },
  { name: "Yellow", bg: "bg-yellow-300" },
  { name: "Purple", bg: "bg-purple-300" },
  { name: "Orange", bg: "bg-orange-300" },
  { name: "Pink", bg: "bg-pink-300" },
  { name: "Teal", bg: "bg-teal-300" },
];

export const teamInfo = (team) => TEAMS[team - 1];

// Totals final scoreboard rows per team, ranked like the API's live totals (dense rank).
export function rankTeams(rows) {
  const totals = {};
  for (const { team, score, firstname } of rows) {
    if (!team) continue;
    totals[team] ??= { team, score: 0, members: [] };
    totals[team].score += score;
    totals[team].members.push(firstname);
  }
  const teams = Object.values(totals).sort((a, b) => b.score - a.score);
  let rank = 0;
  return teams.map((team, i) => {
    if (team.score !== teams[i - 1]?.score) rank++;
    return { ...team, rank, players: team.members.length };
  });
}
