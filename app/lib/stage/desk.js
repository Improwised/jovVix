/* The records desk (v24, numbers unchanged).
   A report is a document: when a show ends its report is printed and filed. So the reports pages
   are not on the stage but at the desk backstage where the studio keeps its records: a file box
   with one sheet for each report on the page (one folder for each room), a lamp that turns to
   whatever is being read, and a calendar with the date the list starts from. In front of the box
   is the reading mat, where a room's folder is opened and where the sessions of one quiz are
   gathered into a combined report.

   `kit` is what the scene lends: three.js, the camera and the helpers every set is built with. */
export function createDesk(kit) {
  const { T, scene, renderer, cam, lamp, C, INK, DISP, RM } = kit;
  const { clamp, smooth, damp, tex, rr, rbox, rboxE, edge, plane, glow } = kit;
  const { std, flat, platform, inkMat, shadowMat, poolTex, coneAlpha } = kit;
  const { cones } = kit;
  const V3 = T.Vector3;

  /* where the desk stands, the height of its top, the box and the mat on it, a sheet, a folder */
  const DKX = -36,
    DKZ = -66,
    DKY = 2.3,
    BOXX = 0,
    BOXZ = -1.5,
    MATX = 0,
    MATZ = 2.65,
    DKC = -0.15,
    DKCZ = 0.85,
    SW = 2.7,
    SH = 1.95,
    FW = 2.9,
    FH = 2.0;

  renderer.localClippingEnabled = true;
  const deskG = new T.Group();
  deskG.position.set(DKX, 0, DKZ);
  deskG.visible = false;
  scene.add(deskG);
  const plat = platform(DKX - 0.15, DKZ + 0.85, 7.8);
  plat.visible = false;
  [
    [-4.2, -4.4, 3.2],
    [4.9, -4.6, 3.0],
  ].forEach(([x, z, r]) =>
    plat.add(
      flat(
        new T.CircleGeometry(r, 48),
        new T.MeshBasicMaterial({
          map: poolTex,
          transparent: true,
          opacity: 0.9,
          depthWrite: false,
        }),
        DKX + x,
        0.05,
        DKZ + z,
        5
      )
    )
  );

  /* a sheet going down into the box is cut off at the floor of the box */
  const clip = new T.Plane(new V3(0, 1, 0), -(DKY + 0.1));
  const paper = (color, clipped, o) =>
    new T.MeshBasicMaterial(
      Object.assign({ color, clippingPlanes: clipped ? [clip] : null }, o || {})
    );
  /* a sheet's face is a small copy of the report it opens: the yellow strip, the ring, three
     figures, the rows */
  const sheetTex = tex(512, 370, (x, w, h) => {
    x.fillStyle = "#fff";
    x.fillRect(0, 0, w, h);
    x.fillStyle = "#fde047";
    x.fillRect(0, 0, w, 58);
    x.fillStyle = INK;
    x.fillRect(0, 58, w, 5);
    rr(x, 26, 18, 168, 22, 11);
    x.fillStyle = INK;
    x.fill();
    x.lineWidth = 5;
    x.strokeStyle = INK;
    for (let i = 0; i < 3; i++) {
      rr(x, 26 + i * 112, 92, 96, 62, 12);
      x.stroke();
    }
    x.lineWidth = 13;
    x.strokeStyle = "#e6dfc8";
    x.beginPath();
    x.arc(432, 123, 34, 0, 6.2832);
    x.stroke();
    x.strokeStyle = INK;
    x.beginPath();
    x.arc(432, 123, 34, -1.5708, 2.3);
    x.stroke();
    x.fillStyle = "#d6cfb8";
    for (let i = 0; i < 4; i++) {
      rr(x, 26, 190 + i * 42, 460 - (i % 2) * 96, 14, 7);
      x.fill();
    }
  });
  const inkClipped = paper(C.ink, true, { side: T.BackSide }),
    paperClipped = paper(0xffffff, true),
    paperFree = paper(0xffffff, false),
    inkSolid = paper(C.ink, false),
    faceClipped = paper(0xffffff, true, { map: sheetTex }),
    faceFree = paper(0xffffff, false, { map: sheetTex });
  const hullOf = (w, h, d) => new T.BoxGeometry(w + 0.09, h + 0.09, d + 0.09);
  const sheetGeo = new T.BoxGeometry(SW, SH, 0.04).translate(0, SH / 2, 0),
    sheetHull = new T.BoxGeometry(SW + 0.09, SH + 0.09, 0.075).translate(
      0,
      SH / 2,
      0
    ),
    tabGeo = new T.BoxGeometry(0.66, 0.34, 0.052).translate(0, SH + 0.12, 0),
    tabHull = new T.BoxGeometry(0.75, 0.43, 0.085).translate(0, SH + 0.12, 0),
    faceGeo = new T.PlaneGeometry(SW - 0.1, SH - 0.1).translate(
      0,
      SH / 2,
      0.026
    );
  const SHARED = new Set([sheetGeo, sheetHull, tabGeo, tabHull, faceGeo]);
  const placeTab = (g, k) => {
    const u = g.userData;
    if (u.tab) u.tab.position.x = u.tabE.position.x = ((k % 5) - 2) * 0.49;
  };
  /* one box-shaped piece of card with its ink edge */
  const card = (w, h, d, x, y, z, mat, ink) => {
    const m = new T.Mesh(new T.BoxGeometry(w, h, d).translate(x, y, z), mat);
    m.castShadow = true;
    return [new T.Mesh(hullOf(w, h, d).translate(x, y, z), ink), m];
  };
  /* one report: a white sheet with an ink edge and a tab in the colour of its accuracy */
  function sheet(clipped, tone, k) {
    const g = new T.Group(),
      ink = clipped ? inkClipped : inkMat,
      tabM = paper(tone, clipped),
      body = new T.Mesh(sheetGeo, clipped ? paperClipped : paperFree),
      tab = new T.Mesh(tabGeo, tabM),
      tabE = new T.Mesh(tabHull, ink);
    body.castShadow = tab.castShadow = true;
    g.add(
      new T.Mesh(sheetHull, ink),
      tabE,
      body,
      tab,
      new T.Mesh(faceGeo, clipped ? faceClipped : faceFree)
    );
    g.userData = { own: [tabM], tab, tabE };
    placeTab(g, k);
    return g;
  }
  /* one room: a folder holding one sheet for each quiz finished in it. A room that is still open
     has its flap ajar; a room that has ended is closed with a band. */
  function folder(open, rounds, k) {
    const g = new T.Group(),
      soft = paper(0xfdf2a5, true),
      tabM = paper(open ? C.mint : 0xffffff, true),
      own = [soft, tabM],
      m = Math.min(rounds, 5),
      part = (...a) => card(...a, inkClipped);
    g.add(
      ...part(FW, FH, 0.05, 0, FH / 2, -0.12, soft),
      ...part(1.05, 0.34, 0.05, k % 2 ? 0.8 : -0.8, FH + 0.12, -0.12, tabM)
    );
    for (let i = 0; i < m; i++) {
      const h = 1.8 + (m - 1 - i) * 0.045;
      g.add(
        ...part(
          2.6,
          h,
          0.02,
          (i - (m - 1) / 2) * 0.09,
          h / 2,
          -0.07 + i * 0.035,
          paperClipped
        )
      );
    }
    const flap = new T.Group();
    flap.position.z = 0.1;
    flap.rotation.x = open ? 0.2 : 0;
    flap.add(...part(FW, 1.6, 0.05, 0, 0.8, 0, soft));
    g.add(flap);
    if (!open) {
      const band = paper(C.coral, true);
      own.push(band);
      g.add(...part(FW + 0.2, 0.2, 0.42, 0, 0.92, -0.01, band));
    }
    g.userData = { own };
    return g;
  }
  function remove(g) {
    deskG.remove(g);
    g.traverse((o) => {
      if (o.isMesh && !SHARED.has(o.geometry)) o.geometry.dispose();
      (o.userData.own || []).forEach((m) => m.dispose());
    });
  }

  /* ---------- the furniture ---------- */
  const light = {},
    cal = {};
  (function () {
    const put = (o, x, y, z) => {
      o.position.set(x, y, z);
      deskG.add(o);
      return o;
    };
    const clay = (geo, mat, hull) => {
      const g = new T.Group();
      g.add(new T.Mesh(geo, mat), edge(hull));
      return g;
    };
    const wood = std(C.off, { roughness: 0.62, clearcoat: 0.25 });
    /* the desk: a thick top on two side panels, with a panel across the back */
    const top = new T.Group();
    top.add(
      new T.Mesh(rbox(6.9 - 0.14, 8.9 - 0.14, 0.26, 0.3), wood),
      rboxE(6.9 - 0.14, 8.9 - 0.14, 0.26, 0.3)
    );
    top.rotation.x = -Math.PI / 2;
    put(top, DKC, DKY - 0.2, DKCZ);
    [-3.05, 3.05].forEach((x) =>
      put(
        clay(
          new T.BoxGeometry(0.5, DKY - 0.42, 8.0),
          wood,
          new T.BoxGeometry(0.6, DKY - 0.38, 8.1)
        ),
        DKC + x,
        (DKY - 0.4) / 2,
        DKCZ
      )
    );
    put(
      clay(
        new T.BoxGeometry(5.6, 1.5, 0.3),
        wood,
        new T.BoxGeometry(5.7, 1.6, 0.4)
      ),
      DKC,
      DKY - 1.15,
      DKCZ - 3.9
    );
    /* the reading mat */
    const mat = plane(
      3.7,
      4.5,
      tex(444, 540, (x, w, h) => {
        x.clearRect(0, 0, w, h);
        rr(x, 6, 6, w - 12, h - 12, 26);
        x.fillStyle = "#edeaf8";
        x.fill();
        x.lineWidth = 6;
        x.strokeStyle = INK;
        x.stroke();
      })
    );
    mat.rotation.x = -Math.PI / 2;
    mat.renderOrder = 1;
    put(mat, MATX, DKY + 0.012, MATZ);
    light.pool = plane(5.6, 5.2, poolTex, { opacity: 0 });
    light.pool.rotation.x = -Math.PI / 2;
    light.pool.renderOrder = 2;
    put(light.pool, BOXX, DKY + 0.02, BOXZ);
    const shade = new T.Mesh(new T.PlaneGeometry(6.6, 8.6), shadowMat);
    shade.rotation.x = -Math.PI / 2;
    shade.receiveShadow = true;
    shade.renderOrder = 4;
    put(shade, DKC, DKY + 0.03, DKCZ);

    /* the file box: thin card walls, open at the top. One ink shell behind the walls draws its
       outline, the rim is inked, and an ink footprint a little larger than the box draws the line
       where it stands on the desk. */
    const inkS = new T.MeshBasicMaterial({ color: C.ink }),
      foot = (geo, x, z) => {
        const m = new T.Mesh(geo, inkS);
        m.rotation.x = -Math.PI / 2;
        m.renderOrder = 5;
        put(m, x, DKY + 0.036, z);
      };
    const sun = std(C.sun),
      BW = 3.5,
      BD = 3.4,
      BH = 1.15,
      th = 0.09,
      sideZ = BD / 2 - th / 2,
      sideX = BW / 2 - th / 2,
      part = (mat, w, h, d, x, y, z) =>
        put(
          new T.Mesh(new T.BoxGeometry(w, h, d), mat),
          BOXX + x,
          DKY + y,
          BOXZ + z
        );
    [sideZ, -sideZ].forEach((z) => {
      part(sun, BW, BH, th, 0, BH / 2, z);
      part(inkS, BW + 0.03, 0.03, th + 0.03, 0, BH + 0.015, z);
    });
    [sideX, -sideX].forEach((x) => {
      part(sun, th, BH, BD - 2 * th, x, BH / 2, 0);
      part(inkS, th + 0.03, 0.03, BD + 0.03, x, BH + 0.015, 0);
    });
    part(sun, BW - 0.02, th, BD - 0.02, 0, th / 2, 0);
    put(
      edge(new T.BoxGeometry(BW + 0.1, BH, BD + 0.1)),
      BOXX,
      DKY + BH / 2,
      BOXZ
    );
    foot(new T.PlaneGeometry(BW + 0.12, BD + 0.12), BOXX, BOXZ);
    /* a drawer pull on the front: a half ring on two studs */
    const pull = new T.Mesh(
      new T.TorusGeometry(0.24, 0.045, 10, 26, Math.PI),
      inkS
    );
    pull.rotation.z = Math.PI;
    put(pull, BOXX, DKY + 0.62, BOXZ + BD / 2 + 0.07);
    [-0.24, 0.24].forEach((x) =>
      put(
        new T.Mesh(
          new T.CylinderGeometry(0.06, 0.06, 0.1, 14).rotateX(Math.PI / 2),
          inkS
        ),
        BOXX + x,
        DKY + 0.62,
        BOXZ + BD / 2 + 0.04
      )
    );

    /* the lamp: a post at the side, between the box and the mat, with a head that turns to
       whichever is in use */
    const dark = std(0x3a3340, { roughness: 0.3 }),
      LX = -2.75,
      LZ = 0.45,
      LH = 4.7;
    put(
      new T.Mesh(new T.CylinderGeometry(0.58, 0.66, 0.16, 48), dark),
      LX,
      DKY + 0.08,
      LZ
    );
    foot(new T.CircleGeometry(0.72, 48), LX, LZ);
    put(
      new T.Mesh(new T.CylinderGeometry(0.07, 0.07, LH, 14), dark),
      LX,
      DKY + LH / 2 + 0.05,
      LZ
    );
    const head = new T.Group();
    put(head, LX, DKY + LH, LZ);
    light.head = head;
    const arm = new T.Mesh(new T.CylinderGeometry(0.06, 0.06, 1.25, 12), dark);
    arm.rotation.z = Math.PI / 2;
    arm.position.x = 0.625;
    head.add(arm, new T.Mesh(new T.SphereGeometry(0.14, 18, 12), dark));
    const hood = new T.Group();
    hood.position.x = 1.25;
    hood.rotation.z = 0.5;
    head.add(hood);
    /* the shade hangs from a short neck at the end of the arm; its outline is the same open shape,
       a little larger, seen from inside */
    hood.add(
      new T.Mesh(
        new T.CylinderGeometry(0.2, 0.74, 0.85, 48, 1, true).translate(
          0,
          -0.52,
          0
        ),
        std(C.coral, { side: T.DoubleSide })
      ),
      edge(
        new T.CylinderGeometry(0.25, 0.8, 0.93, 48, 1, true).translate(
          0,
          -0.52,
          0
        )
      ),
      new T.Mesh(
        new T.TorusGeometry(0.75, 0.032, 8, 56)
          .rotateX(Math.PI / 2)
          .translate(0, -0.945, 0),
        inkS
      ),
      new T.Mesh(
        new T.CylinderGeometry(0.21, 0.21, 0.06, 24).translate(0, -0.09, 0),
        dark
      ),
      new T.Mesh(
        new T.CylinderGeometry(0.09, 0.09, 0.14, 16).translate(0, -0.03, 0),
        dark
      ),
      new T.Mesh(new T.SphereGeometry(0.11, 18, 12), dark)
    );
    light.disc = new T.Mesh(
      new T.CircleGeometry(0.69, 36),
      new T.MeshBasicMaterial({ color: 0x8f8a7c, side: T.DoubleSide })
    );
    light.disc.rotation.x = Math.PI / 2;
    light.disc.position.y = -0.93;
    light.bulb = glow(0xffe98a, 2.4, 0);
    light.bulb.position.y = -0.94;
    light.cone = new T.Mesh(
      new T.ConeGeometry(2.5, 4.3, 40, 1, true).translate(0, -2.15, 0),
      new T.MeshBasicMaterial({
        color: C.sun,
        transparent: true,
        opacity: 0,
        alphaMap: coneAlpha,
        depthWrite: false,
        side: T.DoubleSide,
        fog: false,
      })
    );
    light.cone.position.y = -0.6;
    light.cone.renderOrder = 6;
    hood.add(light.disc, light.bulb, light.cone);

    /* the desk calendar: one page for the day the list starts from (today when no date is chosen).
       It stands beside the box, where it is in the picture whichever part of the desk is in use */
    const stand = new T.Group();
    stand.rotation.y = 0.3;
    stand.scale.setScalar(0.72);
    put(stand, 2.55, DKY, -1.6);
    const block = new T.Group();
    block.add(
      new T.Mesh(rbox(1.3 - 0.14, 1.25 - 0.14, 0.36, 0.1), std(C.panel)),
      rboxE(1.3 - 0.14, 1.25 - 0.14, 0.36, 0.1)
    );
    block.rotation.x = -0.28;
    block.position.y = 0.68;
    stand.add(block);
    cal.tex = tex(256, 256, () => {});
    cal.old = tex(256, 256, () => {});
    const page = (map, z) => {
      const m = new T.Mesh(
        new T.PlaneGeometry(1.06, 1.02).translate(0, -0.51, 0),
        new T.MeshBasicMaterial({ map, side: T.DoubleSide })
      );
      m.position.set(0, 0.53, z);
      block.add(m);
      return m;
    };
    page(cal.tex, 0.256);
    cal.flip = page(cal.old, 0.262);
    cal.flip.visible = false;
    [-0.32, 0.32].forEach((x) => {
      const r = new T.Mesh(new T.TorusGeometry(0.11, 0.028, 8, 20), inkS);
      r.rotation.y = Math.PI / 2;
      r.position.set(x, 0.6, 0.2);
      block.add(r);
    });
  })();

  function drawDay(map, m, d) {
    const x = map.userData.c.getContext("2d");
    x.fillStyle = "#fff";
    x.fillRect(0, 0, 256, 256);
    x.fillStyle = "#ff6b6b";
    x.fillRect(0, 0, 256, 80);
    x.fillStyle = INK;
    x.fillRect(0, 80, 256, 6);
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.font = "800 42px " + DISP;
    x.fillText(m, 128, 44);
    x.font = "800 124px " + DISP;
    x.fillText(d, 128, 176);
    map.needsUpdate = true;
  }

  const DK = {
    mode: "box",
    items: [],
    hi: -1,
    hiSib: null,
    lampK: 0,
    aimX: BOXX,
    aimZ: BOXZ,
    yaw: 0.617,
    ins: { top: 0, bottom: 0, right: 0, left: 0 },
    F: new V3(),
    tp: new V3(),
    tl: new V3(),
    fitKey: "",
    was: false,
    vis: 0,
    fresh: true,
    age: 0,
    open: null,
    month: "",
    day: "",
    calU: 1,
    rm: null,
    cb: null,
  };
  const va = new V3(),
    vu = new V3();

  /* ---------- what the pages ask for ---------- */
  /* the box is filled from the list on the page. A report that stays keeps its sheet and moves to
     its new place; one that leaves the list goes down into the box; a new one comes up out of it.
     On arrival the sheets are dropped in one by one. */
  function items(o) {
    const list = o.items || [],
      rooms = o.kind === "rooms",
      n = list.length,
      sp = rooms
        ? Math.min(0.52, 2.7 / Math.max(1, n - 1))
        : Math.min(0.29, 2.75 / Math.max(1, n - 1)),
      old = new Map(
        DK.items.filter((it) => !it.dead).map((it) => [it.key, it])
      ),
      fresh = DK.fresh;
    DK.fresh = false;
    let born = 0;
    list.forEach((d, k) => {
      const key = o.kind + ":" + d.key,
        z = ((n - 1) / 2 - k) * sp,
        sig = d.tone + "/" + d.open + "/" + d.rounds;
      const it = old.get(key);
      if (it && it.sig === sig) {
        old.delete(key);
        it.zt = z;
        it.k = k;
        it.sib = d.sib;
        placeTab(it.g, k);
        return;
      }
      const g = rooms ? folder(d.open, d.rounds, k) : sheet(true, d.tone, k);
      g.visible = false;
      deskG.add(g);
      DK.items.push({
        key,
        sig,
        k,
        g,
        z,
        zt: z,
        in: fresh || RM ? 1 : 0,
        t: 0,
        drop: fresh && !RM,
        delay: RM ? 0 : fresh ? 0.45 + k * 0.075 : 0.1 + born++ * 0.035,
        lift: 0,
        sib: d.sib,
        dead: false,
        xo: (((k * 37) % 7) - 3) * 0.014,
      });
    });
    old.forEach((it) => {
      it.dead = true;
      it.drop = false;
      it.delay = 0;
    });
    DK.hi = -1;
    DK.hiSib = null;
  }
  function wipe() {
    DK.items.forEach((it) => remove(it.g));
    DK.items = [];
    DK.open = null;
    DK.hi = -1;
    DK.hiSib = null;
    DK.fresh = true;
    room(null);
    comb(null);
    DK.mode = "box";
  }
  function date({ m, d }) {
    if (m === DK.month && d === DK.day) return;
    if (DK.month && !RM && DK.was) {
      drawDay(cal.old, DK.month, DK.day);
      cal.flip.visible = true;
      cal.flip.rotation.x = 0;
      DK.calU = 0;
    }
    DK.month = m;
    DK.day = d;
    drawDay(cal.tex, m, d);
  }
  /* until a page says otherwise the calendar shows today */
  const now = new Date();
  date({
    m: now
      .toLocaleDateString("en-GB", { month: "short" })
      .toUpperCase()
      .slice(0, 3),
    d: String(now.getDate()),
  });
  /* the calendar is written in the stage's own face, which may still be on its way */
  document.fonts?.ready.then(() => drawDay(cal.tex, DK.month, DK.day));
  /* a room's folder, open on the mat: the cover turns back and lies behind, and the sheets of its
     quizzes fan out in front, first quiz on the left */
  function room(o) {
    if (DK.rm) {
      remove(DK.rm.g);
      DK.rm = null;
    }
    if (!o) return;
    const g = new T.Group(),
      soft = paper(0xfdf2a5, false),
      tabM = paper(o.open ? C.mint : 0xffffff, false),
      part = (...a) => card(...a, inkMat);
    g.position.set(MATX, DKY + 0.05, MATZ + 1.1);
    g.visible = false;
    deskG.add(g);
    g.add(...part(FW, 0.05, FH, 0, 0, 0, soft));
    const n = Math.min(o.tones.length, 6),
      ws = [];
    for (let k = 0; k < n; k++) {
      const w = new T.Group(),
        s = sheet(false, o.tones[k], k);
      s.rotation.x = -Math.PI / 2;
      s.scale.setScalar(0.92);
      w.add(s);
      w.position.set(0, 0.06 + k * 0.03, FH / 2 - 0.1);
      w.userData = { s, lift: 0 };
      g.add(w);
      ws.push(w);
    }
    const top = 0.09 + n * 0.03,
      cover = new T.Group();
    cover.position.set(0, top, -FH / 2);
    cover.add(
      ...part(FW, 0.05, FH, 0, 0, FH / 2, soft),
      ...part(1.05, 0.05, 0.34, 0.8, 0, FH + 0.12, tabM)
    );
    g.add(cover);
    g.userData = { own: [soft, tabM] };
    DK.rm = { g, cover, ws, n, t: RM ? 9 : 0, hi: -1, top };
  }
  /* a combined report: the sessions of one quiz lie in a row; a session that is ticked is carried
     onto the pile, and when the report is generated the pile is squared up and clipped together */
  function comb(o) {
    let c = DK.cb;
    if (c && (!o || c.key !== o.key)) {
      remove(c.g);
      c = DK.cb = null;
    }
    if (!o) return;
    if (!c) {
      const g = new T.Group(),
        n = o.tones.length,
        sp = Math.min(1.75, 2.0 / Math.max(1, n - 1)),
        ws = [];
      g.position.set(MATX, DKY + 0.05, MATZ);
      deskG.add(g);
      for (let k = 0; k < n; k++) {
        const w = new T.Group(),
          s = sheet(false, o.tones[k], k);
        s.rotation.x = -Math.PI / 2;
        s.position.z = SH / 2;
        w.add(s);
        w.visible = false;
        w.userData = {
          rx: (k - (n - 1) / 2) * sp,
          jx: (((k * 37) % 9) - 4) * 0.055,
          jz: (((k * 53) % 7) - 3) * 0.05,
          jr: (((k * 29) % 9) - 4) * 0.045,
          lift: 0,
          pk: o.picked[k] ? 1 : 0,
          sq: RM && o.gen ? 0 : 1,
          ord: 0,
        };
        g.add(w);
        ws.push(w);
      }
      const grip = paper(C.sun, false),
        clamps = new T.Group();
      clamps.add(
        new T.Mesh(new T.BoxGeometry(0.66, 0.15, 0.3), inkSolid),
        new T.Mesh(
          new T.BoxGeometry(0.3, 0.05, 0.36).translate(0, 0.1, 0.03),
          grip
        )
      );
      clamps.visible = false;
      g.add(clamps);
      g.userData = { own: [grip] };
      c = DK.cb = {
        g,
        ws,
        clip: clamps,
        key: o.key,
        n,
        picked: [],
        gen: false,
        genT: 9,
        t: RM ? 9 : 0,
        hi: -1,
        fresh: true,
      };
    }
    c.picked = o.picked.slice();
    if (o.gen && !c.gen && !RM) c.genT = c.fresh ? -(0.95 + c.n * 0.09) : 0;
    c.fresh = false;
    c.gen = !!o.gen;
  }
  const alive = (k) => DK.items.find((it) => !it.dead && it.k === k);
  const asks = {
    items,
    /* a page that is not the list leaves the box as the list left it */
    fill: (o) => {
      if (!DK.items.some((it) => !it.dead)) items(o);
    },
    hi: (k) => {
      DK.hi = k == null ? -1 : k;
      DK.hiSib = alive(DK.hi)?.sib ?? null;
    },
    mode: (mode) => {
      DK.mode = mode;
    },
    date,
    open: (k) => {
      const it = alive(k);
      if (it && !RM)
        DK.open = {
          it,
          u: 0,
          p0: it.g.position.clone(),
          q0: it.g.quaternion.clone(),
        };
    },
    room,
    rhi: (k) => {
      if (DK.rm) DK.rm.hi = k == null ? -1 : k;
    },
    comb,
    chi: (k) => {
      if (DK.cb) DK.cb.hi = k == null ? -1 : k;
    },
    inset: (o) => {
      DK.ins = {
        top: o.top || 0,
        bottom: o.bottom || 0,
        right: o.right || 0,
        left: o.left || 0,
      };
    },
  };

  /* ---------- the camera ---------- */
  /* What must be in the picture, as points on and above the desk (x, height above the desk top, z).
     On a wide screen that is the whole of the desk in use with the lamp; on a phone, where the
     picture is a strip, it is the box or the mat and the top of the lamp may be out of it. */
  const POINTS = {
    box: [
      [-3.6, 0, -3.6],
      [3.3, 0, -3.6],
      [-1.85, 0, 0.3],
      [1.85, 0, 0.3],
      [-1.85, 1.2, -3.3],
      [1.85, 1.2, -3.3],
      [-1.4, 3.8, -0.9],
      [1.4, 3.8, -2.4],
      [-3.45, 0, 0.45],
      [-2.75, 0, 1.2],
      [-2.75, 4.95, 0.45],
      [-1.0, 4.3, -0.6],
      [3.15, 0, -1.2],
      [3.3, 0, 1.3],
      [-3.6, 0, 1.3],
    ],
    boxN: [
      [-1.85, 0, 0.3],
      [1.85, 0, 0.3],
      [-1.85, 1.2, -3.3],
      [1.85, 1.2, -3.3],
      [-1.4, 3.35, -0.9],
      [1.4, 3.35, -2.4],
      [3.1, 0, -1.2],
    ],
    mat: [
      [-3.6, -0.4, 5.3],
      [3.3, -0.4, 5.3],
      [-3.6, 0, -3.6],
      [3.3, 0, -3.6],
      [-1.85, 1.2, -3.3],
      [1.85, 1.2, -3.3],
      [0, 2.5, -2.6],
      [-2.75, 4.95, 0.45],
      [-1.1, 4.3, 1.5],
      [0, 1.3, 2.65],
    ],
    matN: [
      [-1.9, 0, 0.35],
      [1.9, 0, 0.35],
      [-1.9, 0, 4.95],
      [1.9, 0, 4.95],
      [0, 1.0, 3.2],
    ],
  };
  const eye = new T.PerspectiveCamera(45, 1, 0.1, 220),
    vp = new V3(),
    right = new V3(),
    back = new V3();
  function fit(box, narrow) {
    const pts = POINTS[(box ? "box" : "mat") + (narrow ? "N" : "")],
      W = window.innerWidth,
      H = window.innerHeight,
      ins = DK.ins,
      el = box ? 0.44 : 0.8,
      yaw = box ? 0.36 : narrow ? 0.12 : 0.26;
    let xl = -1 + (2 * ins.left) / W,
      xr = 1 - (2 * ins.right) / W,
      yt = 1 - (2 * ins.top) / H,
      yb = -1 + (2 * ins.bottom) / H;
    const mx = (xr - xl) * 0.05,
      my = (yt - yb) * 0.05;
    xl += mx;
    xr -= mx;
    yt -= my;
    yb += my;
    back.set(
      Math.sin(yaw) * Math.cos(el),
      Math.sin(el),
      Math.cos(yaw) * Math.cos(el)
    );
    right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    vu.crossVectors(right, back).negate();
    eye.fov = cam.fov;
    eye.aspect = cam.aspect;
    eye.updateProjectionMatrix();
    const ty = Math.tan((cam.fov * Math.PI) / 360),
      tx = ty * cam.aspect;
    let d = 14;
    DK.tl.set(DKX, DKY + 1, DKZ + (box ? BOXZ : MATZ));
    for (let it = 0; it < 12; it++) {
      eye.position.copy(DK.tl).addScaledVector(back, d);
      eye.lookAt(DK.tl);
      eye.updateMatrixWorld();
      let x0 = 9,
        x1 = -9,
        y0 = 9,
        y1 = -9;
      pts.forEach((q) => {
        vp.set(DKX + q[0], DKY + q[1], DKZ + q[2]).project(eye);
        x0 = Math.min(x0, vp.x);
        x1 = Math.max(x1, vp.x);
        y0 = Math.min(y0, vp.y);
        y1 = Math.max(y1, vp.y);
      });
      const sc = Math.max((x1 - x0) / (xr - xl), (y1 - y0) / (yt - yb));
      DK.tl
        .addScaledVector(right, ((x0 + x1) / 2 - (xl + xr) / 2) * d * tx)
        .addScaledVector(vu, ((y0 + y1) / 2 - (yb + yt) / 2) * d * ty);
      d *= 1 + (sc - 1) * 0.9;
    }
    DK.tp.copy(DK.tl).addScaledVector(back, d);
    /* F: the point the middle of the free part of the window looks at */
    DK.F.copy(DK.tl)
      .addScaledVector(right, ((xl + xr) / 2) * d * tx)
      .addScaledVector(vu, ((yb + yt) / 2) * d * ty);
  }
  /* The desk camera: one fixed angle on the box, a flatter and higher one on the mat. How far back
     it stands and where it looks are worked out from the things that must be in the picture, so
     they fill the part of the window the sheet leaves free, on any screen. */
  function aim(tp, tl) {
    const box = DK.mode === "box",
      narrow = cam.aspect < 0.95,
      ins = DK.ins,
      key = [
        box,
        narrow,
        window.innerWidth,
        window.innerHeight,
        ins.top,
        ins.bottom,
        ins.right,
        ins.left,
      ].join("|");
    if (DK.fitKey !== key) {
      DK.fitKey = key;
      fit(box, narrow);
    }
    tp.copy(DK.tp);
    tl.copy(DK.tl);
  }

  /* ---------- every frame ---------- */
  function boxTick(dt) {
    DK.items.forEach((it) => {
      const g = it.g;
      if (DK.open && DK.open.it === it) return;
      if (it.delay > 0) {
        it.delay -= dt;
        if (it.delay > 0) return;
      }
      it.t += dt;
      it.z = damp(it.z, it.zt, 6, dt);
      if (!it.drop) it.in = damp(it.in, it.dead ? 0 : 1, it.dead ? 8 : 6.5, dt);
      const want = it.dead
        ? 0
        : it.k === DK.hi
          ? 1
          : DK.hiSib != null && it.sib === DK.hiSib
            ? 0.3
            : 0;
      it.lift = damp(it.lift, want, 9, dt);
      /* on a phone the picture is lower, so a sheet is pulled out less far; a sheet on its way to a
         new place is lifted over the ones between */
      let y =
        DKY +
        0.13 +
        it.lift * (cam.aspect < 0.95 ? 0.78 : 1.2) +
        Math.min(0.5, Math.abs(it.zt - it.z) * 0.9);
      if (it.drop) {
        const f = clamp(it.t / 0.42, 0, 1),
          a = it.t - 0.42;
        y +=
          (1 - f * f) * 5.5 +
          (a > 0 ? Math.abs(Math.sin(a * 16)) * Math.exp(-a * 8) * 0.14 : 0);
        if (a > 0.6) it.drop = false;
      } else y += (it.in - 1) * 2.5;
      g.visible = true;
      g.position.set(BOXX + it.xo, y, BOXZ + it.z + 0.17 + it.lift * 0.08);
      g.rotation.set(-0.09 + it.lift * 0.19, 0, 0);
    });
    DK.items = DK.items.filter((it) => {
      if (!it.dead || it.in >= 0.02) return true;
      remove(it.g);
      return false;
    });
    /* opening a report: its sheet is taken out of the box and brought up to the reader */
    if (DK.open) {
      const op = DK.open,
        g = op.it.g;
      op.u = Math.min(1, op.u + dt / 0.55);
      const e = smooth(op.u);
      va.copy(DK.F).sub(cam.position).multiplyScalar(0.52).add(cam.position);
      vu.set(0, 1, 0).applyQuaternion(cam.quaternion);
      va.addScaledVector(vu, -SH / 2).sub(deskG.position);
      g.position.lerpVectors(op.p0, va, e);
      g.position.y += Math.sin(e * Math.PI) * 0.5;
      g.quaternion.slerpQuaternions(op.q0, cam.quaternion, e);
    }
  }
  function roomTick(r, dt) {
    r.t += dt;
    const f = clamp((r.t - 0.35) / 0.42, 0, 1),
      a = r.t - 0.77,
      op = smooth((r.t - 0.85) / 0.6),
      fan = smooth((r.t - 1.25) / 0.5);
    r.g.visible = r.t > 0.35;
    r.g.position.y =
      DKY +
      0.05 +
      (1 - f * f) * 4.5 +
      (a > 0 ? Math.abs(Math.sin(a * 15)) * Math.exp(-a * 8) * 0.1 : 0);
    r.cover.rotation.x = -op * Math.PI;
    r.cover.position.y = r.top * (1 - op);
    r.ws.forEach((w, k) => {
      const u = w.userData;
      u.lift = damp(u.lift, k === r.hi ? 1 : 0, 9, dt);
      w.rotation.y =
        ((r.n - 1) / 2 - k) * Math.min(0.17, 0.62 / Math.max(1, r.n - 1)) * fan;
      w.position.y = 0.06 + k * 0.03 + u.lift * 0.42;
      u.s.rotation.x = -Math.PI / 2 + u.lift * 0.5;
    });
  }
  function combTick(c, dt) {
    c.t += dt;
    c.genT += dt;
    let j = 0;
    const m = c.picked.filter(Boolean).length,
      pulse =
        c.gen && c.genT > 0.3 && c.genT < 1.3
          ? Math.sin((c.genT - 0.3) * Math.PI)
          : 0;
    c.ws.forEach((w, k) => {
      const u = w.userData,
        pk = c.picked[k] ? 1 : 0,
        ord = pk ? j++ : u.ord;
      u.pk = damp(u.pk, pk, 5.5, dt);
      u.sq = damp(u.sq, c.gen && c.genT > 0 ? 0 : 1, 7, dt);
      u.ord = damp(u.ord, ord, 8, dt);
      u.lift = damp(u.lift, k === c.hi ? 1 : 0, 9, dt);
      const e = smooth(u.pk),
        arr = clamp((c.t - 0.4 - k * 0.09) / 0.4, 0, 1),
        px = u.jx * u.sq,
        pz = 1.0 + u.jz * u.sq,
        py = 0.02 + u.ord * 0.045,
        ry = 0.012 * k;
      w.visible = c.t > 0.4 + k * 0.09;
      w.position.set(
        u.rx + (px - u.rx) * e,
        ry +
          (py - ry) * e +
          Math.sin(e * Math.PI) * 0.7 +
          u.lift * 0.22 +
          (1 - arr * arr) * 4 +
          pulse * 0.45 * e,
        -1.25 + (pz + 1.25) * e
      );
      w.rotation.y = u.jr * u.sq * e;
      w.scale.setScalar(0.6 + 0.32 * e);
    });
    const cl = c.clip;
    cl.visible = c.gen && m >= 2 && c.genT > 0.25;
    if (cl.visible) {
      const f = clamp((c.genT - 0.25) / 0.3, 0, 1);
      cl.position.set(
        -0.78,
        0.02 + m * 0.045 + 0.07 + (1 - f * f) * 1.6 + pulse * 0.45,
        1.0 - (SH * 0.92) / 2 + 0.1
      );
    }
  }
  function tick(dt, on) {
    if (on && !DK.was) DK.age = 0;
    if (!on && DK.was) {
      /* the lamp is the stage's one spot: hand it back the way the ceremony expects it */
      DK.vis = 1.4;
      lamp.intensity = 0;
      lamp.angle = 0.19;
      lamp.penumbra = 0.5;
    }
    DK.was = on;
    if (!on) {
      if (DK.vis > 0) {
        DK.vis -= dt;
        if (DK.vis <= 0) {
          wipe();
          DK.lampK = 0;
        }
      }
      if (DK.vis <= 0) {
        deskG.visible = plat.visible = false;
        cones.forEach((c) => (c.visible = false));
        return;
      }
    }
    deskG.visible = plat.visible = true;
    cones.forEach((c) => (c.visible = true));
    DK.age += dt;
    const box = DK.mode === "box",
      turn = RM ? 60 : 3;
    /* the lamp comes on a moment after the desk is in view, and turns to what is being read */
    DK.lampK = damp(DK.lampK, on && DK.age > 0.35 ? 1 : 0, on ? 5 : 9, dt);
    const lk =
      DK.lampK *
      (on && DK.age < 0.8 && !RM ? 0.8 + 0.2 * Math.sin(DK.age * 70) : 1);
    DK.yaw = damp(DK.yaw, box ? 0.617 : -0.675, turn, dt);
    light.head.rotation.y = DK.yaw;
    DK.aimX = damp(DK.aimX, box ? BOXX : MATX - 0.2, turn, dt);
    DK.aimZ = damp(DK.aimZ, box ? BOXZ : MATZ - 0.2, turn, dt);
    light.pool.position.x = DK.aimX;
    light.pool.position.z = DK.aimZ;
    light.pool.material.opacity = 0.85 * lk;
    light.cone.material.opacity = 0.3 * lk;
    light.bulb.material.opacity = 0.8 * lk;
    light.disc.material.color.setRGB(
      0.56 + 0.44 * lk,
      0.54 + 0.41 * lk,
      0.49 + 0.2 * lk
    );
    if (on) {
      lamp.angle = 0.66;
      lamp.penumbra = 0.8;
      light.bulb.getWorldPosition(lamp.position);
      lamp.target.position.set(DKX + DK.aimX, DKY, DKZ + DK.aimZ);
      lamp.intensity = 3.2 * lk;
    }
    boxTick(dt);
    /* the calendar page turns over */
    if (DK.calU < 1) {
      DK.calU = Math.min(1, DK.calU + dt / 0.6);
      cal.flip.rotation.x = -smooth(DK.calU) * 3.9;
      if (DK.calU >= 1) cal.flip.visible = false;
    }
    if (DK.rm) roomTick(DK.rm, dt);
    if (DK.cb) combTick(DK.cb, dt);
  }

  return { DK, tick, aim, ask: (cmd, o) => asks[cmd]?.(o) };
}
