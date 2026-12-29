/* The letter wall behind sign in and sign up.
   A studio wall of square blocks, seen straight on. Every block has two faces and turns over to
   show the other one, so the wall writes its words the way a letter board does: a wave of turning
   blocks starts where the person pressed and leaves the next words behind it. The blocks share a
   grid with the page's card (the page measures it, see `fit`), so the card stands in the wall
   instead of floating over a picture.

   `kit` is what the scene lends: three.js, the camera and the helpers every set is built with. */
export const WALL_COLS = 7;
/* rows of blocks more than the page needs, above and below, for when the wall glides */
const SPARE = 3;

/* A word as blocks: one letter each when it fits. A longer word, or a script whose letters join,
   is painted across the whole row instead (null). */
export function lettersOf(word) {
  if (/[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}]/u.test(word))
    return null;
  const all = globalThis.Intl?.Segmenter
    ? [...new Intl.Segmenter().segment(word)].map((s) => s.segment)
    : Array.from(word);
  return all.length <= WALL_COLS ? all : null;
}

/* The block a row starts at. Above the card (`mid`) every row stands in the middle; letters live on
   whole blocks, so a row of two, four or six is half a block to the left. A row can `hold` its place
   while somebody types in it: it starts where a word of five does, until it needs the space. */
export const startOf = (row, mid) => {
  if (!mid) return 0;
  const n = lettersOf(row.text.trim().toLocaleUpperCase())?.length ?? WALL_COLS;
  return Math.floor((WALL_COLS - (row.hold ? (n > 5 ? 7 : 5) : n)) / 2);
};

export function createWall(kit) {
  const { T, scene, cam, C, INK, DISP, RM, clamp } = kit;
  /* where the wall hangs, see `hang`; the middle of the window is there when the page is at its top */
  const MID = new T.Vector3(0, 24, -20),
    AT = new T.Vector3(),
    UP = new T.Vector3(0, 1, 0),
    FACE = 0.16,
    TURN = 0.62,
    QUICK = 0.36,
    SPREAD = 0.055,
    CELL = 256,
    MAX = 1400;
  const TONES = {
    paper: { tints: [0xf0ebd8, 0xebe5cf, 0xf4f0e1], back: 0xb9ae90 },
    sun: { tints: [0xfde047, 0xfada3c, 0xfde352], back: 0xc9a512 },
  };
  const FILLS = { white: C.panel, sun: C.sun, coral: C.coral };

  const g = new T.Group();
  g.visible = false;
  scene.add(g);

  /* half a block, cut square like board: two of them back to back are one block */
  const half = (() => {
    const w = 0.478,
      r = 0.03,
      s = new T.Shape();
    s.moveTo(-w + r, -w);
    s.lineTo(w - r, -w);
    s.quadraticCurveTo(w, -w, w, -w + r);
    s.lineTo(w, w - r);
    s.quadraticCurveTo(w, w, w - r, w);
    s.lineTo(-w + r, w);
    s.quadraticCurveTo(-w, w, -w, w - r);
    s.lineTo(-w, -w + r);
    s.quadraticCurveTo(-w, -w, -w + r, -w);
    return new T.ExtrudeGeometry(s, {
      depth: 0.136,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 2,
      curveSegments: 3,
    }).translate(0, 0, 0.012);
  })();
  const matte = () =>
    new T.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 1,
      envMapIntensity: 0.3,
      fog: false,
    });
  const slabs = [0, 1].map((k) => {
    const m = new T.InstancedMesh(
      k ? half.clone().rotateX(Math.PI) : half,
      matte(),
      MAX
    );
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
    m.count = 0;
    m.setColorAt(0, new T.Color());
    g.add(m);
    return m;
  });
  const back = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.MeshStandardMaterial({
      color: TONES.paper.back,
      roughness: 1,
      fog: false,
    })
  );
  back.position.z = -0.62;
  back.receiveShadow = true;
  g.add(back);
  /* seen on the way in and out only: the ink frame, and the two poles the board hangs on */
  const bars = Array.from({ length: 6 }, () => {
    const m = new T.Mesh(
      new T.BoxGeometry(1, 1, 1),
      new T.MeshStandardMaterial({ color: INK, roughness: 1, fog: false })
    );
    g.add(m);
    return m;
  });

  /* ---------- letters ---------- */
  const face = new T.PlaneGeometry(0.97, 0.97);
  const cache = new Map();
  const picture = (draw) => {
    const c = document.createElement("canvas");
    c.width = c.height = CELL;
    draw(c.getContext("2d"));
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  const letter = (ch) => {
    if (!cache.has(ch))
      cache.set(
        ch,
        picture((x) => {
          x.fillStyle = INK;
          x.textAlign = "center";
          x.font = `800 204px ${DISP}`;
          /* capitals are all one height, in the middle of the block; a W is pressed together a
             little instead of being set smaller than its neighbours */
          const m = x.measureText("H"),
            wide = x.measureText(ch).width;
          x.translate(CELL / 2, CELL / 2 + m.actualBoundingBoxAscent / 2);
          x.scale(Math.min(1, 232 / wide), 1);
          x.fillText(ch, 0, 0);
        })
      );
    return cache.get(ch);
  };
  /* one block's share of a word painted across the row; it belongs to that block alone */
  const slice = (word, i) =>
    picture((x) => {
      const room = WALL_COLS * CELL;
      x.fillStyle = INK;
      x.textAlign = "center";
      x.font = `800 190px ${DISP}`;
      const size = Math.min(
        190,
        (190 * (room - 90)) / x.measureText(word).width
      );
      x.font = `800 ${size}px ${DISP}`;
      const m = x.measureText("H");
      x.fillText(
        word,
        room / 2 - i * CELL,
        CELL / 2 + m.actualBoundingBoxAscent / 2
      );
    });

  /* ---------- the grid ---------- */
  /* `left`, `top`, `tile` in window pixels: the corner of the card, and the size of a block */
  let grid = null,
    tone = "paper",
    said = null,
    from = null,
    clock = 0,
    dirty = true,
    ripple = null,
    moved = false,
    /* a page opened here: its words are simply there. Coming from another page they are written
       when the camera is nearly in front of the wall, and wait in `held` until then. */
    fresh = true,
    far = false,
    held = null,
    /* the first words of a page that is loaded or refreshed come with a wave */
    intro = false,
    /* how far the wall still has to glide to its new place, in window pixels */
    slip = 0;
  const tiles = new Map();
  const seed = (c, r) => {
    const x = Math.sin(c * 127.1 + r * 311.7) * 43758.5453;
    return x - Math.floor(x);
  };
  const plain = (c, r) => ({
    key: tone,
    color: TONES[tone].tints[Math.floor(seed(c, r) * 3)],
  });
  const wear = (tile, k, look) => {
    tile.sides[k] = look;
    let p = tile.plates[k];
    if (p && p.userData.own) p.material.map.dispose();
    if (!look.text) {
      if (p) p.visible = false;
      return;
    }
    if (!p) {
      p = new T.Mesh(
        face,
        new T.MeshBasicMaterial({
          transparent: true,
          depthWrite: false,
          fog: false,
        })
      );
      p.matrixAutoUpdate = false;
      tile.plates[k] = p;
      g.add(p);
    }
    p.userData.own = look.at != null;
    p.material.map = p.userData.own
      ? slice(look.text, look.at)
      : letter(look.text);
    p.material.needsUpdate = true;
    p.visible = true;
  };
  const shed = (tile) =>
    tile.plates.forEach((p) => {
      if (!p) return;
      if (p.userData.own) p.material.map.dispose();
      p.material.dispose();
      g.remove(p);
    });
  function lay() {
    const { left, top, tile } = grid,
      W = window.innerWidth,
      H = Math.max(window.innerHeight, grid.height || 0),
      c0 = Math.floor(-left / tile) - 1,
      c1 = Math.ceil((W - left) / tile) + 1,
      r0 = Math.floor(-top / tile) - 1 - SPARE,
      r1 = Math.ceil((H - top) / tile) + 1 + SPARE;
    for (const [id, one] of tiles)
      if (one.c < c0 || one.c >= c1 || one.r < r0 || one.r >= r1) {
        shed(one);
        tiles.delete(id);
      }
    for (let r = r0; r < r1; r++)
      for (let c = c0; c < c1; c++) {
        const id = c + "," + r;
        if (tiles.has(id) || tiles.size >= MAX) continue;
        const one = {
          c,
          r,
          up: 0,
          turn: 0,
          start: -1,
          moving: false,
          time: TURN,
          rest: (seed(c + 9, r - 4) - 0.5) * 0.15,
          sides: [null, null],
          plates: [null, null],
          want: null,
        };
        wear(one, 0, plain(c, r));
        wear(one, 1, plain(c, r));
        tiles.set(id, one);
      }
    back.scale.set(c1 - c0, r1 - r0, 1);
    back.position.x = (c0 + c1) / 2;
    back.position.y = -(r0 + r1) / 2;
    const w = c1 - c0,
      h = r1 - r0,
      x = back.position.x,
      y = back.position.y;
    [
      [x, y + h / 2 + 0.2, w + 0.8, 0.4],
      [x, y - h / 2 - 0.2, w + 0.8, 0.4],
      [x - w / 2 - 0.2, y, 0.4, h],
      [x + w / 2 + 0.2, y, 0.4, h],
      [x - w * 0.3, y + h / 2 + 20, 0.22, 40],
      [x + w * 0.3, y + h / 2 + 20, 0.22, 40],
    ].forEach(([bx, by, bw, bh], i) => {
      bars[i].position.set(bx, by, -0.2);
      bars[i].scale.set(bw, bh, i < 4 ? 0.9 : 0.22);
    });
    dirty = true;
  }
  /* what every block should show for the words now on the wall */
  const wanted = () => {
    const out = new Map();
    if (!said || !grid) return out;
    said.rows.forEach((row, i) => {
      const word = row.text.trim().toLocaleUpperCase(),
        parts = lettersOf(word),
        color = FILLS[row.fill],
        n = parts ? parts.length : WALL_COLS,
        at = grid.col + startOf(row, grid.mid);
      for (let k = 0; k < n; k++) {
        const text = parts ? parts[k] : word;
        out.set(at + k + "," + (grid.row + i), {
          key: `${tone}|${row.fill}|${text}|${parts ? "" : k}`,
          color: color ?? plain(at + k, grid.row + i).color,
          text,
          at: parts ? null : k,
        });
      }
    });
    return out;
  };
  /* `wave`: every block turns, from `from` outwards. Without it only what changed turns. */
  function write(wave) {
    if (!grid) return;
    const next = wanted(),
      o = from || { x: -0.5, y: grid.row + 1 };
    let reach = 1;
    if (wave)
      tiles.forEach((one) => {
        reach = Math.max(
          reach,
          Math.hypot(one.c + 0.5 - o.x, one.r + 0.5 - o.y)
        );
      });
    /* the whole wave is over in about a second, however large the wall is */
    const step = Math.min(SPREAD, 0.62 / reach);
    let nth = 0;
    tiles.forEach((one, id) => {
      const look = next.get(id) || plain(one.c, one.r),
        now = one.want || one.sides[one.moving ? 1 - one.up : one.up];
      if (!wave && now.key === look.key) return;
      if (RM || fresh) {
        wear(one, one.up, look);
        wear(one, 1 - one.up, { key: "", color: look.color });
        one.want = null;
        return;
      }
      one.want = look;
      if (!one.moving) one.time = wave ? TURN : QUICK;
      if (one.start < 0)
        one.start =
          clock +
          (wave
            ? Math.hypot(one.c + 0.5 - o.x, one.r + 0.5 - o.y) * step
            : nth++ * 0.03);
    });
    back.material.color.set(TONES[tone].back);
    from = null;
    fresh = false;
    dirty = true;
  }

  const toGrid = ([x, y]) => ({
    x: (x - grid.left) / grid.tile,
    y: (y - grid.top) / grid.tile,
  });
  const COMMANDS = {
    /* { left, top, tile, height, col, row, mid }: a corner of the grid, the first block of the
       words, and whether they stand in the middle */
    fit(o) {
      const shifted =
        !grid ||
        grid.tile !== o.tile ||
        grid.col !== o.col ||
        grid.row !== o.row ||
        grid.mid !== o.mid;
      /* another page wants the wall higher or lower: it glides there */
      const base = o.top + window.scrollY;
      if (
        grid &&
        said &&
        !far &&
        !RM &&
        grid.tile === o.tile &&
        grid.W === window.innerWidth &&
        grid.H === window.innerHeight &&
        Math.abs(base - grid.base) > 1
      )
        slip = clamp(slip + grid.top - o.top, -SPARE * o.tile, SPARE * o.tile);
      const again =
        shifted ||
        Math.abs(grid.laidLeft - o.left) > 0.5 * o.tile ||
        grid.height !== o.height ||
        grid.W !== window.innerWidth ||
        grid.H !== window.innerHeight;
      const kept = grid && !again ? grid.laidTop : o.top;
      grid = {
        ...o,
        base,
        W: window.innerWidth,
        H: window.innerHeight,
        laidLeft: again ? o.left : grid.laidLeft,
        laidTop: kept,
      };
      if (again || Math.abs(o.top - kept) > 0.5 * o.tile) {
        grid.laidTop = o.top;
        lay();
      }
      /* the words follow the grid on the next frame, unless the page says new ones first */
      if (shifted) moved = true;
    },
    /* a page that is loaded or refreshed: the blocks come up blank in its colour, and its words
       then arrive with a wave */
    blank(t) {
      if (said || !fresh) return;
      fresh = false;
      intro = true;
      tone = TONES[t] ? t : "paper";
      back.material.color.set(TONES[tone].back);
      tiles.forEach(shed);
      tiles.clear();
      if (grid) lay();
    },
    /* where the next wave starts, in window pixels */
    from(p) {
      from = p && grid ? toGrid(p) : null;
    },
    /* { rows: [{ text, fill }], tone }: a new page, or a refusal, comes as a wave */
    say(o) {
      if (far) {
        held = o;
        return;
      }
      const wave = intro || tone !== o.tone || (!!said && said.id !== o.id);
      intro = false;
      said = o;
      tone = TONES[o.tone] ? o.tone : "paper";
      moved = false;
      write(wave);
    },
    /* the form was sent: the wall gives way under the button and springs back */
    press(p) {
      if (grid && !RM) ripple = { ...toGrid(p), t: 0 };
    },
  };
  const ask = (cmd, value) => COMMANDS[cmd] && COMMANDS[cmd](value);

  /* ---------- the way in and out ---------- */
  /* A big board hung above and behind the stage, square to the way the camera looks and just out
     of its picture. So the way to it is always the same short one: up and forward. `pos` and
     `look` are the camera of the page on the other side. `carry` are points that keep their place
     in front of the wall: when it is all there is to see, it can be hung over another set and
     nobody sees it. */
  const spin = new T.Quaternion(),
    off = new T.Vector3();
  const place = () => {
    /* the middle of the window in blocks, counted from the corner of the grid */
    off.set(
      (window.innerWidth / 2 - grid.left) / grid.tile,
      -(window.innerHeight / 2 - grid.top) / grid.tile,
      0
    );
    AT.copy(MID).sub(off.applyQuaternion(spin));
    g.position.copy(AT);
    g.quaternion.copy(spin);
  };
  const span = () => window.innerHeight / grid.tile;
  const reachOf = () =>
    span() / (2 * Math.tan((cam.fov * Math.PI) / 360)) + FACE;
  function hang(pos, look, carry) {
    if (!grid) return;
    carry?.forEach((v) => g.worldToLocal(v));
    const dx = look.x - pos.x,
      dz = look.z - pos.z,
      flat = Math.hypot(dx, dz),
      fx = flat > 0.01 ? dx / flat : 0,
      fz = flat > 0.01 ? dz / flat : -1,
      d = reachOf(),
      R = d + (d > 14 ? 4 : 8),
      top = clamp(
        Math.atan2(look.y - pos.y, flat) + (cam.fov * Math.PI) / 360,
        0,
        1.1
      ),
      below =
        Math.max(window.innerHeight, grid.height || 0) / grid.tile + SPARE;
    MID.set(
      pos.x + fx * R,
      Math.max(9, pos.y + R * Math.tan(top)) + below - span() / 2 + 2.6,
      pos.z + fz * R
    );
    spin.setFromAxisAngle(UP, Math.atan2(-fx, -fz));
    place();
    g.updateMatrixWorld(true);
    carry?.forEach((v) => g.localToWorld(v));
  }
  /* coming from another page: a blank ivory wall is standing there */
  const arrive = (pos, look) => {
    if (!g.visible) {
      /* the page may have said its words already */
      held = said;
      tiles.forEach(shed);
      tiles.clear();
      said = null;
      tone = "paper";
      back.material.color.set(TONES.paper.back);
      if (grid) lay();
    }
    fresh = false;
    far = true;
    hang(pos, look);
  };
  const near = () => {
    if (!far) return;
    far = false;
    if (held) COMMANDS.say(held);
    held = null;
  };
  /* the words turn away while the camera leaves */
  const leave = (pos, look, carry) => {
    if (carry) hang(pos, look, carry);
    said = held = null;
    far = false;
    write(false);
  };
  /* The camera that holds the grid exactly on the card, also while the page scrolls. */
  const aim = (tp, tl) => {
    if (!grid) {
      tl.copy(MID);
      return tp.set(0, 0, 12).applyQuaternion(spin).add(MID);
    }
    if (AT.lengthSq() === 0) place();
    tl.set(
      (window.innerWidth / 2 - grid.left) / grid.tile,
      -(window.innerHeight / 2 - grid.top - slip) / grid.tile,
      0
    )
      .applyQuaternion(spin)
      .add(AT);
    return tp.set(0, 0, reachOf()).applyQuaternion(spin).add(tl);
  };
  /* low light from the upper left, so the blocks throw their shadow like the cards do */
  const light = (v) => v.set(-11, 13, 12).applyQuaternion(spin);

  /* ---------- frame ---------- */
  const m4 = new T.Matrix4(),
    e = new T.Euler(),
    q = new T.Quaternion(),
    p = new T.Vector3(),
    one1 = new T.Vector3(1, 1, 1),
    flat = [0, 1].map((k) => {
      const m = new T.Matrix4();
      if (k) m.makeRotationX(Math.PI);
      return m.multiply(new T.Matrix4().makeTranslation(0, 0, FACE + 0.004));
    }),
    tint = new T.Color();
  /* turns past flat by a few degrees and settles, like a real board */
  const settle = (u) => {
    const v = u - 1;
    return 1 + 2.1 * v * v * v + 1.1 * v * v;
  };
  function draw() {
    let i = 0;
    tiles.forEach((one) => {
      const turning = one.moving,
        u = turning ? clamp((clock - one.start) / one.time, 0, 1) : 0;
      let z =
        (one.sides[one.up].text ? 0 : one.rest) +
        (one.sides[one.up].text ? 0.12 : 0);
      if (turning) z += Math.sin(u * Math.PI) * 0.34;
      if (ripple) {
        const d =
            Math.hypot(one.c + 0.5 - ripple.x, one.r + 0.5 - ripple.y) -
            ripple.t * 13,
          fall = Math.max(0, 1 - ripple.t / 0.95);
        z -= Math.exp(-d * d * 0.55) * 0.4 * fall;
      }
      e.set(-(one.turn + (turning ? settle(u) * Math.PI : 0)), 0, 0);
      p.set(one.c + 0.5, -(one.r + 0.5), z);
      m4.compose(p, q.setFromEuler(e), one1);
      slabs.forEach((s, k) => {
        s.setMatrixAt(i, m4);
        s.setColorAt(i, tint.set(one.sides[k].color));
        const plate = one.plates[k];
        if (plate && plate.visible) plate.matrix.multiplyMatrices(m4, flat[k]);
      });
      i++;
    });
    slabs.forEach((s) => {
      s.count = i;
      s.instanceMatrix.needsUpdate = true;
      s.instanceColor.needsUpdate = true;
    });
  }
  function tick(dt, on) {
    g.visible = on;
    if (!on) return;
    clock += dt;
    if (moved && said) write(false);
    moved = false;
    let busy = dirty;
    if (slip) {
      slip *= Math.exp(-11 * dt);
      if (Math.abs(slip) < 0.2) slip = 0;
    }
    if (ripple) {
      busy = true;
      ripple.t += dt;
      if (ripple.t > 0.95) ripple = null;
    }
    tiles.forEach((one) => {
      if (one.start < 0 || clock < one.start) return;
      busy = true;
      /* the far side is dressed at the moment the block starts to turn */
      if (!one.moving) {
        if (one.want) wear(one, 1 - one.up, one.want);
        one.want = null;
        one.moving = true;
      }
      if (clock - one.start < one.time) return;
      one.up = 1 - one.up;
      one.turn = one.up * Math.PI;
      one.moving = false;
      /* something else was asked for while it was turning: it turns again */
      one.start = one.want ? clock : -1;
      /* no colour of the last page is left in the seams */
      wear(one, 1 - one.up, { key: "", color: one.sides[one.up].color });
    });
    if (busy) draw();
    dirty = false;
  }
  const dispose = () => {
    cache.forEach((t) => t.dispose());
    slabs.forEach((s) => s.dispose());
  };
  return { ask, aim, arrive, near, leave, light, tick, dispose };
}
