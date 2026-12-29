import { ref } from "vue";

/* The small things the reports pages share: how a figure is coloured, how a date is written, which
   row is being read. */

export const accuracyTone = (percent) =>
  percent >= 60 ? "green" : percent >= 40 ? "sun" : "coral";

/* a room's six digits as people read them out: 123 456 */
export const roomCode = (code) => String(code).replace(/(\d{3})(?=\d)/, "$1 ");

export const reportDay = (value) => {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return null;
  return {
    day: date.toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }),
    time: date.toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
    }),
  };
};

/* The row being read has its bar lifted on the stage: the row under the pointer or with the
   keyboard's focus; on a touch screen, the row the list has been scrolled to. Rows carry
   `data-sheet`, their place in the list. `tell` passes the place on (-1: none). */
export const useDeskRow = (listRef, tell) => {
  const current = ref(-1);
  const touch =
    import.meta.client && window.matchMedia("(hover: none)").matches;
  const set = (k) => {
    if (k === current.value) return;
    current.value = k;
    tell(k);
  };
  const rowOf = (event) => {
    const row = event.target.closest?.("[data-sheet]");
    return row ? Number(row.dataset.sheet) : -1;
  };
  const follow = () => {
    const list = listRef.value;
    if (!touch || !list) return;
    const rows = [...list.querySelectorAll("[data-sheet]")];
    if (!rows.length) return;
    const far =
        list.scrollTop / Math.max(1, list.scrollHeight - list.clientHeight),
      y = list.scrollTop + far * list.clientHeight;
    let best = 0;
    rows.forEach((row, k) => {
      if (row.offsetTop <= y) best = k;
    });
    set(best);
  };
  return {
    current,
    set,
    /* a new list: nothing is being read yet */
    reset: () => {
      current.value = -1;
      follow();
    },
    listeners: {
      pointerover: (event) => {
        const k = rowOf(event);
        if (event.pointerType !== "touch" && k >= 0) set(k);
      },
      pointerleave: (event) => {
        if (event.pointerType !== "touch") set(-1);
      },
      focusin: (event) => {
        const k = rowOf(event);
        if (k >= 0) set(k);
      },
      scroll: follow,
    },
  };
};
