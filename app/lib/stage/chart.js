import { TONE, toneOf } from "./tones";

/* The reports on the stage: one bar chart (v32, its numbers unchanged).
   Every quiz that was hosted is one paper bar: its height and colour are the share of right
   answers, its date is on the step below it. The winner stands with the cup on the bar of the
   report being read, and hops along as the list scrolls.
     chart   the reports list, and (`pack`) the quizzes of a room or the sessions of a combined report
     recap   the questions of one quiz as blocks, on the analysis page

   The pages speak to it through `ask(name, value)`; the scene calls `tick` and `aim`.
   `kit` is what the scene lends: three.js, the camera and the helpers every set is built with. */

/* What makes the report pages one place. `false` is v32 exactly.
   v32: the chart is there the moment its page is, and gone the moment it is not; and the camera takes
   as long to follow the list's bar up the page as it does to cross the room (2.4), so for about a
   second the list covers the bars.
   Joined: the bars come up out of the floor and go back into it, as the room's camera travels; and
   once the camera has arrived it keeps up with the list (14). Where the camera stands and looks is
   v32's either way. See spec.md. */
export const LINKED = true;
const TRAVEL = 2.4, // v32's pace, everywhere on the stage
  KEEP_UP = 14,
  RISE = 0.45, // seconds
  SINK = 0.3;

/* How steeply the camera looks down on the stage and its bars, in radians (23 degrees). The
   prototype (v29) looks almost along the floor, 7 to 19 degrees: 0 brings that back. */
const LOOK_DOWN = 0.3;
/* How far the stage steps back once the list has been scrolled: 1 is as far again as it stands. Only
   a little, or empty space opens round it; 0 keeps it still. */
const STEP_BACK = 0.08;
const EYE_MIN = 0.3; // the lowest the eye goes over the floor

export function createChart(kit) {
  const { T, scene, cam, std, rbox, rboxE, edge, tex, plane, rr } = kit;
  const { C, INK, DISP, inkMat, damp, smooth, clamp, RM } = kit;
  const V3 = T.Vector3;
  const narrow = () => window.innerWidth / window.innerHeight < 0.95;
  const pen = (texture) => texture.userData.c.getContext("2d");
  const blank = (w, h) => tex(w, h, () => {});
  const put = (parent, ...children) => {
    parent.add(...children);
    return parent;
  };

  const root = new T.Group();
  root.visible = false;
  scene.add(root);

  /* ---------- the chart ---------- */
  const STEP = 1.22, // from one bar to the next
    BAR = 0.94,
    P0 = 0.46, // the step the bars stand on
    HM = 3.3, // a bar of 100%
    LOW = 0.62, // a bar of 0%, or with nothing to show
    POOL = 20;
  const heightOf = (percent) => LOW + (percent / 100) * (HM - LOW);
  const chart = new T.Group();
  chart.position.set(0, 0, 1.6);
  root.add(chart);
  const box = new T.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  /* A block with the soft corners and the ink edge of the ones on the home page: the same shape, the
     same corner. `size` makes it wider or taller by moving its halves apart, so the corners keep
     their roundness. It stands on y = 0. */
  const soft = (w, h, d, r, material) => {
    const parts = [
      [rbox(w - 0.14, h - 0.14, d - 0.14, r), material],
      [rbox(w - 0.04, h - 0.04, d - 0.04, r + 0.05), inkMat],
    ].map(([geometry, m]) => {
      geometry.translate(0, h / 2, 0);
      const mesh = new T.Mesh(geometry, m);
      mesh.frustumCulled = false;
      return { mesh, at: geometry.attributes.position, was: null };
    });
    parts.forEach((part) => (part.was = part.at.array.slice()));
    let W = w,
      H = h;
    return {
      m: parts[0].mesh,
      e: parts[1].mesh,
      size: (width, height, grow = 1) => {
        const tall = Math.max(h, height);
        if (Math.abs(width - W) + Math.abs(tall - H) > 0.0005) {
          W = width;
          H = tall;
          parts.forEach(({ at, was }) => {
            for (let i = 0; i < at.count; i++) {
              const x = was[i * 3],
                y = was[i * 3 + 1];
              at.setXY(
                i,
                x + (Math.sign(x) * (W - w)) / 2,
                y > h / 2 ? y + H - h : y
              );
            }
            at.needsUpdate = true;
          });
        }
        parts.forEach(({ mesh }) =>
          mesh.scale.set(grow, Math.min(1, height / h), grow)
        );
      },
    };
  };
  const step = soft(3, P0, 1.72, 0.1, std(C.panel));
  step.m.castShadow = step.m.receiveShadow = true;
  chart.add(step.m, step.e);

  /* one label: a texture, and the face it is drawn on */
  const label = (w, h, W, H) => {
    const map = blank(w, h),
      face = plane(W, H, map);
    face.renderOrder = 6;
    return { map, face };
  };
  const bars = Array.from({ length: POOL }, () => {
    const g = new T.Group(),
      shape = soft(BAR, LOW, BAR, 0.24, std(C.sun)),
      { m, e } = shape,
      value = label(200, 112, 0.8, 0.448),
      day = label(220, 90, 1.14, 0.466),
      count = label(220, 70, 0.82, 0.261);
    m.castShadow = true;
    m.position.y = e.position.y = P0;
    day.face.position.set(0, P0 / 2 - 0.02, 0.87);
    put(g, m, e, value.face, day.face, count.face);
    g.visible = false;
    chart.add(g);
    return {
      g,
      m,
      shape,
      value,
      day,
      count,
      i: -1,
      key: "",
      h: 0,
      ht: 0,
      hot: 0,
      wait: 0,
      dip: 0,
      top: P0,
    };
  });
  const write = ({ map }, text, size, color = INK) => {
    const x = pen(map),
      { width: w, height: h } = map.userData.c;
    x.clearRect(0, 0, w, h);
    x.fillStyle = color;
    x.textAlign = "center";
    x.textBaseline = "middle";
    let z = size;
    do {
      x.font = `800 ${z}px ${DISP}`;
      z -= 2;
    } while (x.measureText(text).width > w - 8 && z > 16);
    x.fillText(text, w / 2, h / 2 + 3);
    map.needsUpdate = true;
  };

  /* ---------- the player with the cup ---------- */
  const winner = new T.Group(),
    body = new T.Group(),
    skin = new T.Mesh(
      new T.SphereGeometry(0.4, 28, 20),
      std(0xffffff, { clearcoat: 0.5, roughness: 0.5 })
    );
  skin.castShadow = true;
  body.add(skin, edge(new T.SphereGeometry(0.44, 28, 20)));
  body.position.y = 0.42;
  winner.add(body);
  winner.visible = false;
  chart.add(winner);
  const eyes = [-1, 1].map(() => {
    const eye = new T.Mesh(
      new T.SphereGeometry(0.06, 10, 10),
      new T.MeshBasicMaterial({ color: C.ink })
    );
    body.add(eye);
    return eye;
  });
  const cup = new T.Group();
  {
    const outline = [
        [0, 0],
        [0.42, 0],
        [0.42, 0.08],
        [0.12, 0.16],
        [0.1, 0.5],
        [0.5, 0.95],
        [0.56, 1.4],
        [0.5, 1.4],
        [0.44, 1.0],
        [0, 0.62],
      ],
      turned = (points) =>
        new T.LatheGeometry(
          points.map(([x, y]) => new T.Vector2(x, y)),
          28
        );
    cup.add(
      new T.Mesh(
        turned(outline),
        std(C.sun, {
          side: T.DoubleSide,
          metalness: 0.55,
          roughness: 0.22,
          envMapIntensity: 1.1,
        })
      ),
      new T.Mesh(
        turned(outline.slice(0, 7).map(([x, y]) => [x + (x ? 0.07 : 0), y])),
        inkMat
      )
    );
    cup.scale.setScalar(0.42);
    cup.position.y = 0.42;
    body.add(cup);
  }

  /* ---------- the question blocks of the recap ---------- */
  const blocks = [];
  const addBlock = () => {
    const g = new T.Group(),
      m = new T.Mesh(box, std(C.sun)),
      e = new T.Mesh(box, inkMat),
      no = { map: blank(128, 128) },
      share = { map: blank(192, 96) };
    no.face = plane(1, 1, no.map);
    share.face = plane(1, 0.5, share.map);
    no.face.renderOrder = share.face.renderOrder = 8;
    m.castShadow = true;
    put(g, m, e, no.face, share.face);
    g.visible = false;
    root.add(g);
    const block = { g, m, e, no, share, h: 0, ht: 0, hot: 0, x: 0, w: 1 };
    block.full = LOW;
    blocks.push(block);
  };
  const flags = [
    ["Hardest", TONE.coral],
    ["Easiest", TONE.green],
  ].map(([text, color]) => {
    const g = new T.Group(),
      pole = new T.Mesh(
        new T.CylinderGeometry(0.045, 0.045, 1.5, 8),
        new T.MeshBasicMaterial({ color: C.ink })
      ),
      cloth = plane(
        1.7,
        0.56,
        tex(408, 134, (x) => {
          x.fillStyle = color;
          rr(x, 5, 5, 398, 124, 26);
          x.fill();
          x.lineWidth = 9;
          x.strokeStyle = INK;
          x.stroke();
          x.fillStyle = INK;
          x.font = `800 58px ${DISP}`;
          x.textAlign = "center";
          x.textBaseline = "middle";
          x.fillText(text, 204, 71);
        })
      );
    pole.position.y = 0.75;
    cloth.position.set(0, 1.45, 0.06);
    put(g, pole, cloth);
    g.visible = false;
    root.add(g);
    return { g, pole, q: -1 };
  });

  /* ---------- the slab over the blocks: the result, or the question being pointed at ---------- */
  const SW = 7.6,
    SH = 1.72,
    slab = new T.Group(),
    slabMap = blank(1520, 344),
    slabAt = { y: 9, s: 1 };
  {
    const face = plane(SW, SH, slabMap);
    face.position.z = 0.265;
    put(
      slab,
      new T.Mesh(rbox(SW, SH, 0.34, 0.26), std(C.panel)),
      rboxE(SW, SH, 0.34, 0.26),
      face
    );
    slab.visible = false;
    scene.add(slab); // it hangs in the air: the floor does not take it
  }
  let slabKey = "",
    slabNext = null,
    spin = 0;
  const say = (pill, text) => {
    const key = `${pill}|${text}`;
    if (key === slabKey) return;
    slabKey = key;
    slabNext = [pill, text];
    if (RM) paintSlab();
    else if (spin < 0.5) spin = 1;
  };
  function paintSlab() {
    if (!slabNext) return;
    const [pill, text] = slabNext,
      x = pen(slabMap);
    slabNext = null;
    x.clearRect(0, 0, 1520, 344);
    x.textAlign = "center";
    x.textBaseline = "middle";
    let f = 36;
    do {
      x.font = `700 ${f}px ${DISP}`;
      f--;
    } while (x.measureText(pill).width > 1300);
    const w = x.measureText(pill).width + 64;
    x.fillStyle = TONE.sun;
    rr(x, 760 - w / 2, 32, w, 70, 35);
    x.fill();
    x.lineWidth = 5;
    x.strokeStyle = INK;
    x.stroke();
    x.fillStyle = INK;
    x.fillText(pill, 760, 69);
    let z = 84,
      lines;
    const fits = () => {
      x.font = `800 ${z}px ${DISP}`;
      if (x.measureText(text).width <= 1400) {
        lines = [text];
        return true;
      }
      if (z > 66) return false;
      lines = [];
      let line = "";
      text.split(" ").forEach((word) => {
        const longer = line ? `${line} ${word}` : word;
        if (line && x.measureText(longer).width > 1400) {
          lines.push(line);
          line = word;
        } else line = longer;
      });
      lines.push(line);
      return lines.length * z * 1.12 < 226 || z <= 20;
    };
    while (!fits()) z -= 2;
    lines.forEach((line, i) =>
      x.fillText(
        line,
        760,
        (lines.length > 2 ? 224 : 216) + (i - (lines.length - 1) / 2) * z * 1.12
      )
    );
    slabMap.needsUpdate = true;
  }

  /* ---------- what is shown ---------- */
  let st = null,
    cur = -1, // the bar the winner stands on
    pointed = -1, // the bar under the pointer
    asked = -1, // the question under the pointer
    f = 0, // the first bar in view, on its way to `goal()`
    moved = null, // where the arrows took the chart
    lift = 0, // how far the recap has been scrolled away
    top = 6,
    wide = 8,
    hop = 1,
    land = 0,
    people = 0,
    up = LINKED && !RM ? 0 : 1, // how far out of the floor everything stands
    queued = null, // what comes up once it is in there
    queuedFocus = null,
    place = "", // the page it is for
    leaving = false, // the next page has taken over: it goes back into the floor
    arrived = false, // the camera is where `aim` asked for
    held = 0; // seconds left in which the camera keeps up with the page
  let back = 0; // how much of that step is taken, 0 to 1
  const inset = { top: 96, bottom: 140, left: 0, right: 0 },
    from = new V3(),
    to = new V3();
  const charted = () => !!st && st.mode === "chart";
  const recapped = () => !!st && st.mode === "recap";
  const count = () => (charted() ? st.list.length : 0);
  /* the most bars in view at once: more would make their dates too small to read, so the rest is
     reached with the arrows */
  const room = () => {
    if (charted() && st.pack) return 7;
    return narrow() ? 5 : 10;
  };
  const shown = () => Math.min(count(), room());
  const xOf = (i) => (i - f - (shown() - 1) / 2) * STEP;
  const last = () => Math.max(0, count() - room());
  const goal = () =>
    clamp(moved ?? Math.round(cur - (room() - 1) / 2), 0, last());

  const fill = (b, i) => {
    const d = st.list[i];
    b.i = i;
    if (b.key === d.key && b.sig === d.sig) return;
    if (b.key !== d.key) {
      b.h = 0;
      b.wait = RM ? 0 : 0.03 * clamp(i - f, 0, 16);
    }
    b.key = d.key;
    b.sig = d.sig;
    const none = d.value == null,
      color = d.off ? "#efe9da" : none ? TONE.lav : toneOf(d.value);
    b.ht = none ? LOW : heightOf(d.value);
    b.m.material.color.set(color);
    b.m.material.emissive.set(color);
    write(b.value, none ? d.label || "–" : `${d.value}%`, 66);
    write(b.day, d.day, 44, "#555");
    b.counted = !!d.count;
    if (d.count) write(b.count, d.count, 58);
  };

  const drawBlocks = () => {
    const nr = narrow(),
      n = st.questions.length,
      per = (nr ? 6.4 : 17.5) / n,
      w = Math.min(1.34, per * 0.84),
      gap = Math.min(per, 1.6),
      graded = st.questions.filter((q) => !q.survey),
      ends = graded.length > 1,
      hardest =
        ends && graded.reduce((a, b) => (b.percent < a.percent ? b : a)),
      easiest =
        ends && graded.reduce((a, b) => (b.percent > a.percent ? b : a));
    top = nr ? 7.7 : 5.9;
    wide = gap * n + 0.4;
    while (blocks.length < n) addBlock();
    blocks.forEach((b, i) => {
      b.ht = i < n ? 1 : 0;
      if (i >= n) return;
      const q = st.questions[i],
        color = q.survey ? TONE.lav : toneOf(q.percent);
      b.x = (i - (n - 1) / 2) * gap;
      b.w = w;
      b.full = q.survey ? 0.7 : 0.55 + q.percent * (nr ? 0.058 : 0.039);
      b.m.material.color.set(color);
      b.m.material.emissive.set(color);
      let x = pen(b.no.map);
      x.clearRect(0, 0, 128, 128);
      x.fillStyle = INK;
      x.textAlign = "center";
      x.textBaseline = "middle";
      x.font = `800 ${i > 8 ? 74 : 92}px ${DISP}`;
      x.fillText(String(i + 1), 64, 70);
      b.no.map.needsUpdate = true;
      x = pen(b.share.map);
      x.clearRect(0, 0, 192, 96);
      x.fillStyle = "#fff";
      rr(x, 5, 7, 182, 82, 28);
      x.fill();
      x.lineWidth = 7;
      x.strokeStyle = INK;
      x.stroke();
      x.fillStyle = INK;
      x.font = `800 ${q.survey ? 42 : 52}px ${DISP}`;
      x.textAlign = "center";
      x.textBaseline = "middle";
      x.fillText(q.survey ? "Vote" : `${q.percent}%`, 96, 52);
      b.share.map.needsUpdate = true;
    });
    const same = !ends || hardest.percent === easiest.percent;
    flags[0].q = same ? -1 : st.questions.indexOf(hardest);
    flags[1].q = same ? -1 : st.questions.indexOf(easiest);
  };
  const caption = () => {
    const q = st.questions[asked];
    if (q) say(q.pill, q.text);
    else say(st.pill, st.title);
  };

  /* the reader is on report i: the winner hops to its bar */
  const focus = ({ i, color, players }) => {
    if (queued) queuedFocus = { i, color, players };
    if (!charted() || leaving || !st.list[i]) return;
    const d = st.list[i];
    people = players ?? d.players ?? 0;
    skin.material.color.set(color || d.color || "#ffffff");
    cup.visible = !!(color || d.color);
    if (i === cur) return;
    cur = i;
    moved = null;
    from.copy(winner.position);
    hop = RM ? 1 : 0;
  };
  const set = (next) => {
    /* the page is waiting for its figures: what was there goes into the floor meanwhile */
    if (LINKED && !RM && st && up > 0) {
      if (!next || leaving || st.mode !== next.mode) {
        leaving = true;
        queued = next;
        queuedFocus = null;
        return;
      }
    }
    leaving = false;
    arrived = false;
    const was = st?.mode;
    st = next;
    lift = 0;
    asked = pointed = -1;
    chart.visible = charted();
    if (!st) return;
    if (charted()) {
      bars.forEach((b) => {
        b.i = -1;
        if (was !== "chart") b.key = "";
      });
      cur = -1;
      moved = null;
      if (count()) focus({ i: clamp(st.cur || 0, 0, count() - 1) });
      if (was !== "chart") f = goal();
      blocks.forEach((b) => (b.ht = 0));
    } else {
      drawBlocks();
      caption();
    }
  };

  /* ---------- pointing ---------- */
  const v = new V3(),
    v2 = new V3();
  const over = (px, py, x, y0, y1, z, width) => {
    const w = window.innerWidth,
      h = window.innerHeight;
    v.set(x, y0, z).project(cam);
    v2.set(x, y1, z).project(cam);
    const X = ((v.x + 1) / 2) * w,
      foot = ((1 - v.y) / 2) * h,
      head = ((1 - v2.y) / 2) * h,
      unit = Math.abs(foot - head) / Math.max(0.1, y1 - y0);
    return (
      Math.abs(px - X) < (width / 2) * unit && py < foot + 6 && py > head - 10
    );
  };
  /* which bar or question is at a point of the window; -1: none */
  const at = ([px, py]) => {
    if (leaving) return -1;
    if (recapped())
      return st.questions.findIndex((_, i) =>
        over(
          px,
          py,
          blocks[i].x,
          0,
          Math.max(3, blocks[i].full + 0.8),
          1.8,
          wide / st.questions.length
        )
      );
    if (!charted()) return -1;
    const hit = bars.find(
      (b) =>
        b.g.visible &&
        b.i >= 0 &&
        over(
          px,
          py,
          b.g.position.x,
          0,
          P0 + Math.max(1.6, b.h) + (b.i === cur ? 1.2 : 0.1),
          chart.position.z + 0.5,
          STEP
        )
    );
    return hit ? hit.i : -1;
  };

  /* ---------- the camera: exactly far enough back to fill what the page leaves free ---------- */
  const shot = new T.PerspectiveCamera(45, 1, 0.1, 500);
  const keptP = new V3(),
    keptL = new V3();
  let kept = false;
  const aim = (tp, tl) => {
    /* the page before is still going into the floor: its bars in the next page's space would send
       the camera somewhere neither page wants it */
    if (leaving && kept) {
      tp.copy(keptP);
      tl.copy(keptL);
      return;
    }
    look(tp, tl);
    keptP.copy(tp);
    keptL.copy(tl);
    kept = true;
  };
  const look = (tp, tl) => {
    const w = window.innerWidth,
      h = window.innerHeight,
      freeH = (h - inset.top - inset.bottom) / h;
    if (recapped()) {
      const fh = Math.max(0.2, freeH),
        fw = Math.max(0.2, (w - inset.right - inset.left) / w),
        full = top + 2.15,
        cy = full / 2 - 0.1,
        cz = 1.4,
        el = 0.16,
        dist = Math.max(
          (full + 0.5) / (fh * 0.95 * 0.828),
          (wide + 0.9) / (fw * 0.96 * 0.828 * (w / h)),
          9
        ),
        upp = (0.828 * dist) / h,
        dy = ((inset.top - inset.bottom) / 2) * upp,
        dx = ((inset.right - inset.left) / 2) * upp;
      tl.set(dx, cy + dy, cz);
      tp.set(dx, cy + dy + Math.sin(el) * dist, cz + Math.cos(el) * dist);
      return;
    }
    const pack = charted() && st.pack,
      n = Math.max(pack ? 3 : 5, shown()),
      half = (n * STEP) / 2 + (pack ? 0.75 : 0.35),
      corners = [
        [-half, 0, 2.5],
        [half, 0, 2.5],
        [-half, P0 + HM, 1.1],
        [half, P0 + HM, 1.1],
        [0, P0 + HM + 1.6, 1.6],
      ],
      tilt = Math.max(LOOK_DOWN, 0.13 + 0.2 * smooth((freeH - 0.3) / 0.3)),
      x0 = (inset.left / w) * 2 - 1,
      x1 = 1 - (inset.right / w) * 2,
      y1 = 1 - (inset.top / h) * 2,
      y0 = (inset.bottom / h) * 2 - 1;
    let X = 0,
      Y = 2,
      Q = 16,
      el = tilt;
    shot.aspect = w / h;
    shot.updateProjectionMatrix();
    for (let k = 0; k < 14; k++) {
      /* never from under the floor: the edge of the stage would hide the foot of the bars */
      el = Math.max(tilt, Math.asin(clamp((EYE_MIN - Y) / Q, -1, 0.9)));
      shot.position.set(X, Y + Math.sin(el) * Q, 1.6 + Math.cos(el) * Q);
      shot.lookAt(X, Y, 1.6);
      shot.updateMatrixWorld();
      let a = 9,
        b = -9,
        c = 9,
        d = -9;
      corners.forEach((p) => {
        v.set(...p).project(shot);
        a = Math.min(a, v.x);
        b = Math.max(b, v.x);
        c = Math.min(c, v.y);
        d = Math.max(d, v.y);
      });
      X += ((a + b) / 2 - (x0 + x1) / 2) * Q * 0.4142 * (w / h);
      Y += ((c + d) / 2 - (y0 + y1) / 2) * Q * 0.4142;
      Q *= 1 + (Math.max((b - a) / (x1 - x0), (d - c) / (y1 - y0)) - 1) * 0.85;
      Q = clamp(Q, 6, 90);
    }
    if (!RM) Q *= 1 + STEP_BACK * smooth(back);
    tl.set(X, Y, 1.6);
    tp.set(X, Y + Math.sin(el) * Q, 1.6 + Math.cos(el) * Q);
  };

  /* ---------- every frame ---------- */
  const clear = () => {
    st = null;
    cur = asked = -1;
    slabKey = "";
    bars.forEach((b) => {
      b.key = "";
      b.i = -1;
      b.h = 0;
      b.g.visible = false;
    });
    blocks.forEach((b) => (b.h = b.ht = 0));
  };
  const tickBars = (dt) => {
    f = RM ? goal() : damp(f, goal(), 6, dt);
    const n = count(),
      s = shown(),
      a = Math.max(0, Math.floor(f)),
      z = Math.min(n - 1, Math.ceil(f + s - 1));
    bars.forEach((b) => {
      if (b.i < a || b.i > z) b.i = -1;
    });
    for (let i = a; i <= z; i++) fill(bars[i % POOL], i);
    const W = Math.max(1, s) * STEP + 0.36;
    step.size(W, P0);
    step.m.visible = step.e.visible = n > 0;
    bars.forEach((b) => {
      b.g.visible = b.i >= 0;
      if (b.i < 0) return;
      const x = xOf(b.i),
        out = Math.max(0, Math.abs(x) - ((s - 1) / 2) * STEP) / STEP,
        vis = clamp(1 - out * 1.6, 0, 1);
      b.g.visible = vis > 0.04;
      b.g.position.x = x;
      b.hot = damp(b.hot, b.i === cur ? 1 : b.i === pointed ? 0.6 : 0, 12, dt);
      b.dip = damp(b.dip, 0, 7, dt);
      if (b.wait > 0) b.wait -= dt;
      else b.h = RM ? b.ht : damp(b.h, b.ht, 7, dt);
      const h = Math.max(0.02, b.h * vis - b.dip),
        grow = 1 + b.hot * 0.09,
        front = (BAR * grow) / 2 + 0.07;
      b.top = P0 + h;
      b.shape.size(BAR, h, grow);
      b.m.material.emissiveIntensity = b.hot * 0.16;
      b.value.face.position.set(0, P0 + h - 0.36, front);
      b.value.face.visible = h > 0.6;
      b.day.face.visible = vis > 0.7;
      b.count.face.position.set(0, P0 + 0.26, front);
      b.count.face.visible = b.counted && h > 1.1;
    });
  };
  const tickWinner = (dt, t) => {
    const under = bars.find((b) => b.i >= 0 && b.i === cur);
    winner.visible =
      !!under && Math.abs(under.g.position.x) < (shown() / 2) * STEP;
    if (under) {
      to.set(under.g.position.x, under.top, 0);
      if (hop < 1) {
        const far = Math.abs(to.x - from.x);
        hop = Math.min(1, hop + dt / (0.34 + Math.min(0.3, far * 0.04)));
        winner.position.lerpVectors(from, to, hop * hop * (3 - 2 * hop));
        winner.position.y =
          from.y +
          (to.y - from.y) * hop +
          Math.sin(hop * Math.PI) * (0.75 + Math.min(0.6, far * 0.06));
        body.scale.set(0.94, 1.08, 0.94);
        if (hop >= 1) {
          land = 1;
          under.dip = 0.1;
        }
      } else {
        winner.position.copy(to);
        land = damp(land, 0, 9, dt);
        const q = 1 - land * 0.24 + (RM ? 0 : Math.sin(t * 2.6) * 0.014);
        body.scale.set(2 - q, q, 2 - q);
      }
    }
    const gx = clamp(-winner.position.x * 0.02, -0.5, 0.5),
      gy = 0.06,
      gz = Math.sqrt(1 - gx * gx),
      blink = !RM && Math.sin(t * 0.9) > 0.985 ? 0.15 : 1;
    eyes.forEach((eye, j) => {
      const side = j ? 0.14 : -0.14;
      eye.position.set(
        gx * 0.4 + gz * side,
        0.06 + gy * 0.36,
        gz * 0.4 - gx * side
      );
      eye.scale.y = blink;
    });
  };
  const tickBlocks = (dt) => {
    const rec = recapped(),
      down = rec ? 1 - smooth(lift) : 1;
    blocks.forEach((b, i) => {
      b.h = RM
        ? b.ht
        : damp(b.h, b.ht, 4.2 + (i % 3) * 0.3 - Math.min(2, i * 0.05), dt);
      b.g.visible = b.h > 0.01 && down > 0.01;
      if (!b.g.visible) return;
      b.hot = damp(b.hot, rec && asked === i ? 1 : 0, 12, dt);
      const h = Math.max(0.02, b.full * b.h * down),
        w = b.w * (1 + b.hot * 0.1),
        d = Math.min(1.1, w),
        size = Math.min(1.06, w * 1.06);
      b.g.position.set(b.x, 0.05, 1.2 + b.hot * 0.35);
      b.m.scale.set(w, h, d);
      b.e.scale.set(w + 0.11, h + 0.07, d + 0.11);
      b.e.position.y = -0.02;
      b.m.material.emissiveIntensity = b.hot * 0.18;
      b.no.face.scale.setScalar(Math.min(0.62, w * 0.74));
      b.no.face.position.set(0, Math.min(h * 0.5, 0.42), d / 2 + 0.075);
      b.no.face.visible = h > 0.35;
      b.share.face.scale.setScalar(size);
      b.share.face.position.set(0, h + 0.1 + size * 0.27, 0.1);
      b.share.face.visible = b.h > 0.6 && down > 0.7 && w > 0.3;
    });
    return down;
  };
  const tickFlags = (t, down) =>
    flags.forEach(({ g, pole, q }, i) => {
      const b = blocks[q];
      g.visible = recapped() && !!b && b.h > 0.8 && down > 0.8;
      if (!g.visible) return;
      const beside = blocks
        .filter((o) => o.ht && Math.abs(o.x - b.x) < 1.5)
        .reduce((most, o) => Math.max(most, o.full), 0);
      const size = narrow() ? 0.62 : 0.86,
        y = Math.max(b.full, beside - 0.35) + 0.62 + b.w * 0.3,
        /* a tall block in the middle: its flag stays under the slab, not on its words */
        under =
          Math.abs(b.x) < (SW / 2) * slabAt.s + 0.9 * size
            ? top + 1.05 - (SH / 2) * slabAt.s - 0.12 - 1.73 * size
            : 99;
      g.position.set(b.x, Math.min(y, under), 0.7);
      g.scale.setScalar(size);
      const more = Math.max(0, (g.position.y - b.full - 0.05) / g.scale.x);
      pole.scale.y = (1.5 + more) / 1.5;
      pole.position.y = 0.75 - more / 2;
      g.rotation.z = RM ? 0 : Math.sin(t * 1.6 + i) * 0.035;
    });
  const tickSlab = (dt, t) => {
    if (!recapped()) return;
    if (spin > 0) {
      const was = spin;
      spin = Math.max(0, spin - dt * 2.8);
      if (was > 0.5 && spin <= 0.5) paintSlab();
    }
    slabAt.y = damp(slabAt.y, top + 1.05 + smooth(lift) * 9, RM ? 60 : 5, dt);
    slabAt.s = damp(
      slabAt.s,
      inset.right || narrow() ? Math.min(1, (wide + 0.6) / SW) : 1,
      6,
      dt
    );
    slab.position.set(0, slabAt.y + (RM ? 0 : Math.sin(t * 1.1) * 0.05), 0.2);
    slab.scale.setScalar(slabAt.s);
    slab.rotation.x = (spin > 0.5 ? 1 - spin : -spin) * Math.PI;
  };
  /* `on`: the page in front is one of its own */
  const tick = (dt, t, on) => {
    if (LINKED && !RM) {
      const stay = on && !!st && !leaving;
      up = clamp(up + (stay ? dt / RISE : -dt / SINK), 0, 1);
      if (held > 0) held -= dt;
    } else up = on ? 1 : 0;
    if (up === 0) {
      arrived = false;
      held = 0;
      if (!on) kept = false;
    }
    if (up === 0 && st && (!on || leaving)) {
      clear();
      leaving = false;
      if (queued) {
        const next = queued,
          at = queuedFocus;
        queued = queuedFocus = null;
        set(next);
        if (at) focus(at);
      }
    }
    root.visible = slab.visible = false;
    if (!st || up === 0) return;
    root.visible = true;
    slab.visible = recapped();
    const e = smooth(up);
    root.scale.y = Math.max(0.001, e);
    if (charted()) {
      tickBars(dt);
      tickWinner(dt, t);
      /* the floor flattens the bars, not the player on them */
      winner.scale.set(e, e / root.scale.y, e);
    }
    const down = tickBlocks(dt);
    tickFlags(t, down);
    tickSlab(dt, t);
    slab.position.y += (1 - e) * 5;
  };
  /* how fast the camera follows. `away`: how far it still is from where `aim` wants it */
  const pace = (away) => {
    if (away < 0.6 && !leaving) arrived = true;
    return LINKED && arrived && held > 0 ? KEEP_UP : TRAVEL;
  };

  const asks = {
    show: set,
    focus,
    /* another page is in front: what the last one showed goes into the floor */
    place: (name) => {
      if (name === place) return;
      place = name;
      back = 0;
      queued = queuedFocus = null;
      arrived = false;
      held = 0;
      if (LINKED && !RM && st && up > 0) leaving = true;
    },
    inset: (value) => {
      if (Object.keys(value).some((side) => value[side] !== inset[side]))
        held = 0.8;
      Object.assign(inset, value);
    },
    hover: (i) => {
      if (recapped()) {
        if (i === asked) return;
        asked = i;
        caption();
      } else pointed = i;
    },
    at,
    /* more bars than fit: how many are off each end, and moving along by most of a screenful */
    more: () => ({
      left: Math.round(goal()),
      right: Math.round(last() - goal()),
    }),
    page: (way) => {
      moved = clamp(goal() + way * (room() - 2), 0, last());
    },
    back: (u) => {
      back = clamp(u, 0, 1);
    },
    lift: (u) => {
      lift = clamp(u, 0, 1);
    },
  };
  return {
    ask: (name, value) => asks[name](value),
    tick,
    aim,
    pace,
    recap: () =>
      leaving ? place === "analysis" || queued?.mode === "recap" : recapped(),
    /* the seats behind the chart: one for everyone who played the report being read */
    seats: () => (charted() && st.list[cur] ? people : 0),
  };
}
