// The analysis API sends the question type as a number (Survey = 2).
export const isReportSurvey = (quiz) => Number(quiz.type) === 2;

// The type names the question editor uses.
const typeLabels = { 1: "Multiple Choice", 2: "Survey", 3: "Multiple answer" };
export const reportTypeLabel = (quiz) => typeLabels[Number(quiz.type)] || "";

// A multiple answer (type 3) pick is correct only when it equals the correct
// options; otherwise any correct pick counts (a survey's are all options).
export const isReportPickCorrect = (quiz, keys) => {
  const correct = new Set(quiz.correct_answer.map(Number));
  return Number(quiz.type) === 3
    ? keys.length === correct.size && keys.every((k) => correct.has(k))
    : keys.some((k) => correct.has(k));
};

// Turn the API's { player: [keys] } into { key: [players] }, so a player is
// listed under every option they picked. answersByPlayer keeps each player's
// picks for the question detail.
export const groupReportAnswers = (quiz) => {
  const byOption = {};
  const answersByPlayer = {};
  let skipped = 0;
  let right = 0;
  const players = Object.entries(quiz.selected_answers || {});
  for (const [player, answer] of players) {
    const keys = [...new Set([].concat(answer ?? []).map(Number))];
    if (!keys.length) {
      skipped++;
      continue;
    }
    answersByPlayer[player] = keys;
    keys.forEach((key) => (byOption[key] ||= []).push(player));
    if (isReportPickCorrect(quiz, keys)) right++;
  }
  return {
    ...quiz,
    selected_answers: byOption,
    answersByPlayer,
    userParticipants: players.length,
    skippedParticipants: skipped,
    correctParticipants: right,
    correctPercentage: (right / players.length) * 100,
  };
};

export const correctCountFor = (quiz) => quiz.correctParticipants || 0;

export const incorrectCountFor = (quiz) =>
  Math.max(
    (quiz.userParticipants || 0) -
      (quiz.skippedParticipants || 0) -
      correctCountFor(quiz),
    0
  );

export const reportPdfFileName = (title, date = new Date()) => {
  const slug =
    (title || "quiz")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "quiz";
  return `${slug}-report-${date.toISOString().slice(0, 10)}.pdf`;
};

// Match the report page's jovVix palette (assets/css/main.css) in the PDF.
const colors = {
  canvas: "#fdfbf7",
  white: "#ffffff",
  ink: "#2d2d2d",
  muted: "#555555",
  slate: "#f1f5f9",
  yellow: "#fde047",
  coral: "#ff6b6b",
  green: "#43b581",
  coralText: "#ad3b3d",
  greenText: "#246b4b",
  mint: "#d1fae5",
  border: "#dedbd7",
};

// Keep Latin text searchable. Shape other scripts in the browser because
// jsPDF's built-in fonts cannot render them.
const LATIN1 = /^[\u0000-ÿ]*$/;
const SCALE = 4;
const graphemes = globalThis.Intl?.Segmenter
  ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
  : null;

export const canvasTextRenderer = () => {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext?.("2d");
  if (!ctx) return null;
  const style = getComputedStyle(document.body);
  const body = style.fontFamily || "sans-serif";
  const headings = style.getPropertyValue("--font-headings").trim();
  const font = (size, weight, heading) =>
    `${weight} ${size * SCALE}px ${heading && headings ? headings : body}`;
  const width = (text, size, weight, heading) => {
    ctx.font = font(size, weight, heading);
    return ctx.measureText(text).width / SCALE;
  };
  return {
    hasHeadingFont: Boolean(headings),
    width,
    image(text, size, height, weight, color, heading) {
      canvas.width = Math.max(
        1,
        Math.ceil(width(text, size, weight, heading) * SCALE)
      );
      canvas.height = Math.ceil(height * SCALE);
      ctx.font = font(size, weight, heading);
      ctx.fillStyle = color;
      ctx.textBaseline = "middle";
      ctx.fillText(text, 0, canvas.height / 2);
      return canvas.toDataURL("image/png");
    },
  };
};

const wrapLines = (text, maxWidth, measure) => {
  return String(text)
    .replace(/\r\n?/g, "\n")
    .replace(/\t/g, "    ")
    .split("\n")
    .flatMap((paragraph) => {
      const lines = [];
      let line = "";
      for (const token of paragraph.split(/( +)/)) {
        if (line && measure(line + token) > maxWidth) {
          lines.push(line.trimEnd());
          line = "";
          if (!token.trim()) continue;
        }
        if (measure(token) <= maxWidth) {
          line += token;
          continue;
        }
        const segments = graphemes
          ? Array.from(graphemes.segment(token), ({ segment }) => segment)
          : token;
        for (const segment of segments) {
          if (line && measure(line + segment) > maxWidth) {
            lines.push(line);
            line = "";
          }
          line += segment;
        }
      }
      lines.push(line.trimEnd());
      return lines;
    });
};

// Use the browser to decode and scale report artwork, including SVG and WebP.
async function loadImage(url, maxPixels = 1000) {
  if (!url || typeof Image === "undefined") return null;
  const image = new Image();
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(reject, 4000);
      image.crossOrigin = "anonymous";
      image.onload = () => {
        clearTimeout(timer);
        resolve();
      };
      image.onerror = () => {
        clearTimeout(timer);
        reject();
      };
      image.src = url;
    });
    const scale = Math.min(
      1,
      maxPixels / Math.max(image.naturalWidth, image.naturalHeight)
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    return {
      data: canvas.toDataURL("image/png"),
      width: canvas.width,
      height: canvas.height,
    };
  } catch {
    return null;
  } finally {
    image.onload = image.onerror = null;
  }
}

const block = (height, draw) => ({ height, draw });
const blockHeight = (blocks) =>
  blocks.reduce((total, item) => total + item.height, 0);
const boundedPercent = (value) => Math.max(0, Math.min(value, 100));

// Returns a jsPDF document; the caller saves it.
export async function buildReportPdf({
  title,
  recap,
  questions,
  participants,
  logoUrl,
  textRenderer = canvasTextRenderer(),
}) {
  const [{ jsPDF }, logo] = await Promise.all([
    import("jspdf"),
    loadImage(logoUrl, 360),
  ]);
  const doc = new jsPDF({ unit: "pt", format: "a4", compress: true });
  doc.setProperties({
    title: title ? `${title} - Quiz Analysis` : "Quiz Analysis",
    creator: "jovVix",
  });

  const { width, height } = doc.internal.pageSize;
  const left = 36;
  const right = width - left;
  const cardWidth = right - left;
  const inset = 14;
  const x = left + inset;
  const innerRight = right - inset;
  const innerWidth = innerRight - x;
  const contentTop = 68;
  const bottom = height - 48;
  const sectionHeight = 30;
  const cardGap = 12;
  let y;

  const fill = (color, x, y, w, h) =>
    doc.setFillColor(color).rect(x, y, w, h, "F");
  const bar = (color, x, y, w, h) => {
    if (w > 0) {
      const radius = Math.min(h / 2, w / 2);
      doc.setFillColor(color).roundedRect(x, y, w, h, radius, radius, "F");
    }
  };
  const font = (size, weight, family) => {
    doc.setFont(family, weight);
    doc.setFontSize(size);
  };
  const textWidth = (
    value,
    { size = 11, weight = "normal", family = "helvetica", heading = false } = {}
  ) => {
    font(size, weight, family);
    return textRenderer &&
      (!LATIN1.test(value) || (heading && textRenderer.hasHeadingFont))
      ? textRenderer.width(value, size, weight, heading)
      : doc.getTextWidth(value);
  };
  const text = (value, x, top, style = {}) => {
    const {
      size = 11,
      color = colors.ink,
      weight = "normal",
      family = "helvetica",
      align = "left",
      heading = false,
    } = style;
    value = String(value ?? "");
    if (!value) return;
    if (align !== "left") {
      x -= textWidth(value, style) / (align === "center" ? 2 : 1);
    }
    const latin = LATIN1.test(value);
    const brandedHeading = heading && textRenderer?.hasHeadingFont;
    if (textRenderer && (!latin || brandedHeading)) {
      const lineHeight = size * 1.25;
      doc.addImage(
        textRenderer.image(value, size, lineHeight, weight, color, heading),
        "PNG",
        x,
        top,
        textWidth(value, style),
        lineHeight
      );
      if (!latin) return;
    }
    // A text layer keeps the branded headings searchable.
    font(size, weight, family);
    doc.setTextColor(color).text(value, x, top + size, {
      renderingMode: brandedHeading ? "invisible" : "fill",
    });
  };
  const linesFor = (value, maxWidth, style) =>
    wrapLines(value ?? "", maxWidth, (line) => textWidth(line, style));
  const textBlocks = (value, x, maxWidth, style) =>
    linesFor(value, maxWidth, style).map((line) =>
      block(style.size * 1.45, (top) => text(line, x, top, style))
    );

  const imageSize = (image, maxWidth, maxHeight) => {
    const scale = Math.min(maxWidth / image.width, maxHeight / image.height);
    return { width: image.width * scale, height: image.height * scale };
  };
  const picture = (image, x, top, size) =>
    doc.addImage(
      image.data,
      "PNG",
      x,
      top,
      size.width,
      size.height,
      undefined,
      "FAST"
    );

  const startPage = () => {
    fill(colors.canvas, 0, 0, width, height);
    if (logo) {
      picture(logo, left, 18, imageSize(logo, 90, 34));
    } else {
      text("jovVix", left, 23, { size: 19, weight: "bold" });
    }
    text("Quiz Analysis", right, 27, {
      size: 10,
      color: colors.muted,
      align: "right",
    });
    fill(colors.border, left, 56, cardWidth, 1);
    y = contentTop;
  };
  const newPage = () => {
    doc.addPage();
    startPage();
  };
  const cardFrame = (top, cardHeight, background = colors.white) => {
    const radius = 4;
    doc
      .setLineWidth(0.8)
      .setDrawColor(background === colors.ink ? colors.ink : colors.border)
      .setFillColor(background)
      .roundedRect(left, top, cardWidth, cardHeight, radius, radius, "FD");
  };
  const labelStyle = { size: 8, weight: "bold", color: colors.muted };
  const metric = (
    label,
    value,
    anchor,
    top,
    { color = colors.ink, align = "left" } = {}
  ) => {
    text(label, anchor, top, { ...labelStyle, align });
    text(value, anchor, top + 11, { size: 13, weight: "bold", color, align });
  };

  startPage();
  const titleStyle = { size: 31, heading: true };
  for (const line of textBlocks("Quiz Analysis", left, cardWidth, titleStyle)) {
    line.draw(y);
    y += line.height;
  }
  bar(colors.yellow, left, y, 116, 3);
  y += 12;
  if (title) {
    for (const line of textBlocks(title, left, cardWidth, {
      size: 15,
      weight: "bold",
    })) {
      if (y + line.height > bottom) newPage();
      line.draw(y);
      y += line.height;
    }
    y += 10;
  }

  if (recap) {
    const recapHeight = 112;
    if (y + recapHeight > bottom) newPage();
    cardFrame(y, recapHeight, colors.ink);
    text("GAME RECAP", x, y + 15, { ...labelStyle, color: colors.yellow });
    const message = textBlocks(recap.message, x, 220, {
      size: 19,
      heading: true,
      color: colors.white,
    });
    message.forEach((line, index) => line.draw(y + 32 + index * line.height));

    const statsWidth = 262;
    const statsX = innerRight - statsWidth;
    const accuracy =
      recap.accuracy == null ? null : boundedPercent(recap.accuracy);
    doc
      .setFillColor(colors.white)
      .roundedRect(statsX, y + 10, statsWidth, 92, 5, 5, "F");
    text("Answered correctly", statsX + 12, y + 17, { weight: "bold" });
    text(
      accuracy === null ? "N/A" : `${accuracy.toFixed(0)}%`,
      innerRight - 12,
      y + 14,
      {
        size: 15,
        weight: "bold",
        align: "right",
      }
    );
    bar(colors.slate, statsX + 12, y + 37, statsWidth - 24, 6);
    bar(
      colors.green,
      statsX + 12,
      y + 37,
      ((statsWidth - 24) * (accuracy ?? 0)) / 100,
      6
    );
    metric("QUESTIONS PLAYED", questions.length, statsX + 12, y + 54);
    metric("TOTAL PLAYERS", recap.players, statsX + 104, y + 54);
    metric(
      "AVG. ANSWER TIME",
      `${recap.avgAnswerTime.toFixed(2)} sec`,
      statsX + 174,
      y + 54
    );
    y += recapHeight + 20;
  }

  const drawSection = (label) => {
    text(label, left, y, { size: 17, weight: "bold" });
    fill(colors.border, left, y + 23, cardWidth, 1);
    fill(colors.yellow, left, y + 22, 46, 3);
    y += sectionHeight;
  };

  // Keep a full card together when it fits a fresh page. For longer cards,
  // split only between content blocks and repeat the section/card labels.
  const drawCard = (section, blocks, continuation) => {
    const freshSpace = bottom - contentTop - sectionHeight - inset * 2;
    const totalHeight = blockHeight(blocks);
    const needsHeading = section !== activeSection;
    const minHeight =
      (totalHeight <= freshSpace ? totalHeight : blocks[0].height) + inset * 2;
    if (y + minHeight + (needsHeading ? sectionHeight : 0) > bottom) {
      newPage();
      activeSection = "";
    }
    if (section !== activeSection) {
      drawSection(section);
      activeSection = section;
    }

    let index = 0;
    while (index < blocks.length) {
      const top = y;
      const available = bottom - top - inset * 2;
      let used = 0;
      const slice = [];
      if (index > 0 && continuation) {
        slice.push(continuation);
        used += continuation.height;
      }
      while (
        index < blocks.length &&
        used + blocks[index].height <= available
      ) {
        const item = blocks[index++];
        slice.push(item);
        used += item.height;
      }
      cardFrame(top, used + inset * 2);
      let rowY = top + inset;
      for (const item of slice) {
        item.draw(rowY);
        rowY += item.height;
      }
      y = top + used + inset * 2 + cardGap;
      if (index < blocks.length) {
        newPage();
        drawSection(section);
      }
    }
  };
  let activeSection = "";

  const codeStyle = { size: 9, family: "courier" };
  const bodyStyle = { size: 11 };
  const smallMuted = { size: 9, color: colors.muted };
  const mediaBlocks = (kind, value, image, areaWidth, maxHeight) => {
    if (kind === "image" && value && image) {
      const size = imageSize(image, areaWidth, maxHeight);
      return [
        block(size.height, (top, offset) => picture(image, offset, top, size)),
      ];
    }
    const missingImage = kind === "image" && value;
    const style = missingImage
      ? smallMuted
      : kind === "code"
        ? codeStyle
        : bodyStyle;
    return linesFor(
      missingImage ? "Image unavailable" : value,
      areaWidth,
      style
    ).map((line) =>
      block(style.size * 1.45, (top, offset) => text(line, offset, top, style))
    );
  };

  for (const [index, quiz] of questions.entries()) {
    const options = Object.entries(quiz.options || {});
    const [questionImage, ...optionImages] = await Promise.all([
      loadImage(quiz.question_media === "image" ? quiz.resource : null),
      ...options.map(([, value]) =>
        loadImage(quiz.options_media === "image" ? value : null)
      ),
    ]);

    const questionStyle = { size: 15, weight: "bold" };
    const type = reportTypeLabel(quiz).toUpperCase();
    const questionLabel = (top, suffix = type && ` · ${type}`) =>
      text(`QUESTION ${index + 1}${suffix}`, x, top, {
        ...labelStyle,
        size: 9,
        color: colors.coralText,
      });
    const titleLines = textBlocks(
      quiz.question,
      x,
      innerWidth - 220,
      questionStyle
    );
    const survey = isReportSurvey(quiz);
    const [firstLine, ...rest] = titleLines;
    const blocks = [
      block(38, (top) => {
        questionLabel(top);
        firstLine.draw(top + 13);
        const items = [
          [
            "AVG. TIME",
            `${(Math.abs(quiz.avg_response_time || 0) / 1000).toFixed(2)} sec`,
          ],
          ["CORRECT", survey ? "-" : correctCountFor(quiz), colors.greenText],
          [
            "INCORRECT",
            survey ? "-" : incorrectCountFor(quiz),
            colors.coralText,
          ],
          ["SKIPPED", quiz.skippedParticipants || 0],
        ];
        items.forEach(([label, value, color], i) =>
          metric(label, value, innerRight - (3 - i) * 53, top + 3, {
            color,
            align: "right",
          })
        );
      }),
      ...rest,
    ];

    if (quiz.resource && ["image", "code"].includes(quiz.question_media)) {
      const media = mediaBlocks(
        quiz.question_media,
        quiz.resource,
        questionImage,
        innerWidth - 16,
        148
      );
      const padding = quiz.question_media === "code" ? 2 : 8;
      for (const item of media) {
        blocks.push(
          block(item.height + padding, (top) => {
            fill(colors.canvas, x, top, innerWidth, item.height + padding);
            const offset =
              quiz.question_media === "image" && questionImage
                ? x +
                  (innerWidth -
                    imageSize(questionImage, innerWidth - 16, 148).width) /
                    2
                : x + 8;
            item.draw(top + padding / 2, offset);
          })
        );
      }
    }

    const optionBlocks = options.flatMap(([key, value], i) => {
      const correct = !survey && quiz.correct_answer.includes(Number(key));
      const votes = quiz.selected_answers[key]?.length || 0;
      const label = String.fromCharCode(64 + Number(key));
      const media = mediaBlocks(
        quiz.options_media,
        value,
        optionImages[i],
        innerWidth - 118,
        74
      );
      return media.map((item, j) => {
        const rowHeight = Math.max(item.height + 8, 24);
        return block(rowHeight, (top) => {
          if (correct) {
            fill(colors.mint, x, top, innerWidth, rowHeight);
            fill(colors.green, x, top, 3, rowHeight);
          }
          if (j === 0) {
            text(`${label}.`, x + 9, top + 5, {
              weight: "bold",
              color: colors.coralText,
            });
          }
          item.draw(top + 4, x + 29);
          if (j === 0) {
            text(
              correct ? `Correct | ${votes}` : votes,
              innerRight - 8,
              top + 5,
              { ...smallMuted, align: "right" }
            );
          }
          if (j === media.length - 1 && i < options.length - 1) {
            fill(colors.border, x, top + rowHeight - 0.5, innerWidth, 0.5);
          }
        });
      });
    });
    if (optionBlocks.length) {
      const [firstOption, ...otherOptions] = optionBlocks;
      blocks.push(
        block(firstOption.height + 20, (top) => {
          text("OPTIONS", x + 9, top + 5, labelStyle);
          text("PLAYERS", innerRight - 8, top + 5, {
            ...labelStyle,
            align: "right",
          });
          firstOption.draw(top + 20);
        }),
        ...otherOptions
      );
    }
    drawCard(
      "Questions",
      blocks,
      block(19, (top) => questionLabel(top, " (CONTINUED)"))
    );
  }

  for (const player of participants) {
    const {
      name,
      rank,
      score,
      correct,
      incorrect,
      skipped,
      totalSurveyQuestions,
      attemptedSurveyQuestions,
    } = player;
    const gradedTotal = correct + incorrect + skipped;
    const correctShare = gradedTotal ? correct / gradedTotal : 0;
    const answeredShare = gradedTotal ? (correct + incorrect) / gradedTotal : 0;
    const accuracy = gradedTotal
      ? `${Number((correctShare * 100).toFixed(2))}%`
      : "N/A";
    const nameStyle = { size: 16, weight: "bold" };
    const [firstLine, ...rest] = textBlocks(
      name,
      x,
      innerWidth - 201,
      nameStyle
    );

    drawCard("Participants", [
      block(32, (top) => {
        firstLine.draw(top + 2);
        metric("RANK", rank, innerRight - 135, top, { align: "center" });
        metric("ACCURACY", accuracy, innerRight - 78, top, {
          align: "center",
        });
        metric("SCORE", score, innerRight - 18, top, { align: "center" });
      }),
      ...rest,
      block(27, (top) => {
        bar(colors.border, x, top, innerWidth, 6);
        bar(colors.coral, x, top, innerWidth * answeredShare, 6);
        bar(colors.green, x, top, innerWidth * correctShare, 6);
        const counts = [
          [`Correct: ${correct}`, colors.greenText],
          [`Incorrect: ${incorrect}`, colors.coralText],
          [`Skipped: ${skipped}`, colors.muted],
        ];
        if (totalSurveyQuestions) {
          counts.push([
            `Surveys: ${attemptedSurveyQuestions} / ${totalSurveyQuestions}`,
            colors.muted,
          ]);
        }
        counts.forEach(([label, color], index) =>
          text(
            label,
            x + (innerWidth * (index + 0.5)) / counts.length,
            top + 13,
            {
              ...smallMuted,
              weight: "bold",
              color,
              align: "center",
            }
          )
        );
      }),
    ]);
  }
  if (!participants.length) {
    drawCard("Participants", [
      block(16, (top) =>
        text("No participant results available.", x, top, bodyStyle)
      ),
    ]);
  }

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    fill(colors.border, left, height - 34, cardWidth, 1);
    text(`Page ${page} of ${pages}`, right, height - 27, {
      ...smallMuted,
      align: "right",
    });
  }
  return doc;
}
