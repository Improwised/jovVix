/* Demo content the 3D stage draws into its own textures (the quiz wheel, the lobby QR).
   Category colours use only the --jv-* palette. */
export const stageData = {
  /* category tiles use only the --jv-* palette */
  catColor: {
    Entertainment: "#ff6b6b",
    "General Knowledge": "#fde047",
    "Health & Fitness": "#d1fae5",
    "History Geography": "#d97b4f",
    "Lifestyle Personality": "#f8a1a3",
    Nature: "#43b581",
    Science: "#e4dff4",
    "Sports Gaming": "#fdf2a5",
    "Food & Travel": "#d4b524",
    "Technology Internet": "#8a7bb8",
    Other: "#f1f5f9",
  },
  quizzes: [
    {
      title: "Mythology & Fine Arts",
      cat: "General Knowledge",
      mono: "MF",
      n: 10,
    },
    { title: "TMKOC", cat: "Entertainment", mono: "TM", n: 10 },
    { title: "Bollywood Mixed", cat: "Entertainment", mono: "BM", n: 12 },
    {
      title: "Indian Premier League",
      cat: "Sports Gaming",
      mono: "IPL",
      n: 10,
    },
    {
      title: "World Literature Master",
      cat: "General Knowledge",
      mono: "WL",
      n: 15,
    },
    { title: "Web Series", cat: "Entertainment", mono: "WS", n: 10 },
    { title: "Current Affairs", cat: "General Knowledge", mono: "CA", n: 10 },
    {
      title: "Recent Reels Trend",
      cat: "Lifestyle Personality",
      mono: "RR",
      n: 8,
    },
    { title: "Indian Cricket", cat: "Sports Gaming", mono: "IC", n: 10 },
    {
      title: "Current Affairs Business",
      cat: "General Knowledge",
      mono: "CB",
      n: 10,
    },
    {
      title: "Ultimate Technology Quiz",
      cat: "Technology Internet",
      mono: "UT",
      n: 12,
    },
    {
      title: "Emerging Technologies Challenge",
      cat: "Technology Internet",
      mono: "ET",
      n: 10,
    },
    {
      title: "Software & Operating Systems",
      cat: "Technology Internet",
      mono: "OS",
      n: 10,
    },
    {
      title: "Social Media & Internet Culture",
      cat: "Lifestyle Personality",
      mono: "SM",
      n: 10,
    },
  ],
  /* Decorative QR pattern for the prototype. The real app renders a scannable code with qrcode.vue. */
  drawQR: function (x, size, pad) {
    var n = 25,
      cell = (size - pad * 2) / n,
      s = 7;
    function rnd() {
      s = (s * 16807) % 2147483647;
      return s / 2147483647;
    }
    function finder(cx, cy) {
      x.fillStyle = "#2d2d2d";
      x.fillRect(pad + cx * cell, pad + cy * cell, cell * 7, cell * 7);
      x.fillStyle = "#fff";
      x.fillRect(
        pad + (cx + 1) * cell,
        pad + (cy + 1) * cell,
        cell * 5,
        cell * 5
      );
      x.fillStyle = "#2d2d2d";
      x.fillRect(
        pad + (cx + 2) * cell,
        pad + (cy + 2) * cell,
        cell * 3,
        cell * 3
      );
    }
    x.fillStyle = "#2d2d2d";
    for (var r = 0; r < n; r++)
      for (var c = 0; c < n; c++) {
        var inF =
          (r < 8 && c < 8) || (r < 8 && c > n - 9) || (r > n - 9 && c < 8);
        if (!inF && rnd() > 0.52)
          x.fillRect(pad + c * cell, pad + r * cell, cell + 0.5, cell + 0.5);
      }
    finder(0, 0);
    finder(n - 7, 0);
    finder(0, n - 7);
  },
};
