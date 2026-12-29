/* The stage: one persistent three.js world. Pages never reload it; they move the camera.
   Ported from the design prototype as a plain module. It deliberately stays outside Vue's
   reactivity: the UI talks to it through the plain `stage` object (see composables/useStage.js). */
import { createChart } from "./chart";
import { createWall } from "./wall";

export function createStage({ canvas, THREE: T, stage: S, data: JV, onFail }) {
  const noop = () => {};
  const fail = () => {
    if (onFail) onFail();
    return null;
  };
  let renderer;
  try {
    renderer = new T.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: "high-performance",
    });
  } catch {
    return fail();
  }
  const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;
  /* The --jv-* tokens from app/assets/css/main.css */
  const C = {
    canvas: 0xfdfbf7,
    ink: 0x2d2d2d,
    ivory: 0xf0ebd8,
    sun: 0xfde047,
    soft: 0xfdf2a5,
    coral: 0xff6b6b,
    salmon: 0xf8a1a3,
    mint: 0xcdecd8,
    lav: 0xe4dff4,
    green: 0x43b581,
    purple: 0x8a7bb8,
    orange: 0xd97b4f,
    gold: 0xd4b524,
    panel: 0xffffff,
    off: 0xe4dcc4,
  };
  const INK = "#2d2d2d";
  const PAL = [C.coral, C.sun, C.mint, C.lav];
  const CROWD = [
    C.coral,
    C.sun,
    C.mint,
    C.lav,
    C.salmon,
    C.green,
    C.purple,
    C.orange,
    C.soft,
  ];
  const V3 = T.Vector3;
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const smooth = (x) => {
    x = clamp(x, 0, 1);
    return x * x * (3 - 2 * x);
  };
  const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
  /* Sound. The scene only says what happened and where on the screen (-1 left, 1 right); the page
     decides whether anything is heard (lib/stage/sound.js). */
  const sfx = (name, o) => {
    if (S.sfx) S.sfx(name, o);
  };

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.toneMapping =
    T.NoToneMapping; /* so the canvas clears to exactly --jv-canvas */
  const scene = new T.Scene();
  scene.background = new T.Color(C.canvas);
  scene.fog = new T.FogExp2(C.canvas, 0.021);
  const cam = new T.PerspectiveCamera(45, 1, 0.1, 220);

  /* ---------- helpers ---------- */
  const std = (color, o) =>
    new T.MeshPhysicalMaterial(
      Object.assign(
        {
          color,
          roughness: 0.38,
          metalness: 0,
          clearcoat: 1,
          clearcoatRoughness: 0.18,
          envMapIntensity: 0.75,
        },
        o || {}
      )
    );
  function tex(w, h, draw) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    draw(c.getContext("2d"), w, h);
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 4;
    t.userData.c = c;
    return t;
  }
  function plane(w, h, map, o) {
    return new T.Mesh(
      new T.PlaneGeometry(w, h),
      new T.MeshBasicMaterial(
        Object.assign({ map, transparent: true, depthWrite: false }, o || {})
      )
    );
  }
  function rbox(w, h, d, r) {
    const s = new T.Shape(),
      x = -w / 2,
      y = -h / 2;
    s.moveTo(x + r, y);
    s.lineTo(x + w - r, y);
    s.quadraticCurveTo(x + w, y, x + w, y + r);
    s.lineTo(x + w, y + h - r);
    s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    s.lineTo(x + r, y + h);
    s.quadraticCurveTo(x, y + h, x, y + h - r);
    s.lineTo(x, y + r);
    s.quadraticCurveTo(x, y, x + r, y);
    const g = new T.ExtrudeGeometry(s, {
      depth: d,
      bevelEnabled: true,
      bevelThickness: 0.07,
      bevelSize: 0.07,
      bevelSegments: 6,
      curveSegments: 10,
    });
    g.translate(0, 0, -d / 2);
    return g;
  }
  /* ink edge on every solid, like the 2-3px ink borders in the 2D theme: a back-faced hull slightly larger than the mesh */
  const inkMat = new T.MeshBasicMaterial({ color: C.ink, side: T.BackSide });
  const edge = (geo) => new T.Mesh(geo, inkMat);
  const rboxE = (w, h, d, r) => edge(rbox(w + 0.1, h + 0.1, d + 0.1, r + 0.05));
  function rr(x, X, Y, W, H, R) {
    x.beginPath();
    x.moveTo(X + R, Y);
    x.arcTo(X + W, Y, X + W, Y + H, R);
    x.arcTo(X + W, Y + H, X, Y + H, R);
    x.arcTo(X, Y + H, X, Y, R);
    x.arcTo(X, Y, X + W, Y, R);
    x.closePath();
  }
  const DISP = '"Unbounded","Arial Black",sans-serif';
  /* A stage is a thick paper disc: ivory top, darker wall, ink edge, a hard offset shadow underneath
     (the theme's shadow-brutal, in 3D), a soft light pool, and a layer that receives real shadows. */
  const flat = (geo, mat, x, y, z, ro) => {
    const m = new T.Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    m.renderOrder = ro || 0;
    scene.add(m);
    return m;
  };
  const shadowMat = new T.ShadowMaterial({ color: C.ink, opacity: 0.26 });
  function platform(x, z, r) {
    const H = 0.7,
      n0 = scene.children.length;
    flat(
      new T.CircleGeometry(r + 0.12, 96),
      new T.MeshBasicMaterial({ color: C.ink }),
      x + 0.22,
      -H - 0.02,
      z + 0.22
    );
    const wall = new T.Mesh(
      new T.CylinderGeometry(r, r, H, 96, 1, true),
      new T.MeshBasicMaterial({ color: 0xded6bb })
    );
    wall.position.set(x, -H / 2, z);
    scene.add(wall);
    const hull = new T.Mesh(
      new T.CylinderGeometry(r + 0.09, r + 0.09, H + 0.06, 96),
      inkMat
    );
    hull.position.set(x, -H / 2 - 0.03, z);
    scene.add(hull);
    flat(
      new T.CircleGeometry(r, 96),
      new T.MeshBasicMaterial({ color: C.ivory }),
      x,
      0,
      z,
      1
    );
    flat(
      new T.CircleGeometry(r * 0.78, 64),
      new T.MeshBasicMaterial({
        map: poolTex,
        transparent: true,
        depthWrite: false,
      }),
      x,
      0.02,
      z,
      2
    );
    flat(
      new T.RingGeometry(r - 0.1, r, 128),
      new T.MeshBasicMaterial({ color: C.ink }),
      x,
      0.03,
      z,
      3
    );
    flat(
      new T.RingGeometry(r - 0.62, r - 0.57, 128),
      new T.MeshBasicMaterial({
        color: C.ink,
        transparent: true,
        opacity: 0.3,
        depthWrite: false,
      }),
      x,
      0.03,
      z,
      3
    );
    const rec = flat(new T.CircleGeometry(r, 64), shadowMat, x, 0.045, z, 4);
    rec.receiveShadow = true;
    const g = new T.Group();
    scene.children.slice(n0).forEach((m) => g.add(m));
    scene.add(g);
    return g;
  }
  const poolTex = tex(256, 256, (x) => {
    const g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
    g.addColorStop(0, "rgba(255,255,255,.95)");
    g.addColorStop(0.45, "rgba(253,242,165,.55)");
    g.addColorStop(1, "rgba(253,242,165,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, 256, 256);
  });
  const glowTex = tex(128, 128, (x) => {
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.3, "rgba(255,255,255,.35)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
  });
  function glow(color, size, op) {
    const s = new T.Sprite(
      new T.SpriteMaterial({
        map: glowTex,
        color,
        transparent: true,
        opacity: op == null ? 0.5 : op,
        depthWrite: false,
      })
    );
    s.scale.setScalar(size);
    return s;
  }

  /* ---------- lights ---------- */
  const hemi = new T.HemisphereLight(0xffffff, 0xf0ebd8, 1.9);
  scene.add(hemi);
  const key = new T.DirectionalLight(0xffffff, 1.5);
  key.position.set(6, 12, 8);
  scene.add(key, key.target);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 5;
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 0.04;
  Object.assign(key.shadow.camera, {
    left: -20,
    right: 20,
    top: 20,
    bottom: -20,
    near: 1,
    far: 70,
  });
  key.shadow.camera.updateProjectionMatrix();
  /* a small white studio as the reflection environment: this is what makes clay edges catch light */
  (function () {
    const pm = new T.PMREMGenerator(renderer),
      es = new T.Scene();
    es.background = new T.Color(0xcfc8b4);
    const card = (c, x, y, z, w, h) => {
      const m = new T.Mesh(
        new T.PlaneGeometry(w, h),
        new T.MeshBasicMaterial({ color: c, side: T.DoubleSide })
      );
      m.position.set(x, y, z);
      m.lookAt(0, 0, 0);
      es.add(m);
    };
    card(0xffffff, 0, 9, 2, 12, 12);
    card(0xffffff, -9, 3, 5, 5, 10);
    card(0xffffff, 9, 4, 4, 3, 10);
    card(0xffffff, 0, 2, 10, 14, 2);
    card(0x8f8a7c, 0, -8, 0, 20, 20);
    scene.environment = pm.fromScene(es, 0.03).texture;
    pm.dispose();
  })();
  /* ---------- main stage ---------- */
  platform(0, 0, 13.5);
  [3.2, 5.4].forEach((r) => {
    const m = new T.Mesh(
      new T.RingGeometry(r, r + 0.05, 128),
      new T.MeshBasicMaterial({
        color: C.ink,
        transparent: true,
        opacity: 0.3,
        depthWrite: false,
      })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.035;
    m.renderOrder = 3;
    scene.add(m);
  });

  const cluster = new T.Group();
  cluster.position.set(0, 2.5, 0);
  scene.add(cluster);
  const slab = new T.Group();
  slab.position.y = 1.62;
  cluster.add(slab);
  slab.add(
    new T.Mesh(rbox(4.9, 1.5, 0.34, 0.26), std(C.panel)),
    rboxE(4.9, 1.5, 0.34, 0.26)
  );
  const slabLabel = plane(
    4.7,
    1.33,
    tex(1024, 290, (x) => {
      x.fillStyle = "#fde047";
      rr(x, 40, 34, 300, 54, 27);
      x.fill();
      x.lineWidth = 4;
      x.strokeStyle = INK;
      x.stroke();
      x.fillStyle = INK;
      x.font = "700 24px " + DISP;
      x.textBaseline = "middle";
      x.fillText("QUESTION 3 / 10", 66, 62);
      x.fillStyle = INK;
      x.font = "700 54px " + DISP;
      x.fillText("What is the capital", 40, 150);
      x.fillText("of India?", 40, 222);
    })
  );
  slabLabel.position.z = 0.265;
  slab.add(slabLabel);
  const slabGlow = glow(C.sun, 9, 0.35);
  slabGlow.position.set(0, -0.6, -1.2);
  slab.add(slabGlow);

  /* Four answers on the home page. A live question can have up to six and brings its own
     words (S.options): the last two blocks only show up there. */
  const OPT = ["Mumbai", "Delhi", "Pune", "Kolkata", "", ""];
  const BLOCK = [C.coral, C.sun, C.mint, C.lav, C.salmon, C.soft];
  const paintBlock = (x, i, name) => {
    x.clearRect(0, 0, 512, 160);
    x.fillStyle = "#fff";
    rr(x, 22, 34, 92, 92, 22);
    x.fill();
    x.lineWidth = 6;
    x.strokeStyle = INK;
    x.stroke();
    x.fillStyle = INK;
    x.font = "800 52px " + DISP;
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText("ABCDEF"[i], 68, 83);
    x.textAlign = "left";
    /* a long answer gets smaller letters first, then is cut short */
    let size = 50,
      text = name;
    x.font = "700 " + size + "px " + DISP;
    while (size > 32 && x.measureText(text).width > 350) {
      size -= 3;
      x.font = "700 " + size + "px " + DISP;
    }
    if (x.measureText(text).width > 350) {
      while (text.length > 1 && x.measureText(text + "…").width > 350)
        text = text.slice(0, -1);
      text = text.trimEnd() + "…";
    }
    x.fillText(text, 140, 84);
  };
  const blocks = OPT.map((name, i) => {
    const g = new T.Group();
    const m = new T.Mesh(
      rbox(2.3, 0.8, 0.5, 0.24),
      std(BLOCK[i], { emissive: BLOCK[i], emissiveIntensity: 0 })
    );
    g.add(m, rboxE(2.3, 0.8, 0.5, 0.24));
    const l = plane(
      2.18,
      0.68,
      tex(512, 160, (x) => paintBlock(x, i, name))
    );
    l.position.z = 0.335;
    g.add(l);
    if (i > 3) g.scale.setScalar(0.001);
    g.userData = {
      m,
      label: l,
      name,
      show: i > 3 ? 0 : 1,
      hero: new V3(i % 2 ? 1.43 : -1.43, i < 2 ? 0 : -1.34, 0),
      play: new V3(i % 2 ? 5.7 : -5.7, i < 2 ? 1.3 : -1.3, -0.5),
      press: 0,
      glow: 0,
      spin: 0,
    };
    g.position.copy(g.userData.hero);
    cluster.add(g);
    return g;
  });

  /* answer timer: a ring of 72 lamps that go out as time runs down */
  const RN = 72,
    ringM = new T.InstancedMesh(
      new T.BoxGeometry(0.11, 0.36, 0.11),
      new T.MeshBasicMaterial(),
      RN
    );
  const ringG = new T.Group();
  ringG.position.set(0, 2.8, -0.9);
  ringG.add(ringM);
  ringG.scale.setScalar(0.001);
  scene.add(ringG);
  const dummy = new T.Object3D(),
    col = new T.Color();
  for (let i = 0; i < RN; i++) {
    const a = Math.PI / 2 - (i / RN) * Math.PI * 2;
    dummy.position.set(Math.cos(a) * 3.6, Math.sin(a) * 3.6, 0);
    dummy.rotation.set(0, 0, a - Math.PI / 2);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    ringM.setMatrixAt(i, dummy.matrix);
  }
  let timerF = 1;
  function paintRing() {
    const lit = Math.ceil(timerF * RN);
    for (let i = 0; i < RN; i++)
      ringM.setColorAt(
        i,
        col.set(i < lit ? (timerF < 0.3 ? C.coral : C.ink) : C.off)
      );
    ringM.instanceColor.needsUpdate = true;
  }
  paintRing();

  /* ---------- host lobby: the wall screen and the players in their rows ---------- */
  /* The wall is what a room reads off a projector: the logo, where to join, the room code and the
     QR. It is one curved screen that stands right behind the last row of seats, bent the
     way the rows are, as wide as the picture and as tall as the window lets it be, so the QR is
     the largest thing in the room. Its foot stands on the level of the last row. When the room opens
     its cabinets switch on from the middle outwards; when the quiz starts they go dark again.
     The page fills it through S.board().
     The camera stands back from the stage and low, so the rings read as rows of seats; the players
     sit on them under the wall, facing the stage, each under a name. */
  const BODY = '"Instrument Sans","Segoe UI",Arial,sans-serif';
  /* The rows of seats (see the crowd below): where the first stands, how far apart they are,
     how much each is above the one in front, and how many. The wall stands behind the last. */
  const TIER_R = 6.3,
    TIER_D = 1.15,
    TIER_H = 0.55,
    TIERS = 6;
  /* The wall is part of a cylinder that stands on (0, WALL_CZ): radius, half its angle, the height
     of its lower edge and how many cabinets wide. It is bent less than the rows are, so the QR at
     its end still faces the room: it touches the back of the last row in the middle and stands a
     few steps off it at the ends. */
  const STAND_R = TIER_R + (TIERS - 1) * TIER_D + TIER_D / 2,
    WALL_R = 24,
    WALL_CZ = WALL_R - STAND_R - 0.05,
    WALL_A = 0.42,
    WALL_Y = (TIERS - 1) * TIER_H + 1,
    WALL_COLS = 12,
    /* its picture is laid out LW x LH, and the wall is as tall as that makes it */
    LW = 4096,
    LH = 1280,
    WALL_H = (LH / LW) * 2 * WALL_A * WALL_R,
    /* where the host's camera stands and looks: [x, y, z, x, y, z]. It is v24's lobby camera,
       the very pose of the player's lobby (CAMS.lobby): both lobbies are one room seen from one
       place. The screen is taller than that view, so the picture is slid down (see clearCard)
       until the whole screen shows; the angle and the distance stay v24's. */
    HOST_EYE = [0, 7, 14, 0, 1.2, -4],
    /* the middle of the seats the host sees best: [x, z] */
    HOST_SEATS = [0, -6.3];
  /* a piece of that cylinder between two angles (0 is the middle, + is to the host's right), seen
     from inside, with its picture the right way round */
  const wallArc = (r, a0, a1, y0, y1) => {
    const g = new T.CylinderGeometry(
      r,
      r,
      y1 - y0,
      Math.max(4, Math.ceil((a1 - a0) * 56)),
      1,
      true,
      Math.PI - a1,
      a1 - a0
    );
    g.translate(0, (y0 + y1) / 2, 0);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
    return g;
  };
  /* the front of the riser under the screen: charcoal slats, a lighter lip along the top */
  const skirtT = tex(32, 64, (x, w, h) => {
    x.fillStyle = "#34322e";
    x.fillRect(0, 0, w, h);
    x.fillStyle = "#26251f";
    x.fillRect(w - 5, 0, 5, h);
    x.fillStyle = "#4a4741";
    x.fillRect(0, 0, w, 5);
  });
  skirtT.wrapS = T.RepeatWrapping;
  skirtT.repeat.x = 150;
  const rig = new T.Group();
  rig.position.set(0, 0, WALL_CZ);
  rig.visible = false;
  scene.add(rig);
  {
    const ink = new T.MeshBasicMaterial({
        color: C.ink,
        side: T.DoubleSide,
        fog: false,
      }),
      top = WALL_Y + WALL_H;
    /* the housing: an ink frame around the picture, and the back of the cabinets behind it */
    const back = (TIERS - 1) * TIER_H;
    rig.add(
      new T.Mesh(
        wallArc(
          WALL_R + 0.03,
          -WALL_A - 0.008,
          WALL_A + 0.008,
          WALL_Y - 0.17,
          top + 0.17
        ),
        ink
      ),
      new T.Mesh(
        wallArc(
          WALL_R + 0.42,
          -WALL_A - 0.008,
          WALL_A + 0.008,
          back,
          top + 0.17
        ),
        ink
      ),
      /* its foot: the screen stands on a dark stage skirt, the slatted front of the riser that
         carries a video wall, from the level of the last row up to the frame */
      new T.Mesh(
        wallArc(
          WALL_R + 0.03,
          -WALL_A - 0.008,
          WALL_A + 0.008,
          back,
          WALL_Y - 0.17
        ),
        new T.MeshBasicMaterial({ map: skirtT, side: T.BackSide, fog: false })
      ),
      new T.Mesh(
        wallArc(WALL_R, -WALL_A - 0.008, WALL_A + 0.008, back, back + 0.07),
        ink
      )
    );
  }
  const boardT = tex(LW, LH, noop);
  boardT.anisotropy = renderer.capabilities.getMaxAnisotropy();
  /* drawn after the light beams, so the beams never wash the screen out */
  const boardP = new T.Mesh(
    wallArc(WALL_R, -WALL_A, WALL_A, WALL_Y, WALL_Y + WALL_H),
    new T.MeshBasicMaterial({
      map: boardT,
      side: T.BackSide,
      transparent: true,
      depthWrite: true,
      fog: false,
    })
  );
  boardP.renderOrder = 6;
  rig.add(boardP);
  /* each cabinet is dark until it is switched on */
  const cabs = [];
  for (let k = 0; k < WALL_COLS; k++) {
    const a0 = -WALL_A + (k / WALL_COLS) * 2 * WALL_A,
      m = new T.Mesh(
        wallArc(
          WALL_R - 0.02,
          a0,
          a0 + (2 * WALL_A) / WALL_COLS,
          WALL_Y,
          WALL_Y + WALL_H
        ),
        new T.MeshBasicMaterial({
          color: 0x2a2926,
          side: T.BackSide,
          transparent: true,
          fog: false,
        })
      );
    m.renderOrder = 7;
    m.userData.d = Math.abs(k - (WALL_COLS - 1) / 2) * 0.055;
    cabs.push(m);
    rig.add(m);
  }
  const bd = {
    url: "",
    code: "",
    qr: null,
    title: "",
    go: false,
    waiting: true,
    count: 0,
    /* before the room exists the wall asks who is hosting: { heading, label, name, note, busy } */
    ask: null,
  };
  /* the asking wall moves a little: its caret blinks, a new letter pops onto its tile, and while
     the room is being opened a light runs along a row of lamps. askT is the time since the last
     change, askPop how far the newest letter has landed (1 is down), askPhase what was drawn. */
  let askT = 0,
    askPop = 1,
    askPhase = -1;
  /* The wall's picture is laid out LW wide and drawn onto a canvas only a little larger than the
     wall is on screen: a texture much bigger than its picture is blurred on the way down. */
  let boardRes = 0.6;
  function sharpenBoard() {
    if (hang !== REST || camP.distanceToSquared(tp) > 0.05) return;
    const x = Math.sin(WALL_A) * WALL_R,
      z = WALL_CZ - Math.cos(WALL_A) * WALL_R,
      y = WALL_Y + WALL_H / 2;
    va.set(-x, y, z).project(cam);
    vb.set(x, y, z).project(cam);
    const px =
        (Math.hypot(vb.x - va.x, (vb.y - va.y) / aspect) / 2) *
        window.innerWidth *
        renderer.getPixelRatio(),
      res = clamp(Math.ceil((px * 1.25) / LW / 0.05) * 0.05, 0.3, 1.25);
    if (Math.abs(res - boardRes) < 0.075) return;
    boardRes = res;
    sizeBoard();
    drawBoard();
  }
  function sizeBoard() {
    const c = boardT.userData.c;
    boardT.dispose();
    c.width = Math.round(LW * boardRes);
    c.height = Math.round(LH * boardRes);
  }
  sizeBoard();
  /* the dots of the screen, faint enough to be felt and not read */
  const pitch = document.createElement("canvas");
  pitch.width = pitch.height = 24;
  {
    const x = pitch.getContext("2d");
    x.fillStyle = "rgba(45,45,45,.05)";
    x.beginPath();
    x.arc(12, 12, 2.6, 0, 6.2832);
    x.fill();
  }
  /* words that do not fit lose their end, not their width */
  const fitText = (x, text, max) => {
    text = String(text || "");
    if (x.measureText(text).width <= max) return text;
    while (text.length > 1 && x.measureText(text + "...").width > max)
      text = text.slice(0, -1);
    return text.trimEnd() + "...";
  };
  function drawBoard() {
    const x = boardT.userData.c.getContext("2d"),
      W = LW,
      H = LH,
      L = 150,
      spaced = (px) => {
        if ("letterSpacing" in x) x.letterSpacing = px + "px";
      };
    x.setTransform(boardRes, 0, 0, boardRes, 0, 0);
    x.fillStyle = "#fffdf7";
    x.fillRect(0, 0, W, H);
    x.fillStyle = x.createPattern(pitch, "repeat");
    x.fillRect(0, 0, W, H);
    /* the seams between the cabinets */
    x.fillStyle = "rgba(45,45,45,.07)";
    for (let k = 1; k < WALL_COLS; k++)
      x.fillRect((k * W) / WALL_COLS - 1.5, 0, 3, H);
    for (let k = 1; k < 3; k++) x.fillRect(0, (k * H) / 3 - 1.5, W, 3);
    x.textBaseline = "middle";
    x.fillStyle = INK;
    const label = (text, X, y, align) => {
      x.textAlign = align || "left";
      x.font = "700 52px " + BODY;
      x.fillStyle = "#6b6558";
      spaced(10);
      x.fillText(text, X, y);
      spaced(0);
      x.fillStyle = INK;
    };
    /* a card in the theme's way: ink border, and a hard ink shadow under it */
    const card = (X, Y, w, h, r, fill, off, line) => {
      x.fillStyle = INK;
      rr(x, X + off, Y + off, w, h, r);
      x.fill();
      x.fillStyle = fill;
      rr(x, X, Y, w, h, r);
      x.fill();
      x.lineWidth = line;
      x.strokeStyle = INK;
      x.stroke();
    };
    const logo = () => {
      /* the logo, as the site's nav draws it: a tilted yellow tile with a coral tick */
      const T0 = 176;
      x.save();
      x.translate(L + T0 / 2 + 6, 212);
      x.rotate(-0.105);
      card(-T0 / 2, -T0 / 2, T0, T0, 48, "#fde047", 9, 12);
      x.strokeStyle = "#ff6b6b";
      x.lineWidth = 22;
      x.lineCap = x.lineJoin = "round";
      x.beginPath();
      x.moveTo(44, -36);
      x.lineTo(-19, 34);
      x.lineTo(-46, 4);
      x.stroke();
      x.restore();
      x.lineCap = x.lineJoin = "butt";
      x.textAlign = "left";
      x.font = "800 136px " + DISP;
      spaced(-4);
      x.fillText("JovVix", L + T0 + 54, 218);
      spaced(0);
    };
    /* --- before the room opens: the wall asks who is hosting, and spells the name out on the
       same tiles the quiz code will stand on a moment later --- */
    if (bd.ask) {
      const a = bd.ask,
        name = String(a.name || "").slice(0, 12),
        n = name.length,
        /* a narrow window sees only the middle of the wall, so everything is set smaller there */
        k = a.narrow ? 0.72 : 1;
      if (!a.narrow) {
        logo();
        if (a.note) {
          x.font = "700 64px " + BODY;
          const said = fitText(x, a.note, 1700),
            pw = x.measureText(said).width + 120,
            PX = W - L - pw;
          card(PX, 148, pw, 130, 65, "#ffffff", 10, 8);
          x.fillStyle = INK;
          x.textAlign = "left";
          x.fillText(said, PX + 60, 217);
        }
      }
      x.textAlign = "center";
      x.font = "800 " + (a.narrow ? 176 : 210) + "px " + DISP;
      spaced(a.narrow ? -3 : -5);
      x.fillText(
        (a.busy ? a.busyHeading : a.heading) || "",
        W / 2,
        a.narrow ? 430 : 548,
        a.narrow ? 2400 : W - 2 * L
      );
      spaced(0);
      const MID = a.narrow ? 566 : 748;
      if (a.busy) {
        /* working: one light runs along five lamps, there and back */
        const step = RM ? -1 : Math.floor(askT * 7) % 8,
          lit = step < 5 ? step : 8 - step,
          r = 32 * k,
          gap = 118 * k;
        for (let i = 0; i < 5; i++) {
          const on = RM || i === lit,
            cx = W / 2 + (i - 2) * gap;
          x.fillStyle = INK;
          x.beginPath();
          x.arc(cx + 5 * k, MID + 5 * k, r, 0, 6.2832);
          x.fill();
          x.fillStyle = on ? "#fde047" : "#ffffff";
          x.beginPath();
          x.arc(cx, MID, on ? r * 1.18 : r, 0, 6.2832);
          x.fill();
          x.lineWidth = 8 * k;
          x.strokeStyle = INK;
          x.stroke();
        }
      } else if (!a.narrow) label(a.label || "", W / 2, MID, "center");
      /* the name: one tile for every letter typed and none for the ones that are not, so the
         row is as long as the name and stands in the middle. After it, the caret. */
      const TW = 252 * k,
        TH = 330 * k,
        GAP = 24 * k,
        CARET = a.busy ? 0 : 22 * k,
        row =
          n * TW + Math.max(0, n - 1) * GAP + (n && CARET ? GAP : 0) + CARET,
        X0 = (W - row) / 2,
        Y = a.narrow ? 610 : 812;
      for (let i = 0; i < n; i++) {
        const X = X0 + i * (TW + GAP),
          /* the newest letter lands with one small overshoot */
          u = i === n - 1 && askPop < 1 ? askPop : 1,
          sc =
            u < 1
              ? 0.62 +
                0.38 * (1 + 2.6 * Math.pow(u - 1, 3) + 1.6 * Math.pow(u - 1, 2))
              : 1;
        x.save();
        x.translate(X + TW / 2, Y + TH / 2);
        x.scale(sc, sc);
        card(
          -TW / 2,
          -TH / 2,
          TW,
          TH,
          42 * k,
          "#fde047",
          17 * k,
          a.narrow ? 9 : 11
        );
        x.fillStyle = INK;
        x.textAlign = "center";
        x.font = "800 " + Math.round(190 * k) + "px " + DISP;
        x.fillText(name[i], 0, 10 * k, TW - 44 * k);
        x.restore();
      }
      if (CARET && (RM || Math.floor(askT * 1.9) % 2 === 0)) {
        x.fillStyle = INK;
        rr(x, X0 + row - CARET, Y + TH * 0.1, CARET, TH * 0.8, CARET / 2);
        x.fill();
      }
      boardT.needsUpdate = true;
      return;
    }
    /* --- left two thirds, set on one grid: a header that says what is on and how full the room
       is, a rule under it, then where to go and the code. Every row starts on the same margin and
       runs the width of the picture, so the words bend with the screen they are on. --- */
    const SPLIT_X = 2800,
      R = SPLIT_X - L;
    {
      /* what is on tonight: the first and largest thing the room reads. The name takes the whole
         row; a long one is set smaller before it is ever cut. */
      const name = bd.title || "Live quiz";
      let size = 216;
      label("NOW HOSTING", L, 92);
      spaced(-4);
      do {
        x.font = "800 " + size + "px " + DISP;
        size -= 8;
      } while (size > 118 && x.measureText(name).width > R - L);
      x.fillText(fitText(x, name, R - L), L, 238);
      spaced(0);
      /* the rule under the header runs the whole width and bends with the top of the screen */
      x.fillRect(L, 384, R - L, 8);

      /* the room, in one line: nobody yet, or how many */
      const said = bd.waiting
        ? "Waiting for the first player"
        : bd.count + (bd.count === 1 ? " player" : " players") + " in the room";
      x.font = "700 60px " + BODY;
      const pw = x.measureText(said).width + 168,
        PX = R - pw,
        PY = 482;
      card(PX, PY, pw, 124, 62, bd.waiting ? "#ffffff" : "#b8f2d0", 10, 8);
      x.fillStyle = bd.waiting ? "#ff6b6b" : "#22c55e";
      x.beginPath();
      x.arc(PX + 66, PY + 62, 19, 0, 6.2832);
      x.fill();
      x.lineWidth = 6;
      x.stroke();
      x.fillStyle = INK;
      x.textAlign = "left";
      x.fillText(said, PX + 108, PY + 66);

      label("JOIN AT", L, 474);
      x.font = "700 118px " + BODY;
      x.fillText(bd.url || "", L, 574, PX - L - 80);

      /* six tiles, in the join ticket's 3 + 3 grouping */
      const TW = 218,
        TH = 318,
        GAP = 22,
        SPLIT = 64,
        Y = 798,
        code = String(bd.code || "");
      label("QUIZ CODE", L, 728);
      for (let i = 0; i < 6; i++) {
        const X = L + i * (TW + GAP) + (i > 2 ? SPLIT - GAP : 0);
        card(X, Y, TW, TH, 38, code[i] ? "#fde047" : "#fdf2a5", 15, 10);
        if (code[i]) {
          x.fillStyle = INK;
          x.textAlign = "center";
          x.font = "800 196px " + DISP;
          x.fillText(code[i], X + TW / 2, Y + TH / 2 + 9);
        }
      }
      /* beside the code: the three steps, on the tiles' own height */
      const TX = L + TW * 6 + GAP * 4 + SPLIT + 150,
        steps = ["Open the link", "Type the code", "Pick your name"];
      label("HOW TO JOIN", TX, 728);
      steps.forEach((text, k) => {
        const cy = Y + 50 + k * 109;
        x.fillStyle = INK;
        x.beginPath();
        x.arc(TX + 42, cy, 42, 0, 6.2832);
        x.fill();
        x.fillStyle = "#fde047";
        x.textAlign = "center";
        x.font = "800 46px " + DISP;
        x.fillText(String(k + 1), TX + 42, cy + 4);
        x.fillStyle = INK;
        x.textAlign = "left";
        x.font = "600 66px " + BODY;
        x.fillText(text, TX + 112, cy + 4, R - TX - 112);
      });
    }
    /* --- right third: the QR, the one yellow panel of the wall, with room around the code so a
       phone can read it from the back of a hall --- */
    {
      x.fillStyle = "#fde047";
      x.fillRect(SPLIT_X, 0, W - SPLIT_X, H);
      x.fillStyle = x.createPattern(pitch, "repeat");
      x.fillRect(SPLIT_X, 0, W - SPLIT_X, H);
      x.fillStyle = INK;
      x.fillRect(SPLIT_X - 6, 0, 12, H);
      const Q = Math.min(1030, H - 250),
        QX = (SPLIT_X + W) / 2 - Q / 2,
        QY = (H - Q) / 2 + 44;
      x.textAlign = "center";
      x.font = "800 72px " + DISP;
      spaced(6);
      x.fillText("SCAN TO JOIN", QX + Q / 2, QY - 78);
      spaced(0);
      card(QX, QY, Q, Q, 52, "#ffffff", 18, 12);
      if (bd.qr && bd.qr.width) {
        /* whole pixels per module keep the code sharp; a small canvas has to smooth it */
        x.imageSmoothingEnabled = boardRes < 0.7;
        x.imageSmoothingQuality = "high";
        x.drawImage(bd.qr, QX + 62, QY + 62, Q - 124, Q - 124);
        x.imageSmoothingEnabled = true;
      }
    }
    boardT.needsUpdate = true;
  }
  drawBoard();
  if (document.fonts && document.fonts.load)
    Promise.all([
      document.fonts.load("700 40px " + BODY),
      document.fonts.load("800 40px " + DISP),
    ])
      .then(() => !dead && drawBoard())
      .catch(noop);

  /* the wall: dark, switching on, lit, or switching off */
  const AWAY = 0,
    DROP = 1,
    REST = 2,
    LIFT = 3,
    GONE = 4;
  let hang = AWAY,
    hangT = 0,
    /* seconds since the wall was switched on; below 0 it is dark */
    bootT = -1,
    /* seconds since it was switched off again; below 0 it is not */
    offT = -1,
    hostU = 0;

  /* name tags: a small paper label that keeps its size on screen however far the player sits */
  function makeTag(W) {
    W = W || 384;
    const t = tex(W, 112, noop),
      sp = new T.Sprite(
        new T.SpriteMaterial({
          map: t,
          transparent: true,
          depthTest: false,
          depthWrite: false,
          fog: false,
          sizeAttenuation: false,
        })
      );
    sp.center.set(0.5, -0.3);
    sp.scale.set(W * 0.0005, 0.056, 1);
    sp.renderOrder = 30;
    sp.visible = false;
    sp.userData = { t, W, text: "" };
    scene.add(sp);
    return sp;
  }
  /* `fill` null writes the words alone, with no paper behind them */
  function paintTag(sp, text, fill, size) {
    const u = sp.userData,
      W = u.W;
    if (u.text === text + fill) return;
    u.text = text + fill;
    const x = u.t.userData.c.getContext("2d");
    x.clearRect(0, 0, W, 112);
    x.font = fill === null ? "600 " + size + "px " + BODY : "700 42px " + DISP;
    const w = Math.min(W - 16, x.measureText(text).width + 56),
      l = (W - w) / 2;
    if (fill !== null) {
      x.fillStyle = fill || "#fff";
      rr(x, l, 6, w, 100, 24);
      x.fill();
      x.lineWidth = 7;
      x.strokeStyle = INK;
      x.stroke();
    }
    x.fillStyle = fill === null ? "#6b6558" : INK;
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText(text, W / 2, 60, W - 68);
    u.t.needsUpdate = true;
  }
  /* Every seated player wears a name plate: a paper label on the front of the ball, sized by the
     world, so a name is as near or as far as its player. One per seat, made when first needed. */
  const plates = new Map(),
    /* the one plate that is not a seat's: "You", in the player's lobby */
    YOU = -1;
  function plateFor(i) {
    let sp = plates.get(i);
    if (sp) return sp;
    const t = tex(512, 152, noop);
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    sp = new T.Sprite(
      new T.SpriteMaterial({ map: t, transparent: true, depthWrite: false })
    );
    sp.scale.set(1.18, 0.35, 1);
    sp.renderOrder = 8;
    sp.visible = false;
    sp.userData = { t, text: "" };
    scene.add(sp);
    plates.set(i, sp);
    return sp;
  }
  function paintPlate(sp, text, fill) {
    const u = sp.userData;
    if (u.text === text + fill) return;
    u.text = text + fill;
    const x = u.t.userData.c.getContext("2d");
    x.clearRect(0, 0, 512, 152);
    x.font = "700 74px " + BODY;
    const w = Math.min(496, x.measureText(text).width + 72),
      l = (512 - w) / 2;
    x.fillStyle = fill;
    rr(x, l, 10, w, 132, 36);
    x.fill();
    x.lineWidth = 10;
    x.strokeStyle = INK;
    x.stroke();
    x.fillStyle = INK;
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText(text, 256, 80, w - 44);
    u.t.needsUpdate = true;
  }
  /* above them, for a moment, the larger name of a newcomer */
  const greetTags = [0, 1, 2].map(() => makeTag());
  /* a newcomer's name stands over the seat for a moment once they have landed */
  function greet(seat, p) {
    const sp = greetTags.reduce((a, b) =>
      (a.userData.life || 0) <= (b.userData.life || 0) ? a : b
    );
    /* names that arrive together stand one above the other, so none hides the next */
    const row = greetTags.filter((o) => o !== sp && o.userData.life > 2).length;
    sp.center.set(0.5, -0.3 - row * 1.12);
    paintTag(sp, p.name || "Player", tagFill(p));
    sp.userData.seat = seat;
    sp.userData.host = !!p.host;
    sp.userData.life = 3.2;
    sp.userData.wait = 1;
  }
  const tagFill = (p) => (p && p.host ? "#fde047" : "#fff");
  const overSeat = (sp, i, lift) => {
    const st = seats[i];
    sp.position.set(st.x, st.y + 0.36 + (lift || 0), st.z);
  };
  /* everything the host lobby adds to the stage, once a frame */
  function hostShow(dt, on) {
    if (!on) {
      hang = AWAY;
      bootT = offT = -1;
      rig.visible = false;
      greetTags.forEach((sp) => {
        sp.visible = false;
        sp.userData.life = 0;
      });
      return;
    }
    /* the wall is switched on once it has something to say (who is hosting, or the room's code)
       and the camera has arrived */
    if (hang === GONE && !bd.go) hang = AWAY;
    if (hang === AWAY) {
      bootT = offT = -1;
      if (!bd.go && (bd.code || bd.ask) && camP.distanceToSquared(tp) < 6) {
        hang = RM ? REST : DROP;
        bootT = RM ? 9 : 0;
        if (!RM) sfx("screen", { k: 2, x: 0 });
      }
    } else if (hang === DROP) {
      bootT += dt;
      if (bootT > 0.9) hang = REST;
    } else if (hang === REST) bootT += dt;
    else if (hang === LIFT) {
      hangT += dt;
      if (hangT > 0.12) {
        offT = RM ? 9 : Math.max(0, offT) + dt;
        if (offT > 0.7) hang = GONE;
      }
    }
    rig.visible = true;
    /* the asking wall: redrawn only on the frames where its picture changes */
    if (bd.ask && !RM) {
      askT += dt;
      const landing = askPop < 1,
        phase = bd.ask.busy ? Math.floor(askT * 7) : Math.floor(askT * 1.9);
      if (landing) askPop = Math.min(1, askPop + dt / 0.22);
      if (landing || phase !== askPhase) {
        askPhase = phase;
        drawBoard();
      }
    }
    /* The cabinets come on one after another from the middle: each flickers, then holds. They go
       off the other way, from the ends in. */
    const far = ((WALL_COLS - 1) / 2) * 0.055;
    for (let k = 0; k < WALL_COLS; k++) {
      const m = cabs[k],
        u = bootT < 0 ? -1 : (bootT - m.userData.d) / 0.22,
        on =
          u < 0
            ? 1
            : u < 0.28
              ? 0.45
              : u < 0.5
                ? 0.88
                : clamp(1 - (u - 0.5) * 2, 0, 1) * 0.5,
        off = offT < 0 ? 0 : clamp((offT - (far - m.userData.d)) / 0.12, 0, 1),
        o = Math.max(on, off);
      m.visible = o > 0.01;
      m.material.opacity = o;
    }
    /* the wall says how full the room is */
    const count = rosterKeys.size,
      waiting = count === 0;
    if (waiting !== bd.waiting || count !== bd.count) {
      bd.waiting = waiting;
      bd.count = count;
      if (!bd.go) drawBoard();
    }
    sharpenBoard();
    greetTags.forEach((sp) => {
      const u = sp.userData;
      if (!(u.life > 0)) return (sp.visible = false);
      /* the seat may have been given up, or handed to someone else */
      if (seatKey[u.seat] == null) {
        u.life = 0;
        return (sp.visible = false);
      }
      if (u.wait && seats[u.seat].a < 0.8) return (sp.visible = false);
      if (u.wait) {
        u.wait = 0;
        const st = seats[u.seat];
        burst(wp.set(st.x, st.y + 0.5, st.z), 14, 0.45);
        sfx("greet", { x: panOf(st.x, st.y, st.z), host: u.host });
      }
      u.life -= dt;
      sp.visible = true;
      sp.material.opacity = clamp(u.life * 3, 0, 1);
      overSeat(sp, u.seat, 0.1);
    });
  }

  /* crowd: one instanced clay ball per player, seated in an amphitheatre.
     Each row sits on its rail: a seat's y is the top of the rail plus the ball's outline radius,
     so a resting ball touches its surface and its idle bob only ever lifts it off. */
  const RAIL_R = 0.045,
    RAIL_Y = 0.03,
    TOK_R = 0.335,
    ME_R = 0.485;
  const seats = [];
  for (let r = 0; r < 6; r++) {
    const R = 6.3 + r * 1.15,
      n = 16 + r * 4;
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (i / (n - 1) - 0.5) * Math.PI * 1.02;
      seats.push({
        x: Math.cos(a) * R,
        y: r * 0.55 + RAIL_Y + RAIL_R + TOK_R,
        z: Math.sin(a) * R,
        a: 0,
        ph: Math.random() * 6.28,
        row: r,
        col: i,
        cols: n,
      });
    }
    const rail = new T.TorusGeometry(R, RAIL_R, 6, 90, Math.PI * 1.02);
    rail.rotateZ(-Math.PI * 0.01);
    rail.rotateX(-Math.PI / 2);
    const rm = new T.Mesh(
      rail,
      new T.MeshBasicMaterial({ color: C.ink, transparent: true, opacity: 0.3 })
    );
    rm.position.y = r * 0.55 + RAIL_Y;
    scene.add(rm);
  }
  const NT = seats.length,
    /* the middle of the front row */
    FRONT_R = 6.3,
    FRONT_Y = RAIL_Y + RAIL_R + TOK_R;
  /* In the lobby every ball is a real player, so they sit where they are seen best: the front row
     first, the one nearest the floor and the camera, from its middle outwards, then the row behind
     it, and so on back. (A seat one of the page's cards would cut is skipped, see below.)
     seats[i].rank is that seat's place in the queue; the first clear one is yours. */
  const rankOrder = [];
  for (let row = 0; row < 6; row++) {
    const inRow = seats.map((s, i) => i).filter((i) => seats[i].row === row),
      mid = (inRow.length - 1) / 2;
    inRow
      .sort(
        (a, b) =>
          Math.abs(seats[a].col - mid) - Math.abs(seats[b].col - mid) ||
          seats[a].col - seats[b].col
      )
      .forEach((i) => rankOrder.push(i));
  }
  rankOrder.forEach((i, k) => (seats[i].rank = k));
  /* Seats one of the page's cards would cut are left empty. The page lists its cards in S.cover as
     [left, top, right, bottom] in pixels; a seat is clear when its ball stands wholly outside all of them.
     A seat needs a wider gap to become clear than to stay clear, so the pointer's small camera sway does
     not make balls come and go. */
  const seatClear = new Uint8Array(NT).fill(1),
    seatOn = new Uint8Array(NT),
    seatCrowd = new Uint8Array(NT);
  /* The house behind the reports: every second seat of every row, the same on both sides, so it is
     filled without being packed. The players of the report in front take the seats between them,
     from the middle outwards. `turn` is a seat's place in that order; -1: its ball is always there. */
  const REPORT_PLAYERS = 18; // the most of them who come in, or a big quiz would pack the house
  for (let row = 0, base = 0, turn = 0; base < seats.length; row++) {
    const n = Math.min(16 + row * 4, seats.length - base);
    for (let off = n / 2 - 1; off >= 0; off--)
      [base + off, base + n - 1 - off].forEach((i) => {
        seats[i].turn = (off + row) % 2 ? turn++ : -1;
      });
    base += n;
  }
  /* Inside a report the house is as calm as on the reports list: the same seats are taken. Its players
     get those first, the front row's from the middle outwards, and seats between only when there are
     more of them than that. seats[i].guest is a seat's place in that queue. */
  const guests = rankOrder
    .filter((i) => seats[i].turn < 0)
    .concat(rankOrder.filter((i) => seats[i].turn >= 0));
  guests.forEach((i, k) => (seats[i].guest = k));
  /* The host lobby seats named players (S.roster). The room fills row by row from the front one,
     where a player and a name are largest, and each row from the seats the host sees best
     outwards. seatKey[i] is who sits in seat i. */
  const hostOrder = seats
      .map((seat, i) => {
        const dx = seat.x - HOST_EYE[0],
          dz = seat.z - HOST_EYE[2],
          /* measured from the part of the rows that stands clear of the board, left of it */
          off =
            Math.atan2(dx, -dz) -
            Math.atan2(
              HOST_SEATS[0] - HOST_EYE[0],
              HOST_EYE[2] - HOST_SEATS[1]
            );
        return {
          i,
          k: seat.row + Math.abs(off) * 0.9 + ((i * 37) % 11) * 0.003,
        };
      })
      .sort((a, b) => a.k - b.k)
      .map((o) => o.i),
    seatKey = new Array(NT).fill(null),
    seatedAt = new Map(),
    rosterKeys = new Map(),
    greeted = new Set();
  let rosterRef = null,
    hadRoster = false,
    cheer = 0;
  /* How much of a ball may be drawn at height y: nothing once it would touch one of the page's words,
     all of it from 10px off, as near as a seat that is taken may be. Asked on every frame, for the camera moves while the list scrolls. */
  const clearOfWords = (s, y, words) => {
    vD.set(s.x, y, s.z).applyMatrix4(cam.matrixWorldInverse);
    if (vD.z > -0.1) return 1;
    const h = window.innerHeight,
      r =
        ((TOK_R * cam.projectionMatrix.elements[5] * h) / 2 / vD.z ** 2) *
        vD.length();
    vD.applyMatrix4(cam.projectionMatrix);
    const x = ((vD.x + 1) / 2) * window.innerWidth,
      top = ((1 - vD.y) / 2) * h;
    let gap = 24;
    for (const q of words)
      gap = Math.min(
        gap,
        Math.hypot(
          Math.max(q[0] - x, x - q[2], 0),
          Math.max(q[1] - top, top - q[3], 0)
        ) - r
      );
    return smooth(clamp((gap - 2) / 8, 0, 1));
  };
  let coverTick = 0,
    mySeat = -1,
    myColor = null;
  const seatColor = (i) => CROWD[(i * 7 + (i % 3)) % CROWD.length];
  const tok = new T.InstancedMesh(
    new T.SphereGeometry(0.3, 36, 26),
    std(0xffffff, { clearcoat: 0.5, roughness: 0.5 }),
    NT
  );
  const tokE = new T.InstancedMesh(
    new T.SphereGeometry(TOK_R, 36, 26),
    inkMat,
    NT
  );
  tokE.frustumCulled = false;
  scene.add(tokE);
  /* eyes lie on the ball as two ink ovals, each with a speck of light, so a ball seen from the side
     keeps a clean outline */
  const eyes = new T.InstancedMesh(
    new T.SphereGeometry(0.046, 16, 12),
    new T.MeshBasicMaterial({ color: C.ink }),
    NT * 2
  );
  const glints = new T.InstancedMesh(
    new T.SphereGeometry(0.013, 8, 6),
    new T.MeshBasicMaterial({ color: 0xffffff }),
    NT * 2
  );
  seats.forEach((s, i) => tok.setColorAt(i, col.set(seatColor(i))));
  tok.frustumCulled = eyes.frustumCulled = glints.frustumCulled = false;
  scene.add(tok, eyes, glints);
  const LAND_1 = 1 / 2.75,
    LAND_2 = 2 / 2.75;
  const vS = new V3();
  const panOf = (x, y, z) => clamp(vS.set(x, y, z).project(cam).x, -1, 1);
  const bounce = (x) => {
    const n = 7.5625,
      d = 2.75;
    if (x < 1 / d) return n * x * x;
    if (x < 2 / d) return n * (x -= 1.5 / d) * x + 0.75;
    if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + 0.9375;
    return n * (x -= 2.625 / d) * x + 0.984375;
  };

  /* ---------- podium ---------- */
  const pod = new T.Group();
  pod.position.set(19, 0, -8);
  scene.add(pod);
  const podPlat = platform(19, -8, 5.2);
  const PH = [2.0, 2.9, 1.4],
    PX = [-2.05, 0, 2.05],
    PC = [C.salmon, C.sun, C.mint],
    PN = ["2", "1", "3"],
    PORD = [1, 2, 0];
  const pillars = PX.map((x, i) => {
    const g = new T.Group();
    g.position.set(x, 0.062, 0);
    pod.add(g);
    const foot = new T.Mesh(
      new T.RingGeometry(0.86, 0.975, 64),
      new T.MeshBasicMaterial({ color: C.ink })
    );
    foot.rotation.x = -Math.PI / 2;
    foot.position.y = -0.004;
    foot.renderOrder = 5;
    g.add(foot);
    const p = new T.Mesh(
      new T.CylinderGeometry(0.88, 0.88, 1, 48).translate(0, 0.5, 0),
      std(PC[i])
    );
    g.add(p);
    p.add(
      edge(new T.CylinderGeometry(0.93, 0.93, 1.012, 48).translate(0, 0.506, 0))
    );
    const n = plane(
      0.95,
      0.95,
      tex(128, 128, (c) => {
        c.fillStyle = INK;
        c.font = "800 96px " + DISP;
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillText(PN[i], 64, 70);
      })
    );
    n.position.z = 0.9;
    g.add(n);
    const w = new T.Group();
    w.add(
      new T.Mesh(new T.SphereGeometry(0.49, 24, 18), std(CROWD[[3, 0, 7][i]])),
      edge(new T.SphereGeometry(0.535, 24, 18))
    );
    [-0.17, 0.17].forEach((ex) => {
      const e = new T.Mesh(
        new T.SphereGeometry(0.07, 8, 8),
        new T.MeshBasicMaterial({ color: C.ink })
      );
      e.position.set(ex, 0.1, 0.52);
      w.add(e);
    });
    g.add(w);
    return { g, p, n, w, h: PH[i], ord: PORD[i] };
  });
  const cupPts = [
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
  ].map((p) => new T.Vector2(p[0], p[1]));
  const cup = new T.Mesh(
    new T.LatheGeometry(cupPts, 36),
    std(C.sun, {
      side: T.DoubleSide,
      metalness: 0.55,
      roughness: 0.22,
      envMapIntensity: 1.1,
    })
  );
  pod.add(cup);
  cup.add(
    edge(
      new T.LatheGeometry(
        cupPts.map((p) => new T.Vector2(p.x + (p.x > 0 ? 0.045 : 0), p.y)),
        36
      )
    )
  );
  const cupGlow = glow(C.sun, 6, 0.4);
  pod.add(cupGlow);
  let rise = 0;

  /* ---------- AI orb ---------- */
  const orb = new T.Group();
  orb.position.set(-24, 3, 4);
  scene.add(orb);
  const orbPlat = platform(-24, 4, 4.2);
  const coreG = new T.IcosahedronGeometry(1.5, 6),
    coreBase = coreG.attributes.position.array.slice();
  const core = new T.Mesh(
    coreG,
    std(C.mint, {
      flatShading: true,
      emissive: C.green,
      emissiveIntensity: 0.12,
    })
  );
  orb.add(core);
  const shell = new T.Mesh(
    new T.IcosahedronGeometry(2.35, 1),
    new T.MeshBasicMaterial({
      color: C.ink,
      wireframe: true,
      transparent: true,
      opacity: 0.55,
    })
  );
  orb.add(shell);
  orb.add(glow(C.sun, 9, 0.3));
  const chips = [];
  for (let i = 0; i < 14; i++) {
    const m = new T.Mesh(rbox(0.56, 0.36, 0.08, 0.08), std(PAL[i % 4]));
    m.add(rboxE(0.56, 0.36, 0.08, 0.08));
    m.userData = {
      r: 3 + (i % 3) * 0.45,
      a: (i / 14) * 6.28,
      tilt: (i % 5) * 0.35 - 0.7,
      sp: 0.35 + (i % 4) * 0.08,
    };
    orb.add(m);
    chips.push(m);
  }
  let orbBusy = 0,
    orbBusyT = 0;

  /* ---------- join portal ---------- */
  const portal = new T.Group();
  portal.position.set(0, 3.2, -34);
  scene.add(portal);
  const portalPlat = platform(0, -34, 5);
  const rings = [
    [2.75, C.ink],
    [2.2, C.coral],
    [1.65, C.sun],
  ].map(([r, c], i) => {
    const m = new T.Mesh(
      new T.TorusGeometry(r, 0.08, 12, 120),
      new T.MeshBasicMaterial({ color: c })
    );
    portal.add(m);
    m.userData.i = i;
    return m;
  });
  const pGlow = glow(C.sun, 8, 0.45);
  portal.add(pGlow);
  const cubes = [];
  for (let i = 0; i < 6; i++) {
    const g = new T.Group();
    g.position.set((i - 2.5) * 0.98, -2.62, 0.6);
    const m = new T.Mesh(rbox(0.78, 0.78, 0.6, 0.14), std(C.panel));
    g.add(m, rboxE(0.78, 0.78, 0.6, 0.14));
    const t = tex(128, 128, noop),
      p = plane(0.74, 0.74, t);
    p.position.z = 0.395;
    g.add(p);
    g.userData = { m, t, d: "", pop: 0 };
    portal.add(g);
    cubes.push(g);
  }

  /* ---------- quiz library tunnel ---------- */
  const tun = new T.Group();
  tun.position.set(30, 4, -30);
  scene.add(tun);
  const QZ = JV.quizzes,
    CATC = JV.catColor;
  const cards = [];
  for (let i = 0; i < 34; i++) {
    const q = QZ[i % QZ.length],
      c = CATC[q.cat] || "#e4dff4";
    const t = tex(256, 336, (x) => {
      x.fillStyle = "#fff";
      rr(x, 8, 20, 240, 308, 14);
      x.fill();
      x.lineWidth = 7;
      x.strokeStyle = INK;
      x.stroke();
      x.fillStyle = c;
      rr(x, 24, 40, 208, 170, 8);
      x.fill();
      x.lineWidth = 4;
      x.stroke();
      x.fillStyle = INK;
      x.font = "800 84px " + DISP;
      x.textAlign = "center";
      x.textBaseline = "middle";
      x.fillText(q.mono, 128, 128);
      x.fillStyle = "#f8a1a3";
      x.fillRect(96, 6, 64, 26);
      x.fillStyle = INK;
      x.font = "600 21px " + DISP;
      const w = q.title.split(" ");
      let l1 = "",
        l2 = "";
      w.forEach((s) => {
        if ((l1 + " " + s).length < 15 && !l2) l1 += (l1 ? " " : "") + s;
        else l2 += (l2 ? " " : "") + s;
      });
      x.fillText(l1, 128, l2 ? 252 : 268);
      if (l2) x.fillText(l2.slice(0, 16), 128, 284);
    });
    const m = plane(2.3, 3.0, t, {
      side: T.DoubleSide,
      depthWrite: true,
      alphaTest: 0.5,
    });
    const a = i * 0.82,
      R = 5.5;
    m.position.set(Math.cos(a) * R, Math.sin(a) * R, -i * 1.25);
    m.userData = { a, base: m.position.clone() };
    tun.add(m);
    cards.push(m);
  }
  for (let i = 0; i < 9; i++) {
    const r = new T.Mesh(
      new T.TorusGeometry(8.2, 0.03, 6, 80),
      new T.MeshBasicMaterial({
        color: C.ink,
        transparent: true,
        opacity: 0.22,
      })
    );
    r.position.z = -i * 5.2;
    tun.add(r);
  }

  /* ---------- report bars ---------- */
  const wheelPlat = platform(
    70,
    -12,
    10.5
  ); /* the wheel's stage on the public quizzes page */
  const barsG = new T.Group();
  barsG.position.set(-30, 0.062, -28);
  scene.add(barsG);
  const barsPlat = platform(-30, -28, 8);
  const bars = [];
  for (let i = 0; i < 10; i++) {
    const m = new T.Mesh(
      new T.BoxGeometry(0.82, 1, 0.82).translate(0, 0.5, 0),
      std(C.mint, { emissive: C.mint, emissiveIntensity: 0 })
    );
    m.add(edge(new T.BoxGeometry(0.98, 1.012, 0.98).translate(0, 0.506, 0)));
    m.position.x = (i - 4.5) * 1.22;
    m.scale.y = 0.01;
    m.userData = { h: 0.3 + ((i * 37) % 10) / 12, hi: 0 };
    barsG.add(m);
    bars.push(m);
  }
  let barHi = -1;
  function barColors() {
    bars.forEach((b) => {
      const v = b.userData.h,
        c = v >= 0.7 ? C.green : v >= 0.4 ? C.sun : C.coral;
      b.material.color.set(c);
      b.material.emissive.set(c);
    });
  }
  barColors();

  /* ---------- atmosphere ---------- */
  const coneAlpha = tex(8, 128, (x) => {
    const g = x.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, "#fff");
    g.addColorStop(1, "#000");
    x.fillStyle = g;
    x.fillRect(0, 0, 8, 128);
  });
  const cones = [
    [-7, 15, -3, C.sun],
    [7, 15, -3, C.salmon],
    [0, 16, -9, C.sun],
    [19, 13, -8, C.sun],
    [-24, 13, 4, C.sun],
    [0, 13, -34, C.salmon],
    [66, 15, -14, C.sun],
    [75, 15, -13, C.salmon],
  ].map(([x, y, z, c], i) => {
    const g = new T.ConeGeometry(3.4, 16, 32, 1, true);
    g.translate(0, -8, 0);
    const m = new T.Mesh(
      g,
      new T.MeshBasicMaterial({
        color: c,
        transparent: true,
        opacity: 0.3,
        alphaMap: coneAlpha,
        depthWrite: false,
        side: T.DoubleSide,
      })
    );
    m.position.set(x, y, z);
    m.userData.ph = i * 1.7;
    scene.add(m);
    return m;
  });
  /* the host lobby's own two lamps, over the rows of players */
  const hostCones = cones.slice(0, 2).map((c, i) => {
    const m = c.clone();
    m.material = c.material.clone();
    m.material.color.set(i ? C.salmon : C.sun);
    m.position.set(i ? -3 : -9.5, 15.5, i ? -10.5 : -5);
    m.userData.ph = 2.3 + i * 2.1;
    m.visible = false;
    scene.add(m);
    return m;
  });
  const DN = 1300,
    dpos = new Float32Array(DN * 3);
  for (let i = 0; i < DN; i++) {
    dpos[i * 3] = (Math.random() - 0.5) * 100;
    dpos[i * 3 + 1] = Math.random() * 18;
    dpos[i * 3 + 2] = 24 - Math.random() * 104;
  }
  const dg = new T.BufferGeometry();
  dg.setAttribute("position", new T.BufferAttribute(dpos, 3));
  const dust = new T.Points(
    dg,
    new T.PointsMaterial({
      color: C.ink,
      size: 0.07,
      map: glowTex,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
    })
  );
  scene.add(dust);

  /* confetti pool */
  const CN = 320,
    conf = new T.InstancedMesh(
      new T.PlaneGeometry(0.13, 0.22),
      new T.MeshBasicMaterial({ side: T.DoubleSide }),
      CN
    );
  const cf = [];
  for (let i = 0; i < CN; i++) {
    cf.push({
      p: new V3(0, -50, 0),
      v: new V3(),
      r: new V3(),
      w: new V3(),
      life: 0,
    });
    conf.setColorAt(i, col.set(CROWD[i % CROWD.length]));
  }
  conf.frustumCulled = false;
  scene.add(conf);
  let cfi = 0;
  function burst(p, n, power) {
    if (RM) return;
    power = power || 1;
    for (let k = 0; k < n; k++) {
      const c = cf[(cfi = (cfi + 1) % CN)];
      c.p.copy(p);
      c.v.set(
        (Math.random() - 0.5) * 7 * power,
        (4 + Math.random() * 7) * power,
        (Math.random() - 0.5) * 7 * power
      );
      c.r.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      c.w.set(
        Math.random() * 10 - 5,
        Math.random() * 10 - 5,
        Math.random() * 10 - 5
      );
      c.life = 2.2 + Math.random();
    }
  }

  /* ---------- home, "The data stays": the studio's big screen, still on after the show ----------
     One screen, hung on two ropes from the rig like the host's board, over the back of the empty stage.
     It comes down when its section is pinned and is hauled away after. Each feature is a channel:
     S.dataK (set by the page) says which one plays, a new one wipes across the last, and one of
     six lamps under the picture lights. The screen never moves towards the reader; the camera does. */
  const SW = 6.2,
    SH = SW * (352 / 512),
    /* where it hangs: over the front row, facing the camera */
    SX = 0,
    SY = 4,
    SZ = -5.4,
    LAMP_H = 0.46,
    SCR_DROP = 13,
    scrG = new T.Group();
  scrG.visible = false;
  scene.add(scrG);
  const K = {
    SUN: "#fde047",
    SOFT: "#fdf2a5",
    CORAL: "#ff6b6b",
    SAL: "#f8a1a3",
    MINT: "#d1fae5",
    GREEN: "#43b581",
    LAV: "#e4dff4",
    PURP: "#8a7bb8",
  };
  const FEAT = [
    ["Reports dashboard", K.SUN],
    ["Per-player analysis", K.SAL],
    ["Combined reports", K.MINT],
    ["PDF export", K.CORAL],
    ["Share with permissions", K.LAV],
    ["Multi-quiz rooms", K.SOFT],
  ];
  const QACC = [0.88, 0.71, 0.42, 0.63, 0.29, 0.92, 0.54, 0.77, 0.38, 0.66];
  const E = (u) => smooth(u);
  function face2d(x, cx, cy, r, color) {
    x.beginPath();
    x.arc(cx, cy, r, 0, 6.283);
    x.fillStyle = color;
    x.fill();
    x.lineWidth = 5;
    x.strokeStyle = INK;
    x.stroke();
    x.fillStyle = INK;
    [-0.32, 0.32].forEach((d) => {
      x.beginPath();
      x.arc(cx + d * r, cy - r * 0.08, r * 0.1, 0, 6.283);
      x.fill();
    });
  }
  function box(x, X, Y, W, H, R, fill, lw) {
    rr(x, X, Y, W, H, R);
    if (fill) {
      x.fillStyle = fill;
      x.fill();
    }
    x.lineWidth = lw || 5;
    x.strokeStyle = INK;
    x.stroke();
  }
  function drawScreen(k, x, t) {
    x.textBaseline = "middle";
    x.textAlign = "left";
    x.fillStyle = "#fff";
    x.fillRect(0, 0, 512, 352);
    x.fillStyle = FEAT[k][1];
    x.fillRect(0, 0, 512, 62);
    x.fillStyle = INK;
    x.fillRect(0, 60, 512, 5);
    x.fillStyle = k === 3 ? "#fff" : INK;
    x.font = "700 28px " + DISP;
    x.fillText(FEAT[k][0], 22, 32);
    x.fillStyle = INK;
    if (k === 0) {
      /* numbers count up, bars grow */
      const e = E(t / 0.9);
      [
        ["Players", Math.round(24 * e)],
        ["Correct", Math.round(62 * e) + "%"],
        ["Avg. time", (6.4 * e).toFixed(1) + "s"],
      ].forEach((s, i) => {
        box(x, 20 + i * 160, 82, 150, 82, 12, i === 0 ? K.SOFT : "#fff");
        x.fillStyle = "#555";
        x.font = "600 17px " + DISP;
        x.fillText(s[0], 34 + i * 160, 104);
        x.fillStyle = INK;
        x.font = "800 34px " + DISP;
        x.fillText(s[1], 34 + i * 160, 138);
      });
      QACC.forEach((v, i) => {
        const h = v * 130 * E((t - 0.25 - i * 0.05) / 0.6);
        x.fillStyle = v >= 0.7 ? K.GREEN : v >= 0.4 ? K.SUN : K.CORAL;
        x.fillRect(26 + i * 47, 330 - h, 36, h);
        x.lineWidth = 4;
        x.strokeStyle = INK;
        x.strokeRect(26 + i * 47, 330 - h, 36, h);
      });
      x.fillStyle = INK;
      x.fillRect(16, 330, 480, 5);
    } else if (k === 1) {
      /* one player, every answer */
      face2d(x, 82, 150, 50, K.MINT);
      x.font = "800 40px " + DISP;
      x.fillText("Ridham", 152, 130);
      x.fillStyle = "#555";
      x.font = "600 22px " + DISP;
      x.fillText("Rank 2 · 7,455 points", 152, 172);
      [..."1101111010"].forEach((c, i) => {
        if (t * 9 < i) return;
        const X = 22 + i * 47.5,
          ok = c === "1";
        box(x, X, 232, 40, 54, 9, ok ? K.GREEN : K.CORAL);
        x.strokeStyle = "#fff";
        x.lineWidth = 6;
        x.lineCap = "round";
        x.beginPath();
        if (ok) {
          x.moveTo(X + 10, 260);
          x.lineTo(X + 18, 268);
          x.lineTo(X + 31, 249);
        } else {
          x.moveTo(X + 12, 250);
          x.lineTo(X + 28, 268);
          x.moveTo(X + 28, 250);
          x.lineTo(X + 12, 268);
        }
        x.stroke();
      });
      if (t > 1.3) {
        x.fillStyle = INK;
        x.font = "700 22px " + DISP;
        x.fillText("7 of 10 correct", 22, 318);
      }
    } else if (k === 2) {
      /* two sessions slide together into one */
      const e = E(t / 1.0),
        sheet = (X, c, lab) => {
          box(x, X, 92, 150, 190, 12, c);
          x.fillStyle = INK;
          x.font = "700 20px " + DISP;
          x.fillText(lab, X + 14, 118);
          for (let i = 0; i < 4; i++)
            x.fillRect(X + 14, 146 + i * 30, 122 - i * 14, 12);
        };
      sheet(30 + e * 120, K.SOFT, "14 Nov");
      sheet(332 - e * 150, "#fff", "28 Nov");
      if (e > 0.95) {
        const p = E((t - 1) / 0.35);
        x.globalAlpha = p;
        box(x, 318, 150, 176, 74, 14, K.GREEN);
        x.fillStyle = "#fff";
        x.font = "800 30px " + DISP;
        x.fillText("57 players", 334, 176);
        x.font = "600 18px " + DISP;
        x.fillText("one leaderboard", 334, 206);
        x.globalAlpha = 1;
      }
    } else if (k === 3) {
      /* the page is scanned, a PDF drops out */
      box(x, 60, 84, 190, 246, 12, "#fff");
      x.fillStyle = INK;
      for (let i = 0; i < 7; i++)
        x.fillRect(80, 110 + i * 30, i % 3 === 2 ? 90 : 150, 11);
      const s = clamp(t / 1.1, 0, 1);
      if (s < 1) {
        x.fillStyle = "rgba(253,224,71,.8)";
        x.fillRect(60, 84 + s * 216, 190, 30);
        x.fillStyle = INK;
        x.fillRect(60, 112 + s * 216, 190, 5);
      }
      const p = E((t - 1.1) / 0.4);
      if (p > 0) {
        x.globalAlpha = p;
        const Y = 120 + (1 - p) * -60;
        box(x, 300, Y, 170, 190, 14, "#fff");
        box(x, 300, Y + 28, 120, 52, 8, K.CORAL);
        x.fillStyle = "#fff";
        x.font = "800 34px " + DISP;
        x.fillText("PDF", 316, Y + 55);
        x.fillStyle = INK;
        x.font = "600 20px " + DISP;
        x.fillText("report.pdf", 318, Y + 150);
        x.globalAlpha = 1;
      }
    } else if (k === 4) {
      /* the report goes out to three co-hosts, each with a role */
      box(x, 36, 110, 130, 180, 12, K.SOFT);
      x.fillStyle = INK;
      for (let i = 0; i < 5; i++)
        x.fillRect(54, 136 + i * 28, i === 4 ? 60 : 94, 11);
      [
        ["Can view", K.SAL],
        ["Can edit", K.MINT],
        ["Can share", K.SUN],
      ].forEach((r, i) => {
        const p = E((t - 0.15 - i * 0.3) / 0.45),
          Y = 112 + i * 84;
        if (p <= 0) return;
        x.setLineDash([9, 9]);
        x.lineWidth = 4;
        x.strokeStyle = INK;
        x.beginPath();
        x.moveTo(166, 200);
        x.lineTo(166 + (270 - 166) * p, 200 + (Y - 200) * p);
        x.stroke();
        x.setLineDash([]);
        if (p < 1) return;
        box(x, 268, Y - 22, 150, 44, 22, "#fff", 4);
        x.fillStyle = INK;
        x.font = "700 21px " + DISP;
        x.fillText(r[0], 286, Y + 1);
        face2d(x, 460, Y, 30, r[1]);
      });
    } else {
      /* three quizzes, one running total */
      ["Quiz 1", "Quiz 2", "Quiz 3"].forEach((q, i) => {
        const p = E((t - i * 0.45) / 0.4);
        if (p <= 0) return;
        const X = 24 + i * 160,
          Y = 86 + (1 - p) * 40;
        x.globalAlpha = p;
        box(x, X, Y, 148, 118, 12, [K.SUN, K.MINT, K.LAV][i]);
        x.fillStyle = INK;
        x.font = "700 24px " + DISP;
        x.fillText(q, X + 14, Y + 30);
        x.font = "800 30px " + DISP;
        x.fillText(["7,455", "6,120", "7,965"][i], X + 14, Y + 80);
        x.globalAlpha = 1;
      });
      box(x, 24, 240, 464, 46, 12, "#fff");
      const tot = clamp(t / 1.4, 0, 1);
      x.fillStyle = K.GREEN;
      rr(x, 28, 244, 456 * tot, 38, 9);
      x.fill();
      x.fillStyle = INK;
      x.font = "700 21px " + DISP;
      x.fillText(
        "Room 482 913 · total " + Math.round(21540 * tot).toLocaleString(),
        26,
        316
      );
    }
  }
  const legMat = new T.MeshBasicMaterial({ color: C.ink });
  function ball3(color, r) {
    const g = new T.Group();
    g.add(
      new T.Mesh(
        new T.SphereGeometry(r, 24, 18),
        std(color, { clearcoat: 0.5, roughness: 0.5 })
      ),
      edge(new T.SphereGeometry(r * 1.1, 24, 18))
    );
    [-0.34, 0.34].forEach((d) => {
      const e = new T.Mesh(new T.SphereGeometry(r * 0.14, 8, 8), legMat);
      e.position.set(d * r, r * 0.2, r * 1.04);
      g.add(e);
    });
    return g;
  }
  /* the screen and everything that hangs with it */
  const bigS = new T.Group();
  scrG.position.set(SX, 0, SZ);
  scrG.add(bigS);
  {
    const FH = SH + LAMP_H,
      fy = -LAMP_H / 2;
    const body = new T.Mesh(rbox(SW + 0.3, FH + 0.3, 0.26, 0.2), std(C.panel)),
      hull = rboxE(SW + 0.3, FH + 0.3, 0.26, 0.2);
    body.position.y = hull.position.y = fy;
    bigS.add(hull, body);
    const ROPE = 40;
    [-SW * 0.36, SW * 0.36].forEach((x) => {
      const rope = new T.Mesh(
          new T.CylinderGeometry(0.035, 0.035, ROPE, 10),
          legMat
        ),
        grip = new T.Mesh(rbox(0.28, 0.2, 0.28, 0.05), legMat);
      rope.position.set(x, SH / 2 + 0.15 + ROPE / 2, 0);
      grip.position.set(x, SH / 2 + 0.25, 0);
      bigS.add(rope, grip);
    });
  }
  const bigT = tex(1024, 704, (x) => {
    x.setTransform(2, 0, 0, 2, 0, 0);
    drawScreen(0, x, 99);
  });
  bigT.anisotropy = renderer.capabilities.getMaxAnisotropy();
  /* drawn after the light beams, so they never wash the picture out */
  const bigP = plane(SW, SH, bigT, {
    transparent: false,
    depthWrite: true,
    fog: false,
  });
  bigP.renderOrder = 6;
  bigP.position.z = 0.262;
  bigS.add(bigP);
  {
    /* an ink line frames the picture */
    const rim = new T.Mesh(
      new T.PlaneGeometry(SW + 0.1, SH + 0.1),
      new T.MeshBasicMaterial({ color: C.ink })
    );
    rim.position.z = 0.258;
    bigS.add(rim);
  }
  /* six lamps under the picture, one per channel */
  const lamps = FEAT.map((ft, i) => {
    const on = new T.Color(ft[1]),
      m = new T.Mesh(
        new T.CylinderGeometry(0.105, 0.105, 0.06, 24),
        new T.MeshBasicMaterial({ color: 0xffffff })
      ),
      ring = new T.Mesh(new T.CylinderGeometry(0.135, 0.135, 0.05, 24), legMat);
    m.rotation.x = ring.rotation.x = Math.PI / 2;
    const lx = (i - 2.5) * 0.42,
      ly = -SH / 2 - LAMP_H / 2 - 0.02;
    m.position.set(lx, ly, 0.275);
    ring.position.set(lx, ly, 0.262);
    m.userData = { on, lit: 0 };
    bigS.add(ring, m);
    return m;
  });
  const LAMP_OFF = new T.Color(0xe9e4d6);
  /* some channels bring their players onto the floor in front of the screen */
  const scrBalls = [
    [1, 0, C.mint, 0.42],
    [4, -0.95, C.salmon, 0.33],
    [4, 0, C.mint, 0.33],
    [4, 0.95, C.sun, 0.33],
  ].map(([k, lx, c, r]) => {
    const b = ball3(c, r);
    b.position.set(lx, r * 1.1 + 0.06, 2.3 + (lx === 0 && k === 4 ? 0.35 : 0));
    b.userData = { r, k, act: 0 };
    b.scale.setScalar(0.001);
    scrG.add(b);
    return b;
  });
  const dataCone = new T.Mesh(
    new T.ConeGeometry(2.7, 15, 32, 1, true).translate(0, -7.5, 0),
    new T.MeshBasicMaterial({
      color: C.sun,
      transparent: true,
      opacity: 0.42,
      alphaMap: coneAlpha,
      depthWrite: false,
      side: T.DoubleSide,
    })
  );
  dataCone.position.y = 15;
  dataCone.visible = false;
  scene.add(dataCone);
  /* the screen's fall and its haul back up: -1 away, 0 falling, 1 hanging, 2 leaving */
  let scrHang = -1,
    scrY = SCR_DROP,
    scrV = 0,
    scrSwing = 0,
    scrSwingV = 0,
    scrTm = 99,
    dataPrev = -1,
    scrIn = 0;
  const tpC = new V3(),
    tlC = new V3(),
    vR = new V3(),
    vD = new V3();

  /* ---------- join: your ball, six stepping stones, one reserved seat ----------
     The code is the path. Each digit lights the next stone between you and your seat; a full code and
     "Enter lobby" sends your ball hopping across them into the crowd. Everything here already lives in the show. */
  const MYSEAT = 8,
    /* your ball is bigger than the crowd's, so its centre sits higher on the same rail */
    seatP = new V3(
      seats[MYSEAT].x,
      seats[MYSEAT].y + ME_R - TOK_R,
      seats[MYSEAT].z
    ),
    startP = new V3(0.15, ME_R, 4.9);
  const me = new T.Group();
  me.position.copy(startP);
  scene.add(me);
  const meBall = new T.Mesh(
    new T.SphereGeometry(0.44, 28, 20),
    std(C.lav, { clearcoat: 0.5, roughness: 0.5 })
  );
  const meBody = new T.Group();
  meBody.add(meBall, edge(new T.SphereGeometry(ME_R, 28, 20)));
  me.add(meBody);
  [-0.15, 0.15].forEach((ex) => {
    const e = new T.Mesh(
      new T.SphereGeometry(0.062, 10, 10),
      new T.MeshBasicMaterial({ color: C.ink })
    );
    e.position.set(ex, 0.09, 0.465);
    meBody.add(e);
  });
  const tagT = tex(384, 112, noop),
    tag = plane(1.7, 0.5, tagT);
  tag.position.y = 1.02;
  tag.visible = false;
  tag.renderOrder = 10;
  me.add(tag);
  const stonesG = new T.Group();
  scene.add(stonesG);
  const stones = [];
  for (let i = 0; i < 6; i++) {
    const g = new T.Group(),
      u = i / 5;
    g.position.set(
      startP.x + (seatP.x - startP.x) * (0.14 + u * 0.72),
      0.062,
      3.35 + (-4.75 - 3.35) * u
    );
    const m = new T.Mesh(
      new T.CylinderGeometry(0.52, 0.52, 0.12, 36).translate(0, 0.06, 0),
      std(C.panel)
    );
    g.add(
      m,
      edge(
        new T.CylinderGeometry(0.575, 0.575, 0.13, 36).translate(0, 0.066, 0)
      )
    );
    const dt = tex(128, 128, noop),
      dp = plane(0.7, 0.7, dt);
    dp.rotation.set(-Math.PI / 2, 0, 0.72);
    dp.position.y = 0.135;
    dp.renderOrder = 10;
    g.add(dp); /* turned to read upright from the join camera */
    g.userData = { m, t: dt, d: "", pop: 0 };
    stonesG.add(g);
    stones.push(g);
  }
  const seatRing = new T.Mesh(
    new T.RingGeometry(0.44, 0.58, 48),
    new T.MeshBasicMaterial({
      color: C.coral,
      transparent: true,
      depthWrite: false,
    })
  );
  seatRing.rotation.x = -Math.PI / 2;
  seatRing.position.set(seatP.x, 0.09, seatP.z);
  seatRing.renderOrder = 6;
  scene.add(seatRing);
  const seatFlag = plane(
    1.5,
    0.44,
    tex(384, 112, (x) => {
      x.fillStyle = "#fde047";
      rr(x, 4, 4, 376, 104, 26);
      x.fill();
      x.lineWidth = 7;
      x.strokeStyle = INK;
      x.stroke();
      x.fillStyle = INK;
      x.font = "700 46px " + DISP;
      x.textAlign = "center";
      x.textBaseline = "middle";
      x.fillText("Your seat", 192, 60);
    })
  );
  seatFlag.position.set(seatP.x, 1.55, seatP.z);
  seatFlag.renderOrder = 10;
  seatFlag.scale.setScalar(1.25);
  scene.add(seatFlag);
  let jt = -1,
    jCam = 0,
    seated = false,
    excite = 0,
    landed = -1;
  const hopPts = [startP].concat(
      stones.map(
        (g) => new V3(g.position.x, 0.062 + 0.131 + ME_R, g.position.z)
      ),
      [seatP]
    ),
    HOP = 0.27;
  function drawTag(name) {
    const c = tagT.userData.c,
      x = c.getContext("2d");
    x.clearRect(0, 0, 384, 112);
    tag.visible = !!name;
    if (!name) return;
    x.font = "700 44px " + DISP;
    const w = Math.min(360, x.measureText(name).width + 56),
      l = (384 - w) / 2;
    x.fillStyle = "#fff";
    rr(x, l, 6, w, 100, 24);
    x.fill();
    x.lineWidth = 7;
    x.strokeStyle = INK;
    x.stroke();
    x.fillStyle = INK;
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText(name, 192, 60, 330);
    tagT.needsUpdate = true;
  }
  S.me = (o) => {
    if (o.color != null) {
      meBall.material.color.set(o.color);
      /* your seat in the lobby wears your colour (see the crowd in the frame loop) */
      myColor = o.color;
      if (mySeat >= 0) {
        tok.setColorAt(mySeat, col.set(myColor));
        tok.instanceColor.needsUpdate = true;
      }
    }
    if (o.name !== undefined) {
      drawTag(o.name);
      excite = Math.max(excite, 0.5);
    }
  };
  S.joinGo = () => {
    if (jt < 0 && !seated) {
      jt = 0;
      landed = -1;
    }
  };
  if (S.meState) S.me(S.meState);
  S.joinReset = () => {
    jt = -1;
    seated = false;
    jCam = 0;
    excite = 0;
    me.position.copy(startP);
    meBody.scale.set(1, 1, 1);
  };

  /* ---------- play: the question on stage ----------
     The live question is the hero's own furniture, built for real content: a glossy question slab
     and one answer block for every option (two to six), centre stage, with the room seated behind.
     The clock lives ON the slab (a seconds chip in its header row and a bar along its foot), so it
     reads as part of the question. Two layouts share every part: "wide" (answers in two columns)
     and "tall" (answers stacked, for phones and narrow windows). A question that carries a picture
     or a piece of code gets a taller slab with room for it. The camera works out its own distance
     from the space the page leaves free, and the ink outline is rebuilt so it keeps the same
     weight on every screen. Depth does the focusing: while people read, the haze thickens and the
     crowd falls back. */
  const playG = new T.Group();
  playG.visible = false;
  scene.add(playG);
  const PS = {
    on: false,
    phase: "off",
    key: null,
    t: 9,
    out: 1,
    f: 1,
    secs: -1,
    hot: false,
    paused: false,
    picks: [],
    hover: -1,
    ins: { top: 0, bottom: 0, right: 0 },
    survey: false,
    revealed: false,
    opts: [],
    q: null,
    st: [],
    mode: "",
    edge: 0.04,
    n: 4,
    extra: 0,
    bw: 7.4,
    bh: 6,
    cy: 3.6,
    d: 10.5,
    rx: 0,
    tag: "",
    /* the change from one question to the next: how far the card is tipped, and what waits */
    sw: 0,
    swOn: false,
    swT: 0,
    swQ: null,
    swR: null,
    swTm: null,
  };
  const PLAY_MAX = 6,
    PLAY_KEYS = "ABCDEF",
    PLAY_PAL = [C.coral, C.sun, C.mint, C.lav, 0xf2a57c, 0xbcd9ee];
  const BS = Array.from({ length: PLAY_MAX }, () => ({
    dim: 0,
    dimT: 0,
    fwd: 0,
    fwdT: 0,
    glow: 0,
    glowT: 0,
    press: 0,
    spin: 0,
    hov: 0,
  }));
  /* k: size on the stage (the home page cluster's footprint); fh/fw: how much of the free view
     the question may fill */
  const LAY = {
    wide: {
      QW: 6.9,
      QH: 2.6,
      BW: 3.24,
      BH: 1.0,
      cols: 2,
      gx: 0.42,
      gy: 0.4,
      qgap: 0.52,
      tw: 1536,
      bw: 768,
      k: 0.76,
      fh: 0.62,
      fw: 0.7,
    },
    tall: {
      QW: 4.9,
      QH: 3.1,
      BW: 4.9,
      BH: 0.96,
      cols: 1,
      gx: 0,
      gy: 0.3,
      qgap: 0.44,
      tw: 1152,
      bw: 1024,
      k: 0.66,
      fh: 0.88,
      fw: 0.8,
    },
  };
  const inkNF = new T.MeshBasicMaterial({
      color: C.ink,
      side: T.BackSide,
      fog: false,
    }),
    GREY = new T.Color(0xf3efe2),
    hotCol = new T.Color();
  const nf = (m) => {
      m.fog = false;
      return m;
    },
    basicNF = (c) => new T.MeshBasicMaterial({ color: c, fog: false });
  const easeBack = (x) => {
    x = clamp(x, 0, 1);
    const s = 1.6;
    return 1 + (s + 1) * Math.pow(x - 1, 3) + s * Math.pow(x - 1, 2);
  };
  const clearGroup = (g) => {
    g.traverse((o) => {
      if (o.isSprite) return;
      if (o.geometry) o.geometry.dispose();
      if (o.material && o.material !== inkNF) {
        if (o.material.map) o.material.map.dispose();
        o.material.dispose();
      }
    });
    g.clear();
  };
  let L = LAY.wide,
    pSlab = null,
    qTex = null,
    secTex = null,
    secP = null,
    barFill = null,
    PB = [];
  function build(mode, edgeW) {
    clearGroup(playG);
    L = LAY[mode];
    PS.mode = mode;
    PS.edge = edgeW;
    const n = PS.n,
      cols = n > 1 ? L.cols : 1,
      rows = Math.ceil(n / cols),
      /* five or six answers stand a little closer, so the question stays large */
      BH = rows > (cols === 1 ? 4 : 2) ? L.BH * 0.86 : L.BH,
      gy = rows > (cols === 1 ? 4 : 2) ? L.gy * 0.76 : L.gy,
      /* a picture or code makes the slab taller by exactly the room it needs */
      QH = L.QH + (PS.extra * (L.QW - 0.26)) / L.tw;
    const bw = Math.max(L.QW, cols * L.BW + (cols - 1) * L.gx),
      bh = QH + L.qgap + rows * BH + (rows - 1) * gy,
      top = bh / 2;
    PS.bw = bw * L.k;
    PS.bh = bh * L.k;
    PS.cy = (bh * L.k) / 2 + 0.85;
    const e = edgeW / L.k;
    const hull = (w, h, d, r) =>
      new T.Mesh(rbox(w + 2 * e, h + 2 * e, d + 2 * e, r + e), inkNF);
    const solid = (geo, mat) => {
      const m = new T.Mesh(geo, mat);
      m.castShadow = true;
      return m;
    };
    pSlab = new T.Group();
    pSlab.userData.y = top - QH / 2;
    pSlab.position.y = pSlab.userData.y;
    playG.add(pSlab);
    pSlab.add(
      solid(rbox(L.QW, QH, 0.36, 0.28), nf(std(C.panel))),
      hull(L.QW, QH, 0.36, 0.28)
    );
    const pw = L.QW - 0.26,
      ph = QH - 0.26,
      TW = L.tw,
      TH = Math.round((TW * ph) / pw),
      u = pw / TW;
    qTex = tex(TW, TH, noop);
    const qp = plane(pw, ph, qTex, { fog: false });
    qp.position.z = 0.275;
    pSlab.add(qp);
    const gl = glow(C.sun, 12, 0.3);
    gl.material.fog = false;
    gl.position.set(0, -1.2, -1.6);
    pSlab.add(gl);
    /* the clock, on the slab: seconds chip in the header row, a bar along the foot */
    secTex = tex(200, 104, noop);
    secP = plane(180 * u, 93.6 * u, secTex, { fog: false });
    secP.position.set(pw / 2 - 134 * u, ph / 2 - 70 * u, 0.283);
    pSlab.add(secP);
    const bl = pw - 100 * u,
      bt = 16 * u,
      by = -ph / 2 + 48 * u;
    const bInk = new T.Mesh(
      new T.PlaneGeometry(bl + 10 * u, bt + 10 * u),
      basicNF(C.ink)
    );
    bInk.position.set(0, by, 0.279);
    const bBg = new T.Mesh(new T.PlaneGeometry(bl, bt), basicNF(0xffffff));
    bBg.position.set(0, by, 0.283);
    barFill = new T.Mesh(
      new T.PlaneGeometry(bl, bt).translate(bl / 2, 0, 0),
      basicNF(C.sun)
    );
    barFill.position.set(-bl / 2, by, 0.287);
    /* a board rebuilt for a new window size keeps its time */
    barFill.scale.x = Math.max(0.0001, PS.f || 0);
    pSlab.add(bInk, bBg, barFill);
    const y0 = top - QH - L.qgap - BH / 2,
      lw = L.BW - 0.16,
      lh = BH - 0.14,
      BTH = Math.round((L.bw * lh) / lw);
    PB = [];
    for (let i = 0; i < n; i++) {
      const c = i % cols,
        r = Math.floor(i / cols),
        /* an odd one out stands in the middle of its row */
        alone = cols === 2 && i === n - 1 && n % 2 === 1,
        g = new T.Group(),
        mat = nf(
          std(PLAY_PAL[i], { emissive: PLAY_PAL[i], emissiveIntensity: 0 })
        ),
        m = solid(rbox(L.BW, BH, 0.5, 0.24), mat);
      g.add(m, hull(L.BW, BH, 0.5, 0.24));
      const lt = tex(L.bw, BTH, noop),
        l = plane(lw, lh, lt, { fog: false });
      l.position.z = 0.335;
      g.add(l);
      const home = new V3(
        cols === 2 && !alone ? ((c ? 1 : -1) * (L.BW + L.gx)) / 2 : 0,
        y0 - r * (BH + gy),
        0
      );
      g.position.copy(home);
      playG.add(g);
      PB.push({ g, m, mat, lt, l, home, base: new T.Color(PLAY_PAL[i]) });
    }
    if (PS.q) drawQ(PS.q);
    PB.forEach((b, i) => drawOpt(i, PS.opts[i], PS.st[i]));
    drawSecs();
  }
  function drawSecs() {
    if (!secTex) return;
    const x = secTex.userData.c.getContext("2d"),
      hot = PS.hot && !PS.paused;
    x.clearRect(0, 0, 200, 104);
    x.fillStyle = PS.paused ? "#fff" : hot ? "#ff6b6b" : "#fde047";
    rr(x, 5, 5, 190, 94, 47);
    x.fill();
    x.lineWidth = 7;
    x.strokeStyle = INK;
    x.stroke();
    x.fillStyle = x.strokeStyle = hot ? "#fff" : INK;
    if (PS.paused) {
      x.fillRect(76, 30, 17, 44);
      x.fillRect(107, 30, 17, 44);
    } else {
      x.lineWidth = 6;
      x.lineCap = "round";
      x.beginPath();
      x.arc(50, 52, 19, 0, 6.283);
      x.stroke();
      x.beginPath();
      x.moveTo(50, 40);
      x.lineTo(50, 52);
      x.lineTo(59, 58);
      x.stroke();
      x.font = "800 50px " + DISP;
      x.textAlign = "center";
      x.textBaseline = "middle";
      x.fillText(String(Math.max(0, PS.secs)), 128, 56);
    }
    secTex.needsUpdate = true;
  }
  /* text that always fits its box: try each size from large to small, wrap by words, take the
     first that fits */
  function fitBox(x, text, maxW, maxH, sizes, weight, k) {
    let best = null;
    for (const sz of sizes) {
      x.font = weight + " " + sz + "px " + DISP;
      const lines = [];
      let cur = "";
      for (const w of String(text).split(/\s+/)) {
        const tr = cur ? cur + " " + w : w;
        if (!cur || x.measureText(tr).width <= maxW) cur = tr;
        else {
          lines.push(cur);
          cur = w;
        }
      }
      lines.push(cur);
      best = { sz, lines, lh: sz * k };
      if (
        lines.length * sz * k <= maxH &&
        lines.every((l) => x.measureText(l).width <= maxW)
      )
        return best;
    }
    const n = Math.max(1, Math.floor(maxH / best.lh));
    if (best.lines.length > n) {
      best.lines = best.lines.slice(0, n);
      best.lines[n - 1] = best.lines[n - 1].replace(/\s*\S*$/, "") + "…";
    }
    return best;
  }
  const MONO = 'ui-monospace,"SF Mono",Menlo,Consolas,monospace';
  /* how much taller, in the slab's own pixels, a question's picture or code makes it */
  const extraFor = (o, mode) => {
    if (o.img !== undefined) return mode === "tall" ? 470 : 430;
    if (o.code) return Math.min(7, String(o.code).split("\n").length) * 58 + 56;
    return 0;
  };
  function drawQ(o) {
    const c = qTex.userData.c,
      TW = c.width,
      TH = c.height,
      x = c.getContext("2d");
    x.clearRect(0, 0, TW, TH);
    x.textBaseline = "middle";
    x.textAlign = "left";
    x.lineWidth = 5;
    x.strokeStyle = INK;
    x.font = "700 30px " + DISP;
    const lab = "QUESTION " + o.n + " / " + o.total,
      w = x.measureText(lab).width + 56;
    x.fillStyle = "#fde047";
    rr(x, 50, 38, w, 64, 32);
    x.fill();
    x.stroke();
    x.fillStyle = INK;
    x.fillText(lab, 78, 72);
    if (o.cat) {
      x.font = "600 27px " + DISP;
      const cw = x.measureText(o.cat).width + 52;
      if (66 + w + cw < TW - 250) {
        x.fillStyle = "#fff";
        rr(x, 66 + w, 38, cw, 64, 32);
        x.fill();
        x.stroke();
        x.fillStyle = INK;
        x.fillText(o.cat, 92 + w, 72);
      }
    }
    const y0 = 126,
      y1 = TH - 96,
      ex = PS.extra,
      f = fitBox(
        x,
        o.text,
        TW - 100,
        y1 - y0 - ex,
        [96, 88, 80, 72, 64, 58, 52, 46, 42, 38, 34, 30, 27],
        700,
        1.16
      );
    x.font = "700 " + f.sz + "px " + DISP;
    x.fillStyle = INK;
    f.lines.forEach((l, k) =>
      x.fillText(
        l,
        50,
        y0 + (y1 - y0 - ex - f.lines.length * f.lh) / 2 + f.lh * (k + 0.5),
        TW - 100
      )
    );
    if (ex && o.img !== undefined) {
      /* the picture, whole, in a frame of its own shape */
      const zx = 50,
        zy = y1 - ex + 14,
        zw = TW - 100,
        zh = ex - 22,
        im = o.img;
      if (im && im.naturalWidth) {
        const k = Math.min(zw / im.naturalWidth, zh / im.naturalHeight),
          iw = im.naturalWidth * k,
          ih = im.naturalHeight * k,
          ix = zx + (zw - iw) / 2,
          iy = zy + (zh - ih) / 2;
        x.save();
        rr(x, ix, iy, iw, ih, 18);
        x.clip();
        x.fillStyle = "#fff";
        x.fillRect(ix, iy, iw, ih);
        x.drawImage(im, ix, iy, iw, ih);
        x.restore();
        rr(x, ix, iy, iw, ih, 18);
        x.lineWidth = 5;
        x.stroke();
      } else {
        x.fillStyle = "#f1f5f9";
        rr(x, zx + zw / 2 - zh * 0.75, zy, zh * 1.5, zh, 18);
        x.fill();
        x.stroke();
      }
    } else if (ex && o.code) {
      const all = String(o.code).replace(/\t/g, "  ").split("\n"),
        lines = all.slice(0, 7);
      if (all.length > 7) lines[6] = "…";
      const zy = y1 - ex + 16,
        zh = ex - 24;
      x.fillStyle = INK;
      rr(x, 50, zy, TW - 100, zh, 20);
      x.fill();
      let sz = 44;
      x.font = "500 " + sz + "px " + MONO;
      const widest = Math.max(...lines.map((l) => x.measureText(l).width));
      if (widest > TW - 172)
        sz = Math.max(20, Math.floor((sz * (TW - 172)) / widest));
      x.font = "500 " + sz + "px " + MONO;
      x.fillStyle = "#fdfbf7";
      const lh = (zh - 32) / lines.length;
      lines.forEach((l, k) =>
        x.fillText(l, 86, zy + 16 + lh * (k + 0.5), TW - 172)
      );
    }
    qTex.needsUpdate = true;
  }
  function drawOpt(i, text, st) {
    const b = PB[i];
    if (!b) return;
    const c = b.lt.userData.c,
      x = c.getContext("2d"),
      s = c.height / 220,
      W = c.width / s;
    st = st || {};
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.clearRect(0, 0, c.width, c.height);
    x.setTransform(s, 0, 0, s, 0, 0);
    x.textBaseline = "middle";
    x.strokeStyle = INK;
    x.lineCap = "butt";
    /* the key: a letter, or a tick box that fills when the answer is one of several chosen */
    x.fillStyle = st.sel ? INK : "#fff";
    rr(x, 26, 52, 116, 116, 28);
    x.fill();
    x.lineWidth = 7;
    x.stroke();
    if (st.sel) {
      x.strokeStyle = "#fff";
      x.lineWidth = 13;
      x.lineCap = "round";
      x.lineJoin = "round";
      x.beginPath();
      x.moveTo(56, 114);
      x.lineTo(76, 134);
      x.lineTo(114, 88);
      x.stroke();
      x.strokeStyle = INK;
      x.lineCap = "butt";
    } else {
      x.fillStyle = INK;
      x.font = "800 66px " + DISP;
      x.textAlign = "center";
      x.fillText(PLAY_KEYS[i], 84, 113);
    }
    let r = 30;
    if (st.mark) r += 84;
    if (st.pct != null) r += st.count != null ? 250 : 156;
    if (st.mine) r = Math.max(r, 150);
    const f = fitBox(
      x,
      text == null ? "" : text,
      W - 172 - r,
      190,
      [58, 52, 46, 40, 35, 30, 26],
      700,
      1.14
    );
    x.fillStyle = INK;
    x.textAlign = "left";
    x.font = "700 " + f.sz + "px " + DISP;
    f.lines.forEach((l, k) =>
      x.fillText(
        l,
        170,
        112 - (f.lines.length * f.lh) / 2 + f.lh * (k + 0.5),
        W - 172 - r
      )
    );
    let rx = W - 30;
    if (st.mark) {
      x.beginPath();
      x.arc(rx - 36, 124, 34, 0, 6.283);
      x.fillStyle = st.mark === "ok" ? "#43b581" : "#d9534f";
      x.fill();
      x.lineWidth = 6;
      x.stroke();
      x.strokeStyle = "#fff";
      x.lineWidth = 9;
      x.lineCap = "round";
      x.lineJoin = "round";
      x.beginPath();
      if (st.mark === "ok") {
        x.moveTo(rx - 52, 126);
        x.lineTo(rx - 40, 138);
        x.lineTo(rx - 20, 110);
      } else {
        x.moveTo(rx - 50, 110);
        x.lineTo(rx - 22, 138);
        x.moveTo(rx - 22, 110);
        x.lineTo(rx - 50, 138);
      }
      x.stroke();
      x.strokeStyle = INK;
      rx -= 84;
    }
    if (st.pct != null) {
      x.fillStyle = INK;
      x.textAlign = "right";
      x.font = "800 48px " + DISP;
      x.fillText(
        (st.count != null ? st.count + " · " : "") + st.pct + "%",
        rx,
        126
      );
    }
    if (st.mine) {
      x.fillStyle = INK;
      rr(x, W - 30 - 104, 14, 104, 44, 22);
      x.fill();
      x.fillStyle = "#fff";
      x.textAlign = "center";
      x.font = "700 24px " + DISP;
      x.fillText(PS.tag || "YOU", W - 30 - 52, 37);
    }
    x.setTransform(1, 0, 0, 1, 0, 0);
    b.lt.needsUpdate = true;
  }
  const playRay = new T.Raycaster(),
    playNdc = new T.Vector2();
  /* which answer block is under this point of the window, or -1 */
  S.playHit = (x, y) => {
    if (!PS.on || PS.phase !== "ask" || PS.paused || PS.out > 0.5 || !PB.length)
      return -1;
    playNdc.set(
      (x / window.innerWidth) * 2 - 1,
      -(y / window.innerHeight) * 2 + 1
    );
    playRay.setFromCamera(playNdc, cam);
    const h = playRay.intersectObjects(
      PB.map((b) => b.m),
      false
    )[0];
    return h ? PB.findIndex((b) => b.m === h.object) : -1;
  };
  const listOf = (v) =>
    (Array.isArray(v) ? v : v == null || v < 0 ? [] : [v]).map(Number);
  /* The page drives the question with a few words:
     show    {key,n,total,cat,text,code,img,opts,survey,tag}  a question lands (same key: redraw)
     swap    the same, when another question is up: its card tips away and returns as this one
     select  {list}                  the question is open; these answers are chosen, none locked
     lock    {list}                  the answer is in
     reveal  {correct,picks,pct,counts,party}  the truth, your answer, then the room's
     phase   {p,on}                  "count" before a question; on:false leaves the stage dark
     board   {rows}                  the rank deck
     card                            the page shows the question itself (no stage)
     timer   {f,secs,hot}   pause {on}   inset {top,bottom,right}   hover {i} */
  S.play = (cmd, o) => {
    o = o || {};
    if (cmd === "swap") {
      if (!PS.on || RM || !PB.length) return S.play("show", o);
      PS.swQ = o;
      PS.swR = PS.swTm = null;
      PS.swOn = true;
      PS.swT = 0;
      return;
    }
    /* leaving the questions cancels a card that was still on its way */
    if (cmd === "phase" && o.on === false) {
      PS.swQ = PS.swR = PS.swTm = null;
      PS.swOn = false;
      PS.sw = 0;
    }
    /* an answer or a clock reading that arrives while the card is changing waits for it */
    if (cmd === "reveal" && PS.swOn) {
      PS.swR = o;
      return;
    }
    if (cmd === "timer" && PS.swOn && PS.swQ) {
      PS.swTm = o;
      return;
    }
    if (cmd === "show") {
      PS.on = true;
      const fresh = PS.key !== o.key,
        opts = (o.opts || []).slice(0, PLAY_MAX),
        mode = PS.mode || "wide",
        extra = extraFor(o, mode);
      PS.key = o.key;
      PS.tag = o.tag || "";
      PS.opts = opts;
      PS.survey = !!o.survey;
      PS.q = o;
      if (fresh) {
        Object.assign(PS, {
          phase: "ask",
          t: RM ? 9 : 0,
          picks: [],
          revealed: false,
          hover: -1,
          secs: -1,
          hot: false,
          paused: false,
          st: [],
        });
        BS.forEach((u) =>
          Object.assign(u, {
            dimT: 0,
            fwdT: 0,
            glowT: 0,
            dim: 0,
            fwd: 0,
            glow: 0,
            press: 0,
            spin: 0,
          })
        );
      }
      if (!PB.length || opts.length !== PS.n || extra !== PS.extra) {
        PS.n = Math.max(1, opts.length);
        PS.extra = extra;
        build(mode, PS.edge);
      } else {
        drawQ(o);
        if (fresh) PB.forEach((b, i) => drawOpt(i, opts[i]));
      }
    } else if (cmd === "select") {
      /* an answer the room did not take is handed back: the blocks open again */
      if (PS.phase === "locked") {
        PS.phase = "ask";
        PS.st = [];
        BS.forEach((u) => Object.assign(u, { dimT: 0, fwdT: 0, glowT: 0 }));
        PB.forEach((b, i) => drawOpt(i, PS.opts[i]));
      } else if (PS.phase !== "ask") return;
      const list = listOf(o.list);
      BS.forEach((u, i) => {
        const me = list.includes(i),
          was = !!(PS.st[i] && PS.st[i].sel);
        u.fwdT = me ? 0.6 : 0;
        u.glowT = me ? 0.3 : 0;
        if (me && !was) u.press = 1;
        if (me !== was || !PS.st[i]) {
          PS.st[i] = { sel: me };
          drawOpt(i, PS.opts[i], PS.st[i]);
        }
      });
      PS.picks = list;
    } else if (cmd === "lock") {
      const list = listOf(o.list);
      if (PS.phase === "locked" && String(PS.picks) === String(list)) return;
      const first = PS.phase === "ask";
      PS.phase = "locked";
      PS.picks = list;
      PS.hover = -1;
      BS.forEach((u, i) => {
        const me = list.includes(i);
        u.dimT = me ? 0 : 1;
        u.fwdT = me ? 1 : 0;
        u.glowT = me ? 0.5 : 0;
        if (me && first && list.length === 1) u.press = 1;
        PS.st[i] = { mine: me };
        drawOpt(i, PS.opts[i], PS.st[i]);
      });
    } else if (cmd === "reveal") {
      const first = !PS.revealed,
        correct = listOf(o.correct),
        picks = listOf(o.picks);
      PS.revealed = true;
      PS.phase = "reveal";
      PS.picks = picks;
      PS.hover = -1;
      PS.paused = false;
      BS.forEach((u, i) => {
        const right = !PS.survey && correct.includes(i),
          me = picks.includes(i);
        u.dimT = PS.survey || right ? 0 : me ? 0.5 : 1;
        u.fwdT = right ? 1 : 0;
        u.glowT = right ? 1 : PS.survey ? 0.2 : 0;
        if (first && right && !RM) u.spin = 1;
        PS.st[i] = {
          mine: me,
          pct: o.pct ? o.pct[i] : null,
          count: o.counts ? o.counts[i] : null,
          mark: PS.survey ? null : right ? "ok" : me ? "no" : null,
        };
        drawOpt(i, PS.opts[i], PS.st[i]);
      });
      drawSecs();
      if (first && o.party) {
        const b = !PS.survey && PB[correct[0]];
        if (b) burst(b.g.getWorldPosition(wp), 80, 1.05);
        else burst(wp.set(0, PS.cy, 0.5), 110, 1.2);
        if (!RM) cheer = 1;
      }
    } else if (cmd === "phase") {
      PS.on = o.on !== false;
      PS.phase = o.p;
      PS.hover = -1;
      PS.paused = false;
      if (o.p === "count" || o.p === "off") PS.key = null;
    } else if (cmd === "board") {
      PS.on = true;
      PS.phase = "board";
      PS.hover = -1;
      PS.paused = false;
      boardBuild(o.rows || []);
    } else if (cmd === "card") PS.on = false;
    else if (cmd === "timer") {
      PS.f = clamp(o.f, 0, 1);
      /* drawn at once: a reveal in the same breath stops the bar where it stands */
      if (PS.phase !== "reveal") barFill.scale.x = Math.max(0.0001, PS.f);
      if (o.secs !== PS.secs || !!o.hot !== PS.hot) {
        PS.secs = o.secs;
        PS.hot = !!o.hot;
        drawSecs();
      }
    } else if (cmd === "pause") {
      if (PS.paused === !!o.on) return;
      PS.paused = !!o.on;
      PS.hover = -1;
      drawSecs();
    } else if (cmd === "inset")
      PS.ins = { top: o.top || 0, bottom: o.bottom || 0, right: o.right || 0 };
    else if (cmd === "hover") PS.hover = o.i;
  };

  /* ---------- play: the rank board is a deck of rows on the stage ----------
     Built for a full room. Every player is a glossy row (rank, face, name, points won, score,
     places moved), made of the same furniture as the answer blocks. Only a window of rows is on
     stage at once, so 30 or 300 players work the same way. The rows are dealt in at the OLD order
     with the old scores; the scores count up; then the rows physically re-sort, climbers passing
     in front. A player outside the top first sees their own neighbourhood (the fight they are
     actually in), then the deck rolls to the leaders with their own row pinned underneath. The
     stack is curved like a drum, so rows away from the middle lean back. */
  const boardG = new T.Group();
  boardG.visible = false;
  scene.add(boardG);
  const BD = {
    t: 0,
    out: 1,
    ents: [],
    bw: 8.9,
    bh: 7.4,
    cy: 4.6,
    k: 1,
    topY: 6,
    burst: false,
    two: false,
    tEnd: 3.1,
  };
  S.boardDur = 6400;
  const RANKC = ["#fde047", "#f8a1a3", "#cdecd8"];
  function drawRow(en, st) {
    const c = en.lt.userData.c,
      x = c.getContext("2d"),
      s = c.height / 150,
      W = c.width / s,
      r = en.r,
      narrow = W < 1200;
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.clearRect(0, 0, c.width, c.height);
    x.setTransform(s, 0, 0, s, 0, 0);
    x.textBaseline = "middle";
    x.strokeStyle = INK;
    x.lineJoin = "round";
    x.fillStyle = RANKC[st.rank - 1] || "#fff";
    rr(x, 22, 25, 104, 100, 26);
    x.fill();
    x.lineWidth = 7;
    x.stroke();
    x.fillStyle = INK;
    x.textAlign = "center";
    x.font =
      "800 " + (st.rank > 99 ? 38 : st.rank > 9 ? 50 : 58) + "px " + DISP;
    x.fillText(String(st.rank), 74, 78);
    /* the player's ball, as it sits in the room */
    x.beginPath();
    x.arc(196, 75, 42, 0, 6.283);
    x.fillStyle = r.color;
    x.fill();
    x.lineWidth = 6;
    x.stroke();
    x.fillStyle = INK;
    [-14, 14].forEach((d) => {
      x.beginPath();
      x.arc(196 + d, 70, 6, 0, 6.283);
      x.fill();
    });
    let rx = W - 36;
    x.textAlign = "right";
    x.font = "800 58px " + DISP;
    const sc = st.score.toLocaleString();
    x.fillStyle = INK;
    x.fillText(sc, rx, 78);
    rx -= Math.max(narrow ? 150 : 200, x.measureText(sc).width) + 24;
    if (st.gain && r.gain > 0) {
      const g = "+" + r.gain.toLocaleString();
      x.font = "800 36px " + DISP;
      const gw = x.measureText(g).width + 44;
      x.fillStyle = "#43b581";
      rr(x, rx - gw, 43, gw, 64, 32);
      x.fill();
      x.lineWidth = 5;
      x.stroke();
      x.fillStyle = "#fff";
      x.textAlign = "center";
      x.fillText(g, rx - gw / 2, 77);
      rx -= gw + 22;
    }
    if (st.move && !narrow) {
      const up = st.move > 0,
        n = String(Math.abs(st.move));
      x.font = "800 38px " + DISP;
      x.textAlign = "right";
      x.fillStyle = up ? "#43b581" : "#d9534f";
      x.fillText(n, rx, 78);
      const tx = rx - x.measureText(n).width - 28;
      x.beginPath();
      if (up) {
        x.moveTo(tx, 58);
        x.lineTo(tx - 17, 92);
        x.lineTo(tx + 17, 92);
      } else {
        x.moveTo(tx, 96);
        x.lineTo(tx - 17, 62);
        x.lineTo(tx + 17, 62);
      }
      x.closePath();
      x.fill();
      x.lineWidth = 4;
      x.stroke();
      rx = tx - 40;
    }
    const room = Math.max(70, rx - 262 - (r.you ? 124 : 0));
    let sz = 57;
    x.textAlign = "left";
    do {
      sz -= 3;
      x.font = "700 " + sz + "px " + DISP;
    } while (x.measureText(r.name).width > room && sz > 28);
    x.fillStyle = INK;
    x.fillText(r.name, 262, 78, room);
    if (r.you) {
      const nw = Math.min(x.measureText(r.name).width, room);
      x.fillStyle = INK;
      rr(x, 262 + nw + 18, 52, 100, 48, 24);
      x.fill();
      x.fillStyle = "#fff";
      x.textAlign = "center";
      x.font = "700 25px " + DISP;
      x.fillText("YOU", 262 + nw + 68, 77);
    }
    x.setTransform(1, 0, 0, 1, 0, 0);
    en.lt.needsUpdate = true;
  }
  /* rows: [{name,color,rank,prevRank,score,prev,gain,you}] */
  function boardBuild(rows) {
    clearGroup(boardG);
    BD.ents = [];
    if (!rows.length) return;
    const tall = PS.mode === "tall",
      K = tall ? 0.66 : 0.64,
      NR = Math.min(rows.length, tall ? 6 : 7),
      W = tall ? 4.9 : 8.2,
      H = tall ? 0.76 : 0.8,
      pitch = H + (tall ? 0.2 : 0.22),
      e = clamp(PS.edge, 0.016, 0.06) / K;
    /* K: the deck stands as wide on the stage as the question does */
    BD.k = K;
    const sorted = rows.slice().sort((a, b) => a.rank - b.rank),
      you = rows.find((r) => r.you),
      n = sorted.length;
    let S1,
      S2,
      pinned = false;
    if (you && sorted.indexOf(you) >= NR) {
      const at = sorted.indexOf(you),
        lo = clamp(at - Math.floor(NR / 2), 0, Math.max(0, n - NR));
      S1 = sorted.slice(lo, lo + NR);
      S2 = sorted.slice(0, NR - 1).concat([you]);
      pinned = true;
    } else {
      S1 = sorted.slice(0, NR);
      S2 = S1;
    }
    const two = S1 !== S2,
      p1 = S1.slice().sort((a, b) => a.prevRank - b.prevRank);
    const slotY = (k, cnt, pin) =>
      ((cnt - 1) / 2 - k) * pitch + (pin ? (k === cnt - 1 ? -0.16 : 0.12) : 0);
    const TW = tall ? 1024 : 1536,
      lw = W - 0.14,
      lh = H - 0.1;
    BD.ents = S1.concat(S2.filter((r) => S1.indexOf(r) < 0)).map((r) => {
      const g = new T.Group();
      boardG.add(g);
      const mat = nf(std(0xffffff)),
        m = new T.Mesh(rbox(W, H, 0.4, 0.22), mat);
      m.castShadow = true;
      g.add(
        m,
        new T.Mesh(rbox(W + 2 * e, H + 2 * e, 0.4 + 2 * e, 0.22 + e), inkNF)
      );
      const lt = tex(TW, Math.round((TW * lh) / lw), noop),
        l = plane(lw, lh, lt, { fog: false });
      l.position.z = 0.285;
      g.add(l);
      const in1 = S1.indexOf(r) >= 0,
        in2 = S2.indexOf(r) >= 0;
      const en = {
        r,
        g,
        mat,
        lt,
        in1,
        in2,
        k1: p1.indexOf(r),
        k2: S2.indexOf(r),
        ya: in1 ? slotY(p1.indexOf(r), S1.length, false) : 0,
        yb: in1 ? slotY(S1.indexOf(r), S1.length, false) : 0,
        yc: in2 ? slotY(S2.indexOf(r), S2.length, pinned) : 0,
        val: -1,
        post: !in1,
        tint: new T.Color(0xffffff),
      };
      drawRow(
        en,
        in1
          ? { rank: r.prevRank, score: r.prev }
          : {
              rank: r.rank,
              score: r.score,
              gain: true,
              move: r.prevRank - r.rank,
            }
      );
      return en;
    });
    BD.bw = W * K;
    BD.bh = NR * pitch * K;
    /* the camera stands where it would for a full deck, so a room of one or two is shown at the
       same distance as a full one and its few rows are not blown up to the width of the window */
    BD.fit = (tall ? 6 : 7) * pitch * K;
    /* and it looks where it would for a full deck. The camera aims at the middle of the deck,
       so a short deck standing on the floor pulled the camera down to the foot of the stage
       and tipped the whole room up behind it. A deck of one or two rows hangs at the height
       of a full deck's middle instead: same camera, same room, whoever is playing. */
    BD.cy = Math.max(BD.bh, BD.fit) / 2 + 0.95;
    BD.topY = BD.cy + ((NR - 1) / 2) * pitch * K;
    BD.t = 0;
    BD.burst = false;
    BD.two = two;
    BD.tEnd = two ? 4.8 : 3.1;
    S.boardDur = two ? 8200 : 6400;
  }

  /* ---------- winners: Curtain Call ----------
     The quiz ends the way an award night ends, in the same room, from the same seats. The house dims, a spotlight
     searches the seats, and the three winners are lifted out of the crowd onto the stage one by one; first place
     gets the cup and the whole house jumps. Then the house lights come up and the room re-seats itself by rank, in a
     wave from the stage outwards, so the amphitheatre itself is the final standings: front row centre is fourth.
     A player's camera then visits their own seat. The host's settles on the approved angle over the ranked room, and
     the spotlight will find any seat the host names. Every player is one instance of the crowd, so the count is free. */
  const CC = {
    on: false,
    t: 0,
    rows: [],
    n: 0,
    seatOf: [],
    game: [],
    ranked: [],
    top: [],
    steps: [],
    cards: [],
    nums: [],
    cup: null,
    beam: null,
    dyn: null,
    you: -1,
    host: true,
    find: -1,
    findT: -9,
    lamp: new V3(),
    lampT: new V3(),
    lampOn: 0,
    dim: 0,
    wave: 0,
    visit: 0,
    T: {
      dim: 0,
      w3: 3.4,
      w2: 7.4,
      w1: 11.6,
      up: 16.2,
      visit: 19.2,
      idle: 20.5,
    },
    cur: -1,
    lookAt: new V3(0, 2.4, 0),
    firedTop: {},
    fired1: false,
    firedUp: false,
    lit: {},
    air: 0,
    pos: null,
    seated: null,
    bob: null,
  };
  const ccSteps = [
      [1, 0, 4.7, C.sun],
      [2, -1.62, 3.7, C.coral],
      [3, 1.62, 2.8, 0xa5e6c4],
    ],
    CCBW = 1.5,
    CCBD = 1.05,
    CCSINK = 0.35; /* place, x, height, colour: first place stands in the middle; every bar is 1.5 wide and 1.05 deep, and its foot goes 0.35 below the stage floor */
  const flatRR = (w, d, r) => {
    const sh = new T.Shape(),
      x = -w / 2,
      y = -d / 2;
    sh.moveTo(x + r, y);
    sh.lineTo(x + w - r, y);
    sh.quadraticCurveTo(x + w, y, x + w, y + r);
    sh.lineTo(x + w, y + d - r);
    sh.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
    sh.lineTo(x + r, y + d);
    sh.quadraticCurveTo(x, y + d, x, y + d - r);
    sh.lineTo(x, y + r);
    sh.quadraticCurveTo(x, y, x + r, y);
    const g = new T.ShapeGeometry(sh, 8);
    g.rotateX(-Math.PI / 2);
    return g;
  };
  const CCH = 0.8; /* the bars' heading: turned a little to the viewer's right, where the hero's blocks are turned a little to the left */
  const CCW = 1.15; /* a winner on a bar is drawn a little larger than a ball in the crowd */
  const ccG = new T.Group();
  ccG.visible = false;
  scene.add(ccG);
  const lamp = new T.SpotLight(0xfff1b0, 0, 40, 0.19, 0.5, 1.2);
  lamp.position.set(0, 14, 0);
  scene.add(lamp, lamp.target);
  const lampCone = new T.Mesh(
    new T.ConeGeometry(1, 1, 36, 1, true).translate(0, -0.5, 0),
    new T.MeshBasicMaterial({
      color: 0xffe98a,
      transparent: true,
      opacity: 0,
      alphaMap: coneAlpha,
      depthWrite: false,
      side: T.DoubleSide,
      fog: false,
    })
  );
  lampCone.visible = false;
  lampCone.renderOrder = 21;
  scene.add(lampCone);
  /* The dark studio. The stage and the house are paper (unlit colour), so turning lamps down cannot make them dark.
     Instead a sheet of darkness is laid over the whole picture. The follow spot is one soft round opening in it.
     A lit bar is not an opening: the bar, its winner and (for first place) the cup are stencilled, so the darkness
     lifts from exactly their outlines and from nothing around them. Sheet 0 covers the room. Sheets 1 to 3 cover the
     outlines of the three bars and ignore the follow spot, so a bar can never catch light before its own comes on.
     Sheets 4 to 6 cover the outlines of the three winners (and the cup): the follow spot lights them in their seats
     and in the air, and their bar's light takes over when they land. The beams, the
     name cards and the confetti are drawn on top. */
  const darkU = {
    uH: {
      value: [
        new T.Vector4(),
        new T.Vector4(),
        new T.Vector4(),
        new T.Vector4(),
      ],
    },
    uS: { value: [0, 0, 0, 0] },
    uP: { value: [2, 4, 4, 4] },
    uE: { value: [0.58, 0.8, 0.8, 0.8] },
    uDark: { value: 0 },
    uCol: { value: new T.Vector3(0.075, 0.066, 0.1) },
  };
  const darkGeo = new T.PlaneGeometry(2, 2),
    darks = [0, 1, 2, 3, 4, 5, 6].map((ref) => {
      const m = new T.Mesh(
        darkGeo,
        new T.ShaderMaterial({
          transparent: true,
          depthTest: false,
          depthWrite: false,
          stencilWrite: true,
          stencilFunc: T.EqualStencilFunc,
          stencilRef: ref,
          stencilFail: T.KeepStencilOp,
          stencilZFail: T.KeepStencilOp,
          stencilZPass: T.KeepStencilOp,
          uniforms: Object.assign(
            {
              uK: { value: 1 },
              uSpot: { value: ref >= 1 && ref <= 3 ? 0 : 1 },
            },
            darkU
          ),
          vertexShader:
            "void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }",
          fragmentShader:
            "uniform vec4 uH[4]; uniform float uS[4]; uniform float uP[4]; uniform float uE[4]; uniform float uDark; uniform float uK; uniform float uSpot; uniform vec3 uCol; void main(){ float lit = 0.0; for (int i = 0; i < 4; i++) { vec2 d = abs(gl_FragCoord.xy - uH[i].xy) / max(uH[i].zw, vec2(1.0)); float r = pow(pow(d.x, uP[i]) + pow(d.y, uP[i]), 1.0 / uP[i]); lit = max(lit, (1.0 - smoothstep(uE[i], 1.0, r)) * uS[i]); } gl_FragColor = vec4(uCol, uDark * uK * (1.0 - lit * uSpot)); }",
        })
      );
      m.frustumCulled = false;
      m.renderOrder = 20;
      m.visible = false;
      scene.add(m);
      return m;
    });
  const setDark = (on) =>
    darks.forEach((m) => {
      m.visible = on;
    });
  const ccMask = (ref) =>
    new T.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: false,
      transparent: true,
      side: T.DoubleSide,
      stencilWrite: true,
      stencilRef: ref,
      stencilFunc: T.AlwaysStencilFunc,
      stencilZPass: T.ReplaceStencilOp,
    }); /* draws nothing: it only marks where this object is the nearest thing on screen */
  const lampPool = flat(
    new T.CircleGeometry(1, 48),
    new T.MeshBasicMaterial({
      map: poolTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }),
    0,
    0.06,
    0,
    6
  );
  lampPool.visible = false;
  function ccBuild(rows, youI, host) {
    if (CC.dyn) {
      CC.dyn.traverse((o) => {
        if (o.isSprite) return;
        if (o.geometry) o.geometry.dispose();
        if (o.material && o.material !== inkMat && o.material !== inkNF) {
          if (o.material.map) o.material.map.dispose();
          o.material.dispose();
        }
      });
      ccG.remove(CC.dyn);
    }
    const dyn = new T.Group();
    ccG.add(dyn);
    const n = Math.min(rows.length, NT);
    Object.assign(CC, {
      dyn,
      rows,
      n,
      you: youI < n ? youI : -1,
      host,
      t: 0,
      find: -1,
      findT: -9,
      lampOn: 0,
      dim: 0,
      wave: 0,
      visit: 0,
      cur: -1,
      firedTop: {},
      fired1: false,
      firedUp: false,
      lit: {},
      air: 0,
      steps: [],
      cards: [],
      nums: [],
      top: [],
    });
    CC.pos = new Float32Array(n * 3);
    CC.seated = new Uint8Array(n);
    /* where everyone sat during the game (a fixed shuffle, so replay looks the same), and where rank puts them */
    let seed = 7;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    /* The house is always full and in full colour: the players sit scattered through it among the rest of the audience,
       so the winners are picked out of a crowd and no row is ever empty. Only the three winners leave their seats. */
    const order = seats.map((_, i) => i);
    for (let i = NT - 1; i > 0; i--) {
      const k = Math.floor(rnd() * (i + 1)),
        a = order[i];
      order[i] = order[k];
      order[k] = a;
    }
    /* The podium is the first three of the list as it stands, in the order the results give them.
       Ranks are not places: when scores tie, several players share a rank (two firsts, then a
       second), so a player's place on the podium is kept apart from the rank written on the bar. */
    CC.top = rows
      .map((_, i) => i)
      .slice(0, n)
      .sort((a, b) => rows[a].rank - rows[b].rank || a - b)
      .slice(0, 3);
    CC.place = new Int8Array(n).fill(-1);
    CC.top.forEach((i, k) => {
      CC.place[i] = k;
    });
    ccWinnerSeats(order);
    CC.inst = order.slice(0, n);
    CC.game = CC.inst;
    CC.isP = new Int16Array(NT).fill(-1);
    CC.inst.forEach((si, i) => {
      CC.isP[si] = i;
    });
    CC.aMid = -Math.PI / 2;
    CC.aHalf = 1.5;
    CC.lamp.set(0, 1.2, -8);
    CC.lampT.set(0, 1.2, -8);
    /* where the follow spot starts, and the arc of the house it searches */ ccPlace();
    CC.sig = "";
    /* The running order is made for the winners there are. A place nobody holds is not announced
       and takes no time: with two players the first call is second place, with one it is the winner. */
    {
      const T = CC.T;
      let at = 3.4;
      T.w3 = at;
      if (CC.top[2] != null) at += 4.0;
      T.w2 = at;
      if (CC.top[1] != null) at += 4.2;
      T.w1 = at;
      T.up = at + 4.6;
      T.visit = T.up + 3.0;
      T.idle = T.up + 4.3;
    }
    CC.bob = new Float32Array(n);
    for (let i = 0; i < n; i++) CC.bob[i] = rnd() * 6.283;
    /* The bars: three separate blocks at the exact centre of the stage's rings, well inside the inner one. They stand
       0.1 apart, which is exactly the two ink outlines between them, so the joint is one clean ink line: no gap to see
       through and no bar running into its neighbour. Each goes a little way into the floor so no rounded bottom edge
       shows, and each has an ink ground line and the theme's hard shadow. They do not move. */
    const podG = new T.Group();
    podG.position.set(0, 0, 0);
    podG.rotation.y = CCH;
    dyn.add(podG);
    CC.podG = podG;
    /* The podium: three upright blocks with the answer blocks' finish, first place in the middle. Nothing of them is on
       the stage before a winner is called: each bar rises out of the floor itself, and only then does its ink line
       appear where it meets the ground. Its foot stays below the floor, so it is part of the stage, never set on it.
       Each bar carries its place in a white badge, and the winner's name and score, large, on its front. */
    ccSteps.forEach(([p, x, h, c]) => {
      const g = new T.Group(),
        sl = new T.Group(),
        w = CCBW,
        d = CCBD,
        full = h + CCSINK;
      g.position.set(x, 0, 0);
      g.add(sl);
      const mt = std(c, { emissive: c, emissiveIntensity: 0 }),
        m = new T.Mesh(rbox(w - 0.14, full - 0.14, d - 0.14, 0.22), mt),
        e = rboxE(w - 0.14, full - 0.14, d - 0.14, 0.22),
        mask = new T.Mesh(e.geometry, ccMask(p));
      mask.renderOrder = 19;
      [m, e, mask].forEach((o) => {
        o.position.y = h - full / 2;
        sl.add(o);
      });
      m.castShadow = true;
      const r = rows[CC.top[p - 1]],
        lab = plane(
          1.24,
          1.55,
          tex(512, 640, (x2) => {
            x2.fillStyle = "#fff";
            x2.beginPath();
            x2.arc(256, 150, 112, 0, 6.2832);
            x2.fill();
            x2.lineWidth = 14;
            x2.strokeStyle = INK;
            x2.stroke();
            x2.fillStyle = INK;
            x2.textAlign = "center";
            x2.textBaseline = "middle";
            x2.font = "800 150px " + DISP;
            x2.fillText(String(r ? r.rank : p), 256, 162);
            if (r) {
              let sz = 124;
              do {
                sz -= 4;
                x2.font = "800 " + sz + "px " + DISP;
              } while (x2.measureText(r.name).width > 480 && sz > 44);
              x2.fillText(r.name, 256, 400);
              x2.font = "700 66px " + DISP;
              x2.globalAlpha = 0.75;
              x2.fillText(r.score.toLocaleString() + " pts", 256, 530);
              x2.globalAlpha = 1;
            }
          }),
          { fog: false }
        );
      lab.position.set(0, h - 0.2 - 0.775, d / 2 + 0.014);
      lab.renderOrder = 12;
      sl.add(
        lab
      ); /* place, name and score on the bar's front, just under its top */
      const foot = new T.Mesh(
        flatRR(w + 0.12, d + 0.12, 0.28),
        new T.MeshBasicMaterial({ color: C.ink })
      );
      foot.position.y = 0.052;
      foot.renderOrder = 5;
      const shd = new T.Mesh(
        flatRR(w + 0.1, d + 0.1, 0.28),
        new T.MeshBasicMaterial({
          color: C.ink,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        })
      );
      shd.position.set(
        0.3 * Math.cos(CCH) - 0.17 * Math.sin(CCH),
        0.048,
        0.3 * Math.sin(CCH) + 0.17 * Math.cos(CCH)
      );
      shd.renderOrder = 4;
      foot.visible = shd.visible = false;
      g.add(
        foot,
        shd
      ); /* the ink line and the hard shadow on the floor: they exist only once the bar has come up */
      sl.visible = false;
      podG.add(g);
      const mats = [mt];
      const beam = new T.Mesh(
        lampCone.geometry.clone(),
        new T.MeshBasicMaterial({
          color: 0xffe98a,
          transparent: true,
          opacity: 0,
          alphaMap: coneAlpha,
          depthWrite: false,
          side: T.DoubleSide,
          fog: false,
        })
      );
      beam.renderOrder = 21;
      beam.visible = false;
      dyn.add(beam); /* the standing light on this bar, seen in the dark air */
      const pool = new T.Mesh(
        new T.CircleGeometry(1, 40),
        new T.MeshBasicMaterial({
          map: poolTex,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          fog: false,
        })
      );
      pool.rotation.x = -Math.PI / 2;
      pool.renderOrder = 21;
      pool.visible = false;
      dyn.add(
        pool
      ); /* the light this bar's lamp throws on the floor round it */
      CC.steps.push({
        g,
        sl,
        foot,
        shd,
        p,
        x,
        h,
        c,
        w: new V3(),
        beam,
        mats,
        pool,
      });
    });
    CC.ballMask = [1, 2, 3].map((p) => {
      const m = new T.Mesh(new T.SphereGeometry(0.338, 24, 18), ccMask(p + 3));
      m.renderOrder = 19;
      m.visible = false;
      dyn.add(m);
      return m;
    }); /* each winner's exact outline, lit together with their bar */
    CC.cup = ccTrophy();
    CC.cup.visible = false;
    podG.add(CC.cup);
    CC.beam = new T.Mesh(
      new T.CylinderGeometry(0.5, 0.42, 1, 24, 1, true).translate(0, 0.5, 0),
      new T.MeshBasicMaterial({
        color: C.sun,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
        side: T.DoubleSide,
        fog: false,
        blending: T.AdditiveBlending,
      })
    );
    CC.beam.visible = false;
    dyn.add(CC.beam);
    /* winners' seats glow after they leave */
    CC.glows = CC.top.map((i) => {
      const si = CC.game[i],
        s = seats[si],
        g = flat(
          new T.CircleGeometry(0.5, 32),
          new T.MeshBasicMaterial({
            color: C.sun,
            transparent: true,
            opacity: 0,
            depthWrite: false,
          }),
          s.x,
          s.y - 0.3,
          s.z,
          6
        );
      dyn.add(g);
      return g;
    });
    for (let j = 0; j < NT; j++) {
      const p = CC.isP[j];
      if (p >= 0) tok.setColorAt(j, col.set(rows[p].color));
      else tok.setColorAt(j, col.set(seatColor(j)));
    }
    tok.instanceColor.needsUpdate = true; /* everyone in full colour: the players in their own, the rest of the house in the room's colours */
  }
  S.cc = (cmd, o) => {
    o = o || {};
    if (cmd === "start") {
      PS.on = true;
      PS.phase = "cc";
      PS.hover = -1;
      PS.paused = false;
      CC.on = true;
      ccBuild(o.rows || [], o.you == null ? -1 : o.you, o.host !== false);
      CC.key = o.key || "";
      /* every screen in the room starts from the moment the quiz ended, not from the moment its own
         page finished loading: a screen that was slower to open skips that much of the lights going
         down, never any of the winners */
      CC.t = clamp(o.lead || 0, 0, CC.T.w3 - 1.4);
      CC.began = performance.now() - CC.t * 1000;
    } else if (cmd === "final") {
      if (CC.t < CC.T.idle) {
        CC.t = CC.T.idle + 0.01;
        [0, 1, 2].forEach((k) => {
          CC.firedTop[k] = true;
        });
        CC.fired1 = CC.firedUp = true;
        if (!RM && CC.podG)
          burst(new V3(CC.podG.position.x, 6.4, CC.podG.position.z), 70, 1.0);
      }
    } /* one small burst over the podium greets whoever opens the page directly; nothing loops after it */
    /* the scoreboard page opens on the finished ceremony: winners on their bars, house lights up, no replay of the bursts for each place */
    else if (cmd === "skip") {
      if (CC.t < CC.T.up) CC.t = CC.T.up - 0.1;
    } else if (cmd === "find") {
      CC.find = o.i == null ? -1 : o.i;
      CC.findT = CC.t;
    } else if (cmd === "stop") {
      CC.on = false;
      hemi.intensity = 1.9;
      key.intensity = 1.5;
      lamp.intensity = 0;
      ccEnv(1);
      scene.background.copy(ccBase);
      scene.fog.color.copy(ccBase);
      lampCone.visible = lampPool.visible = false;
      setDark(false);
      darkU.uDark.value = 0;
      conf.material.transparent = false;
      conf.renderOrder = 0;
      seats.forEach((s, i) => tok.setColorAt(i, col.set(seatColor(i))));
      tok.instanceColor.needsUpdate = true;
    }
  };
  S.ccKey = () => (CC.on ? CC.key : null);
  S.ccPick = (x, y) => {
    if (!CC.on || S.route !== "podium") return -1;
    playNdc.set(
      (x / window.innerWidth) * 2 - 1,
      -(y / window.innerHeight) * 2 + 1
    );
    playRay.setFromCamera(playNdc, cam);
    tok.boundingSphere = null;
    const h = playRay.intersectObject(tok, false)[0];
    return h && h.instanceId != null ? CC.isP[h.instanceId] : -1;
  };
  S.ccInfo = () => {
    const t = CC.t,
      T = CC.T;
    return {
      phase:
        t < T.w3
          ? "dim"
          : t < T.w2
            ? "third"
            : t < T.w1
              ? "second"
              : t < T.up
                ? "first"
                : t < T.visit
                  ? "reseat"
                  : t < T.idle
                    ? "visit"
                    : "idle",
      find: CC.find,
    };
  };
  const ccV = new V3(),
    ccW = new V3(),
    ccS = new V3(),
    ccYou = new V3(),
    ccBase = new T.Color(C.canvas);
  let ccMats = null,
    ccEnvK = 1;
  function ccEnv(k) {
    if (Math.abs(k - ccEnvK) < 0.01) return;
    ccEnvK = k;
    if (!ccMats) {
      const seen = new Set();
      ccMats = [];
      scene.traverse((o) => {
        const m = o.material;
        if (m && m.isMeshStandardMaterial && !seen.has(m)) {
          seen.add(m);
          ccMats.push([m, m.envMapIntensity]);
        }
      });
    }
    ccMats.forEach(([m, b]) => {
      m.envMapIntensity = b * k;
    });
  }
  /* The winners' shot, without sway: on a wide window, the home page's line of sight (the pose it holds as "Doors open"
     arrives), from a tenth further back so the bars and the line-up in front of them sit comfortably in the picture.
     On a phone, straight on to the bars from the same height, as close as the line-up allows. */
  function ccShot() {
    const Hh = window.innerHeight,
      ins = PS.ins,
      fh = Math.max(0.3, (Hh - ins.top - ins.bottom) / Hh);
    if (aspect >= 0.95) {
      pose(HOME[0], HOME[1], 1);
      tp.sub(tl).multiplyScalar(1.1).add(tl);
      if (aspect < 1.85)
        tp.sub(tl)
          .multiplyScalar(Math.min(1.3, Math.pow(1.85 / aspect, 0.6)))
          .add(
            tl
          ); /* on a narrower window, step a little back along the same line of sight */
      const u2 = (0.828 * tp.distanceTo(tl)) / Hh,
        dy = ((ins.top - ins.bottom) / 2) * u2 * 0.6;
      tp.y += dy;
      tl.y +=
        dy; /* stay clear of the bars at the top and bottom without changing the angle */
      const open = clamp(1 - ins.right / (0.15 * window.innerWidth), 0, 1);
      if (open > 0) {
        const sh = open * 0.12 * aspect * 16 * 0.8284;
        va.subVectors(tl, tp).setY(0).normalize();
        tp.x += va.z * sh;
        tp.z -= va.x * sh;
        tl.x += va.z * sh;
        tl.z -= va.x * sh;
      } /* with no panels on the right (the player's screen), the camera steps sideways so the whole stage sits about an eighth of the screen further right and fills that side; the angle is unchanged */
      if (S.route === "scoreboard" && ins.right > 0) {
        /* on the scoreboard page the results sheet takes the right of the screen: the camera steps a little back and then sideways, by exactly the distance that puts the podium in the middle of the part that is left; the angle is unchanged */
        tp.sub(tl).multiplyScalar(1.08).add(tl);
        const W = window.innerWidth,
          xt = (W - ins.right) / W - 1,
          P = CC.podG ? CC.podG.position : va.set(0, 0, 0);
        vb.subVectors(tl, tp).normalize();
        const hl = Math.hypot(vb.x, vb.z) || 1,
          rx = -vb.z / hl,
          rz = vb.x / hl,
          px = P.x - tp.x,
          py = 2.3 - tp.y,
          pz = P.z - tp.z,
          d = px * vb.x + py * vb.y + pz * vb.z,
          sh = clamp(xt * d * 0.4142 * aspect - (px * rx + pz * rz), -6, 9);
        tp.x -= rx * sh;
        tp.z -= rz * sh;
        tl.x -= rx * sh;
        tl.z -= rz * sh;
      }
    } else {
      const D = Math.max(5.8 / (0.828 * aspect), 8.6 / (0.828 * fh)),
        u2 = (0.828 * D) / Hh;
      tl.set(0, 3.3 + ((ins.top - ins.bottom) / 2) * u2, 0);
      va.set(Math.sin(CCH) * 17.24, 6.4, Math.cos(CCH) * 17.24).normalize();
      tp.copy(tl).addScaledVector(va, D);
    }
  }
  /* The trophy: a two-handled gold cup on a dark plinth with a star rising out of it. It turns slowly, a soft burst of
     rays turns behind it, and small sparkles twinkle round it. Every solid part has the theme's ink outline and is
     stencilled like the winner, so it is fully lit in the dark. */
  const rayTex = tex(256, 256, (x) => {
    x.translate(128, 128);
    for (let k = 0; k < 14; k++) {
      x.rotate((Math.PI * 2) / 14);
      const g = x.createRadialGradient(0, 0, 18, 0, 0, 126);
      g.addColorStop(0, "rgba(255,214,74,.85)");
      g.addColorStop(1, "rgba(255,214,74,0)");
      x.fillStyle = g;
      x.beginPath();
      x.moveTo(0, 0);
      x.lineTo(126, -(k % 2 ? 9 : 15));
      x.lineTo(126, k % 2 ? 9 : 15);
      x.closePath();
      x.fill();
    }
  });
  const sparkTex = tex(64, 64, (x) => {
    x.translate(32, 32);
    const g = x.createRadialGradient(0, 0, 0, 0, 0, 30);
    g.addColorStop(0, "#fff");
    g.addColorStop(0.5, "#fff3b0");
    g.addColorStop(1, "rgba(255,243,176,0)");
    x.fillStyle = g;
    x.beginPath();
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4,
        r = k % 2 ? 4.5 : 30;
      x.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    x.closePath();
    x.fill();
  });
  function ccTrophy() {
    const root = new T.Group(),
      spin = new T.Group();
    root.add(spin);
    const gold = std(0xffc52e, {
        side: T.DoubleSide,
        metalness: 0.72,
        roughness: 0.17,
        envMapIntensity: 1.7,
        emissive: 0xff9a00,
        emissiveIntensity: 0.18,
      }),
      dark = std(0x3a3340, { roughness: 0.28 }),
      bright = std(C.sun, {
        metalness: 0.35,
        roughness: 0.2,
        envMapIntensity: 1.4,
        emissive: 0xffd000,
        emissiveIntensity: 0.35,
      });
    const part = (geo, mat, hull, x, y, rz) => {
      const m = new T.Mesh(geo, mat),
        e = edge(hull),
        k = new T.Mesh(hull, ccMask(4));
      k.renderOrder = 19;
      [m, e, k].forEach((o) => {
        o.position.set(x || 0, y || 0, 0);
        o.rotation.z = rz || 0;
        spin.add(o);
      });
      m.castShadow = true;
      return m;
    };
    const lathe = (pts) =>
      new T.LatheGeometry(
        pts.map((p) => new T.Vector2(p[0], p[1])),
        44
      );
    const OUT = [
        [0, 0.16],
        [0.27, 0.16],
        [0.27, 0.215],
        [0.12, 0.27],
        [0.065, 0.36],
        [0.065, 0.5],
        [0.115, 0.54],
        [0.065, 0.58],
        [0.065, 0.64],
        [0.16, 0.7],
        [0.3, 0.84],
        [0.385, 1.02],
        [0.425, 1.24],
        [0.455, 1.3],
      ],
      IN = [
        [0.415, 1.3],
        [0.375, 1.05],
        [0.265, 0.87],
        [0, 0.79],
      ];
    part(
      new T.CylinderGeometry(0.33, 0.37, 0.17, 40),
      dark,
      new T.CylinderGeometry(0.365, 0.405, 0.235, 40),
      0,
      0.085
    ); /* the plinth */
    part(
      lathe(OUT.concat(IN)),
      gold,
      lathe(
        [
          [0, 0.13],
          [0.305, 0.13],
        ].concat(
          OUT.slice(2).map((p) => [p[0] + 0.035, p[1]]),
          [[0.49, 1.34]]
        )
      )
    ); /* foot, stem, knob and bowl */
    [
      [0.445, -0.6 * Math.PI],
      [-0.445, 0.4 * Math.PI],
    ].forEach(([hx, rz]) =>
      part(
        new T.TorusGeometry(0.17, 0.038, 12, 30, Math.PI * 1.2),
        gold,
        new T.TorusGeometry(0.17, 0.07, 12, 30, Math.PI * 1.2),
        hx,
        1.02,
        rz
      )
    ); /* the two handles */
    const star = (R, r, depth) => {
      const sh = new T.Shape();
      for (let k = 0; k < 10; k++) {
        const a = Math.PI / 2 + (k * Math.PI) / 5,
          q = k % 2 ? r : R;
        if (k) sh.lineTo(Math.cos(a) * q, Math.sin(a) * q);
        else sh.moveTo(Math.cos(a) * q, Math.sin(a) * q);
      }
      sh.closePath();
      return new T.ExtrudeGeometry(sh, {
        depth,
        bevelEnabled: true,
        bevelSize: 0.018,
        bevelThickness: 0.018,
        bevelSegments: 2,
      }).translate(0, 0, -depth / 2);
    };
    part(
      star(0.2, 0.088, 0.06),
      bright,
      star(0.245, 0.125, 0.11),
      0,
      1.66
    ); /* the star, rising out of the cup */
    const sprite = (map, color, size, y, ro) => {
      const sp = new T.Sprite(
        new T.SpriteMaterial({
          map,
          color,
          transparent: true,
          depthWrite: false,
          fog: false,
        })
      );
      sp.scale.setScalar(size);
      sp.position.y = y;
      sp.renderOrder = ro;
      root.add(sp);
      return sp;
    };
    const rays = sprite(rayTex, 0xffffff, 3.3, 1.0, 21),
      halo = sprite(glowTex, 0xffd24a, 2.5, 1.0, 21),
      sparks = [0, 1, 2, 3, 4, 5, 6].map((k) => {
        const sp = sprite(sparkTex, 0xffffff, 0.3, 0, 22),
          a = k * 2.4;
        sp.position.set(
          Math.cos(a) * (0.62 + (k % 3) * 0.14),
          0.45 + ((k * 0.37) % 1) * 1.35,
          Math.sin(a) * 0.3
        );
        return sp;
      });
    root.userData = { spin, rays, halo, sparks };
    return root;
  }
  const ccCam = new T.PerspectiveCamera(45, 1, 0.1, 220);
  function ccAim() {
    const sp0 = ccW.copy(tp),
      sl0 = ccS.copy(tl);
    ccShot();
    ccCam.position.copy(tp);
    ccCam.aspect = aspect;
    ccCam.updateProjectionMatrix();
    ccCam.lookAt(tl);
    ccCam.updateMatrixWorld(true);
    const az = Math.atan2(tp.x, tp.z);
    tp.copy(sp0);
    tl.copy(sl0);
    return az;
  } /* a copy of the camera as it will stand for this shot; returns the direction it sees the bars from */
  /* The three winners are given seats well inside the picture (left, middle and right of the house as the viewer
     sees it), so the follow spot always finds them in plain view, never at the edge of the screen or behind a panel. */
  function ccWinnerSeats(order) {
    ccAim();
    const Wd = window.innerWidth,
      Hh = window.innerHeight,
      wide = aspect >= 0.95,
      x0 = (wide ? 0.08 : 0.12) * Wd,
      x1 = (wide ? 0.7 : 0.88) * Wd,
      y0 = Math.max(PS.ins.top, wide ? 70 : 96) + 44,
      y1 = (wide ? 0.56 : 0.42) * Hh;
    ccV.set(0, 1.5, 0).project(ccCam);
    const xb = ((ccV.x + 1) / 2) * Wd,
      clear =
        (wide ? 0.15 : 0.3) *
        Wd; /* where the bars stand on screen, and how far from them a winner's seat must be */
    const ok = seats
      .map((s, si) => {
        ccV.set(s.x, s.y, s.z);
        const d = ccV.distanceTo(ccCam.position);
        ccV.project(ccCam);
        const x = ((ccV.x + 1) / 2) * Wd,
          y = ((1 - ccV.y) / 2) * Hh;
        return x > x0 &&
          x < x1 &&
          y > y0 &&
          y < y1 &&
          d > 15 &&
          Math.abs(x - xb) > clear
          ? { si, x }
          : null;
      })
      .filter(Boolean)
      .sort((a, b) => a.x - b.x);
    if (ok.length < 6) return;
    [
      [3, 0.8],
      [2, 0.2],
      [1, 0.5],
    ].forEach(([rank, f]) => {
      const i = CC.top[rank - 1];
      if (i == null || i >= order.length) return;
      const si = ok[Math.round(f * (ok.length - 1))].si,
        j = order.indexOf(si);
      if (j < 0) return;
      const t0 = order[i];
      order[i] = order[j];
      order[j] = t0;
    });
  }
  function ccPlace() {
    CC.spot = CC.rows.map((r, i) => {
      if (CC.place[i] >= 0 || i >= CC.n) return null;
      const q = seats[CC.game[i]];
      return { x: q.x, y: q.y, z: q.z, seat: CC.game[i], stay: true };
    });
  } /* only the three winners leave their seats; when the lights come up everyone else cheers where they sit */
  function ccSeatPos(si, out) {
    const s = seats[si];
    return out.set(s.x, s.y, s.z);
  }

  /* ---------- cameras: every page is a pose (a) that scroll carries to a second pose (b) ---------- */
  const P = (px, py, pz, sx, sy, sz, ox, oy, noy) => ({
    p: [px, py, pz],
    s: [sx, sy, sz],
    ox: ox || 0,
    oy: oy || 0,
    noy: noy == null ? oy || 0 : noy,
  });
  const HOME = [
    P(0, 2.7, 9.8, 0, 2.5, 0, -2.9, 0, 4.4),
    P(8.5, 6.5, 10, 0, 1.6, -5, 4.2, 0, 2.2),
    P(15.2, 3.2, 5.6, 19, 1.9, -8, -4.1, 0, 1.6),
    P(
      -20,
      3.6,
      13.5,
      -24,
      3,
      4,
      2.8,
      0,
      1.6
    ) /* from here the cards are the subject, so the stage steps down: an empty floor seen from above,
       then the report bars alone, then the empty house */,
    P(0, 13.5, 5.2, 0, 0, -0.4, 0, 0, 0),
    P(0, 4.3, 4.6, 0, 2.45, -6.4, 3.3, -0.2, -2.3),
    P(0, 10, 19, 0, 0.5, -2, 0, -3.4, 0),
  ];
  const CAMS = {
    quizzes: [
      P(70, 5.2, 4, 70, 4.2, -12, 0, 0, 0),
      P(70, 17, 2, 70, 0, -12, 0, 0, 0),
    ] /* a quiet stage under the wheel; scrolling lifts the camera away as the wall takes over */,
    library: [
      P(18.5, 8, -19, 30, 4, -44, -4, -2),
      P(21, 6, -39, 30, 4, -58, -3, -2),
    ],
    categories: [
      P(42, 10, -21, 30, 4, -46, -3, -2),
      P(40, 7, -36, 30, 4, -56, -3, -2),
    ],
    join: [
      P(8.2, 6.2, 13.2, 0.4, 0.9, -0.8, -5.3, 0, 2.6),
      P(4.4, 3.3, 0.6, 0.67, 1.0, -6.26, -1.3, 0, 1.0),
    ] /* a: the stage with your path; b: follows your ball to its seat */,
    lobby: [P(0, 7, 14, 0, 1.2, -4, 0, 0, 0), P(0, 11, 16, 0, 1, -4)],
    /* the player's lobby: low and close in front of the rows, so the front row, where players
       sit down first, is the largest thing on the floor. (The host's own lobby is `host`.) */
    /* host a: back from the stage, the rows seen from the front and the board over the middle;
       b: "Present", straight in front of the board */
    host: [
      P(
        HOST_EYE[0],
        HOST_EYE[1],
        HOST_EYE[2],
        HOST_EYE[3],
        HOST_EYE[4],
        HOST_EYE[5],
        0,
        0,
        0
      ),
      P(
        0,
        WALL_Y + WALL_H / 2 - 0.3,
        WALL_CZ - WALL_R + 18.5,
        0,
        WALL_Y + WALL_H / 2,
        WALL_CZ - WALL_R
      ),
    ],
    play: [P(0, 2.8, 9.4, 0, 2.8, 0), P(0, 2.8, 9.4, 0, 2.8, 0)],
    podium: [P(19, 3.4, 4, 19, 2.9, -8), P(24, 7, 1.5, 19, 2, -8)],
    solo: [P(14, 3.4, 0.6, 19, 2.2, -8, 0, -1.3), P(13, 7, 2.2, 19, 2, -8)],
    dashboard: [P(-10, 9, 14, 0, 1, -2, 0, -2.5), P(-3, 13, 18, 0, 1, -2)],
    editor: [
      P(7, 4, 10.5, 0, 2.4, 0, -4.4, -2.6),
      P(9, 7, 11, 0, 2.2, 0, -3, -1.5),
    ],
    ai: [
      P(-23.5, 3.4, 12.8, -24, 3, 4, -3, -1.3),
      P(-20.5, 5.5, 13.8, -24, 3, 4, -2, -1),
    ],
    /* a full house around the stage; the page's own cameras (recap, question, participants)
       are worked out every frame from what it shows */
    analysis: [P(0, 4.3, 13.9, 0, 3.3, 0), P(0, 4.3, 13.9, 0, 3.3, 0)],
    lost: [P(0.01, 15, 3, 0, 0, 0), P(0.01, 19, 5, 0, 0, 0)],
  };
  const camP = new V3(0, 4, 20),
    camL = new V3(0, 2.4, 0),
    tp = new V3(),
    tl = new V3(),
    va = new V3(),
    vb = new V3();
  /* the picture never follows the cursor: the camera and the stage move only with the show */
  let aspect = 1;

  /* ---------- quiz analysis: the room the quiz was played in ----------
     Three pictures of one stage, all from the prototype (v24) with its numbers unchanged:
     the results screen hung over the stage (recap), a question replayed on it, and the whole
     house with a follow spot on one player (participants).
     Player k sits in seat guests[k]: the front row first, from its middle outwards. */
  const AN = { n: 0, rec: false, house: false, spotSeat: -1 };
  let lookK = 0,
    lookY = 2;
  /* room {n, colors}: who sat where; no argument: everyone goes back to the house colours */
  S.room = (o) => {
    if (!o) {
      S.house(false);
      seats.forEach((st) => {
        st.hop = null;
      });
      if (!AN.n) return;
      AN.n = 0;
      for (let i = 0; i < NT; i++) tok.setColorAt(i, col.set(seatColor(i)));
      tok.instanceColor.needsUpdate = true;
      return;
    }
    AN.n = Math.min(o.n, NT);
    for (let k = 0; k < NT; k++) {
      const i = guests[k];
      tok.setColorAt(
        i,
        col.set((k < AN.n && o.colors && o.colors[k]) || seatColor(i))
      );
    }
    tok.instanceColor.needsUpdate = true;
  };

  /* The results screen: a board of the same paper and ink as the rest of the studio, hung on two
     cables from the rig. It is lowered in tilted, the cables take its weight, it swings and
     settles, and it never hangs perfectly still. What it shows is the page's own panel, drawn
     every frame onto the board's face through the camera, so it has the stage's perspective and
     can still be read and clicked. */
  const RS = {
    el: null,
    w: 900,
    h: 409,
    Ww: 9.6,
    Hw: 4.363,
    fy: 0.485,
    g: new T.Group(),
    b: new T.Group(),
    cab: [],
    built: "",
    show: false,
    fall: false,
    lift: 0,
    lt: 0,
    y: 16,
    vy: 0,
    ax: 0,
    vx: 0,
    az: 0,
    vz: 0,
    bx: 0,
    bvx: 0,
    bz: 0,
    bvz: 0,
    L: 9,
    yb: 1.05,
    c: [new V3(), new V3(), new V3(), new V3()],
    a: new V3(),
    q: new V3(),
    d: new V3(),
    up: new V3(0, 1, 0),
  };
  RS.g.visible = false;
  RS.g.add(RS.b);
  scene.add(RS.g);
  function rsBuild() {
    const bw = RS.Ww + 0.5,
      bh = RS.Hw + 0.5;
    [RS.g, RS.b].forEach((grp) =>
      grp.children.slice().forEach((m) => {
        if (m === RS.b) return;
        if (m.geometry) m.geometry.dispose();
        /* the ink outline shares one material across the stage */
        if (m.userData.own) m.material.dispose();
        grp.remove(m);
      })
    );
    const own = (m) => {
      m.userData.own = true;
      return m;
    };
    const board = own(
      new T.Mesh(rbox(bw - 0.14, bh - 0.14, 0.34 - 0.14, 0.3), std(0xfffdf7))
    );
    board.castShadow = true;
    RS.b.add(board, rboxE(bw - 0.14, bh - 0.14, 0.34 - 0.14, 0.3));
    RS.b.position.set(0, -RS.L - bh / 2, 0);
    RS.cab = [-1, 1].map((sd) => {
      /* the clamp on the board's top edge that a cable ends in */
      const lug = own(
        new T.Mesh(rbox(0.28 - 0.1, 0.24 - 0.1, 0.4 - 0.1, 0.07), std(C.ink))
      );
      lug.position.set(sd * RS.Ww * 0.3, bh / 2 + 0.04, 0);
      RS.b.add(lug);
      const cab = own(
        new T.Mesh(
          new T.CylinderGeometry(0.035, 0.035, 1, 8),
          new T.MeshBasicMaterial({ color: C.ink })
        )
      );
      cab.userData.sd = sd;
      RS.g.add(cab);
      return cab;
    });
  }
  /* screen {el, w, h, fy, phone}: the panel, its size in pixels and how far down the window its
     middle stands (0 to 1); no argument: the screen is put away */
  S.screen = (o) => {
    if (!o) {
      if (RS.el) RS.el.style.visibility = "";
      RS.el = null;
      RS.show = false;
      RS.g.visible = false;
      RS.y = 16;
      RS.lift = RS.lt = 0;
      AN.rec = false;
      return;
    }
    RS.el = o.el;
    RS.w = o.w;
    RS.h = o.h;
    RS.fy = o.fy;
    RS.Ww = o.phone ? 4.5 : 9.6;
    RS.Hw = (RS.Ww * o.h) / o.w;
    RS.yb = o.phone ? 0.8 : 1.05;
    const id = RS.Ww.toFixed(2) + "/" + RS.Hw.toFixed(2);
    if (id !== RS.built) {
      RS.built = id;
      rsBuild();
    }
  };
  /* drop: the first time, it falls in from the rig; after that it is let down again */
  S.screenShow = (on, drop) => {
    if (on && !RS.show) {
      RS.show = true;
      RS.vy = 0;
      if (RM) {
        RS.y = RS.ax = RS.vx = RS.az = RS.vz = 0;
        RS.bx = RS.bvx = RS.bz = RS.bvz = 0;
        RS.fall = false;
      } else {
        RS.fall = true;
        if (drop) {
          RS.y = 15;
          RS.ax = 0.13;
          RS.az = -0.075;
          RS.bx = 0.42;
          RS.bz = -0.2;
          RS.vx = RS.vz = RS.bvx = RS.bvz = 0;
        } else {
          RS.y = Math.max(RS.y, 9);
          RS.bx = 0.14;
          RS.bz = -0.05;
        }
      }
    } else if (!on) RS.show = false;
    AN.rec = !!on;
  };
  /* the page's scroll winds the screen up into the rig: 0 hanging, 1 gone */
  S.screenLift = (u) => {
    RS.lift = clamp(u || 0, 0, 1);
  };
  function rsTick(dt0, t) {
    if (!RS.el) return;
    const n = 2,
      dt = Math.min(dt0, 0.04) / n;
    for (let k = 0; k < n; k++) {
      if (!RS.show) {
        /* lifted away while a question is replayed */
        RS.y = damp(RS.y, 16, 4.5, dt);
        RS.vy = 0;
      } else if (RS.fall) {
        RS.vy -= 58 * dt;
        RS.y += RS.vy * dt;
        if (RS.y <= 0) {
          /* the cables go tight: most of the fall is taken up, the rest becomes swing */
          RS.y = 0;
          RS.fall = false;
          RS.vy *= 0.07;
          RS.vx -= 0.2;
          RS.vz += 0.09;
          RS.bvx -= 2.6;
          RS.bvz += 1.1;
        }
      } else {
        const tg = RS.lift * 16;
        RS.vy += (-130 * (RS.y - tg) - (tg > 0.05 ? 20 : 11) * RS.vy) * dt;
        RS.y += RS.vy * dt;
        RS.vx += (tg - RS.lt) * 0.012;
        RS.lt = tg;
      }
      const ix = RM ? 0 : 0.011 * Math.sin(t * 0.8),
        iz = RM ? 0 : 0.006 * Math.sin(t * 0.63 + 1);
      RS.vx += (-5.3 * (RS.ax - ix) - 0.8 * RS.vx) * dt;
      RS.ax += RS.vx * dt;
      RS.vz += (-5.3 * (RS.az - iz) - 0.8 * RS.vz) * dt;
      RS.az += RS.vz * dt;
      if (RS.fall) {
        /* in the air the board keeps turning slowly; once it hangs, it rights itself */
        RS.bx += 0.25 * dt;
        RS.bz -= 0.1 * dt;
      } else {
        RS.bvx += (-30 * RS.bx - 3.4 * RS.bvx) * dt;
        RS.bx += RS.bvx * dt;
        RS.bvz += (-30 * RS.bz - 3.4 * RS.bvz) * dt;
        RS.bz += RS.bvz * dt;
      }
    }
    const bh = RS.Hw + 0.5;
    RS.g.visible = RS.y < 15.6;
    RS.g.position.set(0, RS.yb + bh + RS.L + RS.y, 0);
    RS.g.rotation.set(RS.ax, 0, RS.az);
    RS.b.rotation.set(RS.bx, 0, RS.bz);
    /* each cable runs from the rig to wherever its clamp is now */
    RS.cab.forEach((cab) => {
      const x = cab.userData.sd * RS.Ww * 0.3;
      RS.a.set(x, 4, 0);
      RS.q
        .set(x, bh / 2 + 0.1, 0)
        .applyEuler(RS.b.rotation)
        .add(RS.b.position);
      cab.position.copy(RS.a).add(RS.q).multiplyScalar(0.5);
      cab.scale.set(1, RS.a.distanceTo(RS.q), 1);
      cab.quaternion.setFromUnitVectors(
        RS.up,
        RS.d.copy(RS.a).sub(RS.q).normalize()
      );
    });
  }
  /* the panel's four corners are the four corners of the board's face as the camera sees them */
  function rsProject() {
    const el = RS.el;
    if (!el) return;
    const hide = () => {
      if (el.style.visibility !== "hidden") el.style.visibility = "hidden";
    };
    if (!RS.g.visible) return hide();
    cam.updateMatrixWorld();
    RS.g.updateMatrixWorld(true);
    const W = window.innerWidth,
      H = window.innerHeight,
      hw = RS.Ww / 2,
      hh = RS.Hw / 2;
    let ok = true;
    RS.c.forEach((v, i) => {
      v.set(i === 1 || i === 2 ? hw : -hw, i < 2 ? hh : -hh, 0.186);
      RS.b.localToWorld(v);
      v.project(cam);
      if (v.z > 1 || v.z < -1) ok = false;
      v.x = (v.x * 0.5 + 0.5) * W;
      v.y = (-v.y * 0.5 + 0.5) * H;
    });
    if (!ok) return hide();
    const [p0, p1, p2, p3] = RS.c,
      dx1 = p1.x - p2.x,
      dx2 = p3.x - p2.x,
      dx3 = p0.x - p1.x + p2.x - p3.x,
      dy1 = p1.y - p2.y,
      dy2 = p3.y - p2.y,
      dy3 = p0.y - p1.y + p2.y - p3.y,
      den = dx1 * dy2 - dx2 * dy1;
    if (Math.abs(den) < 1e-6) return;
    const g = (dx3 * dy2 - dx2 * dy3) / den,
      h = (dx1 * dy3 - dx3 * dy1) / den,
      m = [
        (p1.x - p0.x + g * p1.x) / RS.w,
        (p1.y - p0.y + g * p1.y) / RS.w,
        0,
        g / RS.w,
        (p3.x - p0.x + h * p3.x) / RS.h,
        (p3.y - p0.y + h * p3.y) / RS.h,
        0,
        h / RS.h,
        0,
        0,
        1,
        0,
        p0.x,
        p0.y,
        0,
        1,
      ];
    el.style.transform =
      "matrix3d(" + m.map((v) => v.toFixed(7)).join(",") + ")";
    if (el.style.visibility !== "visible") el.style.visibility = "visible";
  }

  /* the participants: the whole house, and a follow spot on the player whose row is being read */
  const SP = {
    k: 0,
    on: false,
    pos: new V3(0, 0, -8),
    tgt: new V3(0, 0, -8),
    cone: new T.Mesh(
      new T.ConeGeometry(1, 1, 32, 1, true).translate(0, -0.5, 0),
      new T.MeshBasicMaterial({
        color: 0xffe98a,
        transparent: true,
        opacity: 0,
        alphaMap: coneAlpha,
        depthWrite: false,
        side: T.DoubleSide,
        fog: false,
      })
    ),
    pool: new T.Mesh(
      new T.CircleGeometry(1, 40),
      new T.MeshBasicMaterial({
        map: poolTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        fog: false,
      })
    ),
  };
  SP.cone.visible = SP.pool.visible = false;
  SP.pool.rotation.x = -Math.PI / 2;
  SP.cone.renderOrder = 9;
  SP.pool.renderOrder = 8;
  scene.add(SP.cone, SP.pool);
  S.house = (on) => {
    AN.house = !!on;
    if (!on) S.spot(-1);
  };
  S.spot = (k) => {
    if (k == null || k < 0 || k >= AN.n) {
      SP.on = false;
      AN.spotSeat = -1;
      return;
    }
    const st = seats[guests[k]];
    AN.spotSeat = guests[k];
    SP.tgt.set(st.x, st.y, st.z);
    if (!SP.on) {
      SP.on = true;
      if (SP.k < 0.05) SP.pos.copy(SP.tgt);
    }
  };
  /* one small hop, for the players who got the replayed question right */
  S.hop = (list) => {
    if (RM) return;
    (list || []).forEach((k, i) => {
      if (k >= 0 && k < AN.n) seats[guests[k]].hop = t + 0.05 + (i % 9) * 0.035;
    });
  };
  function spTick(dt) {
    SP.k = damp(SP.k, SP.on ? 1 : 0, 6, dt);
    const vis = SP.k > 0.01;
    SP.cone.visible = SP.pool.visible = vis;
    if (!vis) return;
    SP.pos.lerp(SP.tgt, RM ? 1 : 1 - Math.exp(-7 * dt));
    SP.cone.position.set(SP.pos.x * 0.7, SP.pos.y + 13, SP.pos.z * 0.7 + 2);
    va.copy(SP.pos).sub(SP.cone.position);
    SP.cone.scale.set(1.15, va.length() + 0.3, 1.15);
    SP.cone.quaternion.setFromUnitVectors(vb.set(0, -1, 0), va.normalize());
    SP.cone.material.opacity = 0.55 * SP.k;
    SP.pool.position.set(SP.pos.x, SP.pos.y - 0.27, SP.pos.z);
    SP.pool.scale.setScalar(1.35);
    SP.pool.material.opacity = 0.95 * SP.k;
  }

  function pose(A, B, u) {
    const narrow = aspect < 0.95,
      k = 1 + clamp(1 - aspect, 0, 0.6) * 1.25;
    const L = (X, out) =>
      out.set(
        X.s[0] + (narrow ? 0 : X.ox),
        X.s[1] + (narrow ? X.noy : X.oy),
        X.s[2]
      );
    L(A, va);
    L(B, vb);
    tl.lerpVectors(va, vb, u);
    va.set(A.p[0], A.p[1], A.p[2]);
    vb.set(B.p[0], B.p[1], B.p[2]);
    tp.lerpVectors(va, vb, u);
    tp.sub(tl).multiplyScalar(k).add(tl);
  }
  function resize() {
    const w = window.innerWidth,
      h = window.innerHeight;
    renderer.setSize(w, h, false);
    aspect = w / h;
    cam.aspect = aspect;
    cam.updateProjectionMatrix();
  }
  /* The join page's ticket lies over the stage. The page says where it ends: S.clearX is its right edge
     when it sits on the left, S.clearY its bottom edge when it is centred on a narrow window. The picture
     is slid (the perspective is untouched) until your ball and its name tag stand clear of it, whatever
     the shape of the window. Downwards it only goes as far as keeps the ball on screen. */
  let shiftX = 0,
    shiftY = 0,
    wantX = 0,
    wantY = 0;
  /* The host's picture is composed for a wide window. In a squarer one the camera steps back, so
     the rows keep their width and nobody is left outside the picture. */
  const hostZoom = () => clamp(Math.pow(1.3 / aspect, 0.9), 1, 1.7);
  function clearCard(dt, route) {
    const w = window.innerWidth,
      h = window.innerHeight,
      cx = route === "join" ? S.clearX || 0 : 0,
      cy = route === "join" ? S.clearY || 0 : 0;
    /* The player's lobby says where on the page the floor shows (S.seatY, in pixels from the top):
       the picture is slid until the middle of the front row stands there. */
    const sy = route === "lobby" && S.seatY > 0 && aspect < 0.95 ? S.seatY : 0;
    if (!cx) wantX = 0;
    /* The host's lobby: the big screen stands taller than v24's view of the room, so the
       picture is slid down until the top of the screen is clear of the page's buttons. Present
       frames the screen itself and needs no slide. */
    const hy = route === "host" && S.boardOn !== false && rig.visible;
    if (!cy && !sy && !hy) wantY = 0;
    if (hy) {
      cam.updateMatrixWorld();
      const top = WALL_Y + WALL_H + 0.17,
        ex = Math.sin(WALL_A) * WALL_R,
        ez = WALL_CZ - Math.cos(WALL_A) * WALL_R;
      vD.set(0, top, WALL_CZ - WALL_R).project(cam);
      let y = vD.y;
      vD.set(ex, top, ez).project(cam);
      y = Math.max(y, vD.y);
      wantY =
        clamp(72 - (((1 - y) / 2) * h - shiftY), 0, h * 0.45) *
        (1 - smooth(hostU));
    }
    if (sy) {
      cam.updateMatrixWorld();
      vD.set(0, FRONT_Y, -FRONT_R).project(cam);
      wantY = clamp(sy - (((1 - vD.y) / 2) * h - shiftY), -h * 0.6, h * 0.6);
    }
    /* measured where the ball waits, so the view does not chase it while it hops to its seat */
    if ((cx || cy) && jt < 0 && !seated) {
      cam.updateMatrixWorld();
      if (cx) {
        vR.setFromMatrixColumn(cam.matrixWorld, 0);
        vD.copy(startP)
          .setY(startP.y + 1.02)
          .addScaledVector(vR, -0.95);
        vD.project(cam);
        wantX = clamp(cx + 24 - (((vD.x + 1) / 2) * w - shiftX), 0, w * 0.45);
      }
      if (cy) {
        vD.copy(startP)
          .setY(startP.y + 1.02 + 0.3)
          .project(cam);
        const top = ((1 - vD.y) / 2) * h - shiftY;
        vD.copy(startP).setY(0).project(cam);
        const foot = ((1 - vD.y) / 2) * h - shiftY;
        wantY = clamp(cy + 16 - top, 0, Math.max(0, h - 14 - foot));
      }
    }
    shiftX = RM ? wantX : damp(shiftX, wantX, 4, dt);
    /* in the lobby the gap scrolls with the page, so the picture keeps up with it */
    shiftY = RM ? wantY : damp(shiftY, wantY, sy ? 16 : 4, dt);
    if (Math.abs(shiftX) > 0.5 || Math.abs(shiftY) > 0.5)
      cam.setViewOffset(w, h, -shiftX, -shiftY, w, h);
    else if (cam.view) {
      shiftX = shiftY = 0;
      cam.clearViewOffset();
    }
  }
  window.addEventListener("resize", resize);
  resize();

  /* ---------- public hooks the UI calls ---------- */
  const wp = new V3();
  /* A live question hands over its answers: each block is relabelled and the spare ones come
     or go. Called with nothing, the home page's four are back. */
  let optN = 4;
  S.options = (list) => {
    const names = list && list.length ? list.slice(0, 6) : OPT.slice(0, 4);
    optN = Math.max(2, names.length);
    blocks.forEach((b, i) => {
      const name = String(names[i] ?? ""),
        u = b.userData;
      if (name === u.name) return;
      u.name = name;
      const t = u.label.material.map;
      paintBlock(t.userData.c.getContext("2d"), i, name);
      t.needsUpdate = true;
    });
  };
  S.pulse = (i) => {
    if (blocks[i]) blocks[i].userData.press = 1;
  };
  S.reveal = (i, quiet) => {
    const b = blocks[i];
    if (!b) return;
    b.userData.glow = 1;
    b.userData.spin = 1;
    if (!quiet) burst(b.getWorldPosition(wp), 46, 1);
  };
  S.timer = (f) => {
    const was = Math.ceil(timerF * RN);
    timerF = clamp(f, 0, 1);
    if (Math.ceil(timerF * RN) !== was) paintRing();
  };
  S.code = (str) =>
    cubes.forEach((g, i) => {
      const d = str[i] || "";
      if (d === g.userData.d) return;
      g.userData.d = d;
      g.userData.pop = d ? 1 : 0;
      const c = g.userData.t.userData.c,
        x = c.getContext("2d");
      x.clearRect(0, 0, 128, 128);
      if (d) {
        x.fillStyle = INK;
        x.font = "800 86px " + DISP;
        x.textAlign = "center";
        x.textBaseline = "middle";
        x.fillText(d, 64, 70);
      }
      g.userData.t.needsUpdate = true;
    });
  const cubeCode = S.code;
  S.code = (str) => {
    cubeCode(str);
    stones.forEach((g, i) => {
      const d = str[i] || "",
        u = g.userData;
      if (d === u.d) return;
      if (d) {
        u.pop = 1;
        excite = 1;
      }
      u.d = d;
      const c = u.t.userData.c,
        x = c.getContext("2d");
      x.clearRect(0, 0, 128, 128);
      if (d) {
        x.fillStyle = INK;
        x.font = "800 84px " + DISP;
        x.textAlign = "center";
        x.textBaseline = "middle";
        x.fillText(d, 64, 70);
      }
      u.t.needsUpdate = true;
      u.m.material.color.set(d ? C.sun : C.panel);
    });
  };
  S.orb = (b) => {
    orbBusy = b ? 1 : 0;
  };
  S.bars = (arr) => {
    bars.forEach((b, i) => {
      b.userData.h = arr[i % arr.length];
    });
    barColors();
  };
  S.barHi = (i) => {
    barHi = i;
  };
  S.burst = (where) => {
    if (where === "wheel") {
      burst(wp.set(70, 5.5, -12), 140, 1.2);
    } else if (where === "podium") {
      burst(wp.set(19, 6, -8), 150, 1.25);
    } else burst(wp.set(0, 4, 0), 110, 1.2);
  };
  /* the host lobby's board: { url, code, qr (a canvas or image) }. S.go() is the moment the quiz
     starts: the board says so, the room cheers, and the ropes haul the board away. */
  S.board = (o) => {
    const was = bd.ask,
      had = was ? String(was.name || "").length : 0;
    Object.assign(bd, o || {});
    if (bd.ask) {
      const has = String(bd.ask.name || "").length;
      /* a letter typed: it pops, and the caret shows at once */
      if (was && has !== had) askT = 0;
      if (was && has > had && !RM) askPop = 0;
      if (!was || !!was.busy !== !!bd.ask.busy) askT = 0;
    }
    drawBoard();
  };
  S.go = () => {
    bd.go = true; /* the screen keeps its picture and simply goes off: the countdown that follows is the only "get ready" the room is shown */
    cheer = 1;
    if (hang === REST || hang === DROP) {
      hang = LIFT;
      hangT = 0;
      offT = -1;
    }
    burst(wp.set(0, 3, -4), 150, 1.3);
  };
  if (S.boardState) S.board(S.boardState);
  const chart = createChart({
    T,
    scene,
    cam,
    C,
    INK,
    DISP,
    RM,
    clamp,
    smooth,
    damp,
    tex,
    rr,
    rbox,
    rboxE,
    edge,
    plane,
    std,
    inkMat,
  });
  S.chart = chart.ask;
  const wall = createWall({ T, scene, cam, C, INK, DISP, RM, clamp });
  S.wall = wall.ask;
  let opening = true,
    wasWall = false,
    /* the way to the letter wall and back: { t, p, o, k }, where it started and how far it is */
    trip = null,
    wallK = 0;
  const behind = { route: "home", f: 0 };
  const TRIP = 1.5,
    tripO = new V3(),
    wallSun = new V3();
  scene.traverse((o) => {
    if (o.isMesh && o.material && o.material.isMeshStandardMaterial)
      o.castShadow = true;
  });
  S.on = true;

  /* ---------- frame ---------- */
  let last = performance.now(),
    t = 0,
    demoT = 2.5,
    demoStep = 0,
    demoPick = 0;
  const CL = { hero: [2.5, 1, 1], play: [2.8, 1, 0.001], up: [11, 0.4, 1] };
  let raf = 0,
    dead = false,
    /* the music's clock, when there is music: bars gone by, and beats for the crowd to nod to */
    mBar = -1,
    beat = 0,
    groove = 0,
    lightT = 0,
    demoBar = -1,
    wantWas = 0,
    camV = 0,
    cupUp = false,
    wasHome = false,
    scrWas = false;
  let away = 0;
  function ccCatchUp(missed, now) {
    if (!CC.on || PS.phase !== "cc" || !(CC.n > 0)) return;
    const T = CC.T,
      t1 = CC.t + Math.min(missed, (now - CC.began) / 1000);
    if (t1 >= T.idle) return S.cc("final");
    if (t1 <= CC.t) return;
    CC.t = t1;
    /* what happened meanwhile is not fired all at once on return */
    [T.w1, T.w2, T.w3].forEach((t0, k) => {
      if (t1 > t0 + 2.8) CC.firedTop[k] = true;
    });
    if (t1 > T.w1 + 2.8) CC.fired1 = true;
    if (t1 > T.up + 0.5) CC.firedUp = true;
  }
  function frame(now) {
    if (dead) return;
    raf = requestAnimationFrame(frame);
    /* The first frame can carry a time from before the scene was built: the browser stamps a
       frame when it begins, and building the scene takes part of that frame. That made the
       first step of time negative, and a negative step ran every "leave" in reverse: the whole
       audience appeared hanging above the stage for a moment after each reload. Time never
       runs backwards here. */
    const gap = Math.max(0, now - last),
      dt = Math.min(0.05, gap / 1000);
    last = now;
    if (document.hidden) {
      away += gap;
      return;
    }
    if (S.paused) return;
    /* a tab left in the background draws nothing. The ceremony is a moment the whole room shares,
       so it does not wait for a tab: whoever comes back joins it where it has got to by now */
    if (away || gap > 1000) {
      ccCatchUp((away + (gap > 1000 ? gap : 0)) / 1000, now);
      away = 0;
    }
    t += dt;
    mBar = S.musicBar ? S.musicBar() : -1;
    beat = mBar >= 0 ? mBar * 4 : beat + dt * 1.4667;
    groove = damp(groove, mBar >= 0 ? 1 : 0, 2.5, dt);
    /* Sign in and the other account pages are in front of the letter wall. The set below it stays
       as the last page left it, so nothing moves in or out while the camera travels. */
    const onWall = S.route === "account";
    if (!onWall) {
      behind.route = S.route;
      behind.f = S.homeF;
    }
    const { route, f } = behind,
      isHome = route === "home",
      host = route === "host",
      /* the winners' stage: the ceremony page and the scoreboard page behind it */
      ccR = route === "podium" || route === "scoreboard",
      /* the analysis page replays the quiz on the same stage it was played on */
      onAn = route === "analysis",
      onQ = route === "play" || onAn,
      /* the analysis pages show a quiz on the same stage: nothing else is on the horizon */
      onShow = onQ || ccR || route === "analysis";

    /* camera */
    /* the six screens: which one is active, and a camera that walks the arc with it */
    const dW = isHome
        ? smooth((f - 4.5) / 0.34) * (1 - smooth((f - 5.68) / 0.2))
        : 0,
      dk = clamp(S.dataK | 0, 0, 5);
    if (dW > 0.001) {
      /* The camera stands in front of the screen and only leans in a little as the channels go by.
         Desktop: the card is on the right, so the screen sits left. Phone: the card is below, so
         the camera stands far enough back for the whole screen and holds it high. */
      const narrow = aspect < 0.95,
        lean = smooth(clamp((f - 5) / 0.64, 0, 1));
      if (narrow) {
        tpC.set(SX, 5.2, SZ + 19 - lean * 0.8);
        tlC.set(SX, SY - 0.25, SZ);
        /* S.dataC: how far down the view the page wants the screen centred, measured from its card */
        tlC.y -=
          Math.tan((0.5 - clamp(S.dataC || 0.3, 0.12, 0.5)) * 0.785) *
          tlC.distanceTo(tpC);
      } else {
        const wide = clamp((aspect - 1.3) / 0.5, 0, 1);
        tpC.set(SX + 1.5, 3.3, SZ + 15.2 - wide * 1.4 - lean * 0.9);
        tlC.set(SX + 2.9 + wide * 0.9, SY - 0.35, SZ);
      }
    }
    if (isHome) {
      const i = clamp(Math.floor(f), 0, HOME.length - 2);
      pose(
        HOME[i],
        HOME[i + 1],
        i === 5 ? smooth((f - i - 0.69) / 0.25) : smooth((f - i - 0.22) / 0.62)
      );
      /* hold each pose while its card is centered, then travel */ if (
        dW > 0.001
      ) {
        tp.lerp(tpC, dW);
        tl.lerp(tlC, dW);
      }
    } else {
      const c = CAMS[route] || CAMS.lost;
      if (host)
        hostU = RM
          ? S.present
            ? 1
            : 0
          : damp(hostU, S.present ? 1 : 0, 2.6, dt);
      pose(
        c[0],
        c[1],
        route === "join"
          ? Math.max(smooth(S.scroll) * 0.25, smooth(jCam))
          : host
            ? smooth(hostU)
            : smooth(S.scroll)
      );
      if (host) {
        tp.sub(tl).multiplyScalar(hostZoom()).add(tl);
      } else if (route === "lobby" && aspect < 0.95) {
        /* a phone shows the middle of the front row through a gap in the page: stay close */
        tp.sub(tl).multiplyScalar(0.58).add(tl);
      }
    }
    /* the reports are a chart on the stage; on the analysis page, one block per question */
    const onChart =
        route === "reports" || route === "room-report" || route === "combined",
      onRecap = onAn && chart.recap() && !PS.on;
    /* the play camera: it measures the space the page leaves free, picks the layout that fits
       it, and stands exactly far enough back */
    if (onAn && !PS.on) {
      const Hh = window.innerHeight;
      if (AN.house) {
        /* the participants' camera: high and well back, the whole house in view, set in the
           part of the screen the list leaves free */
        const ins = PS.ins,
          upp = (0.828 * 21) / Hh,
          sx = (ins.right / 2) * upp,
          sy = ((ins.bottom - ins.top) / 2) * upp * 0.9,
          far = aspect < 1 ? 8 : 0;
        tp.set(sx, 8.4 - sy, 10.5 + far);
        tl.set(sx, 1.3 - sy, -5.5);
      } else {
        /* the recap camera: square on to the results screen and a little above it. It stands
           exactly far enough back for the screen's face to be drawn at the size its text was
           laid out for. The page waits here too while its numbers are on their way. */
        const d = (Hh * RS.Ww) / (0.828 * RS.w),
          el = 0.06,
          cyw = RS.yb + (RS.Hw + 0.5) / 2,
          sh = ((1 - 2 * RS.fy) * d * 0.4142) / Math.cos(el);
        tp.set(0, cyw + Math.sin(el) * d, Math.cos(el) * d);
        tl.set(0, cyw - sh, 0);
      }
    }
    if (onChart || onRecap) chart.aim(tp, tl);
    if (onWall) {
      wall.aim(tp, tl);
      /* a page opened there starts there: a refused form loads the page again, and the camera
         must not cross the whole studio each time */
      if (opening) {
        camP.copy(tp);
        camL.copy(tl);
        wasWall = true;
        wallK = 1;
      }
    }
    opening = false;
    if (onQ && PS.on) {
      const ph = PS.phase,
        Wd = window.innerWidth,
        Hh = window.innerHeight,
        ins = PS.ins,
        fw = Math.max(0.3, (Wd - ins.right) / Wd),
        fh = Math.max(0.3, (Hh - ins.top - ins.bottom) / Hh);
      const lay =
        (Wd - ins.right) / Math.max(1, Hh - ins.top - ins.bottom) < 1.08
          ? "tall"
          : "wide";
      if (lay !== PS.mode) {
        if (PS.q) PS.extra = extraFor(PS.q, lay);
        build(lay, PS.edge);
      }
      const d = Math.max(
          PS.bh / (fh * L.fh * 0.828),
          PS.bw / (fw * L.fw * 0.828 * aspect)
        ),
        upp = (0.828 * d) / Hh;
      PS.d = d;
      /* the ink line keeps its weight in pixels, lighter on small screens */
      const wantEdge = clamp(
        (Wd < 700 ? 2.2 : Wd < 1100 ? 2.8 : 3.3) * upp,
        0.016,
        0.08
      );
      if (Math.abs(wantEdge - PS.edge) / PS.edge > 0.15) build(lay, wantEdge);
      const sx = (ins.right / 2) * upp,
        cy = PS.cy + ((ins.top - ins.bottom) / 2) * upp;
      if (ph === "count") {
        tp.set(8 + sx, PS.cy + 4, d * 1.35);
        tl.set(sx, PS.cy - 0.6, -1.5);
      } else if (ph === "board" && BD.ents.length) {
        /* the rank deck is framed by the same rule as the question: same share of the view,
           same angle */
        const bd = Math.max(
            (BD.fit || BD.bh) / (fh * L.fh * 0.828),
            BD.bw / (fw * L.fw * 0.828 * aspect)
          ),
          u2 = (0.828 * bd) / Hh,
          bx = (ins.right / 2) * u2,
          by = BD.cy + ((ins.top - ins.bottom) / 2) * u2;
        PS.d = bd;
        tl.set(bx, by - 0.1, 0);
        tp.set(
          bx -
            (lay === "wide" ? bd * 0.12 : bd * 0.05) +
            Math.sin(t * 0.22) * 0.15,
          by + bd * 0.2,
          bd * 1.04
        );
      } else if (ph === "board" || ph === "off") {
        tp.set(0, 7.5, 15);
        tl.set(0, 1.4, -3);
      } else {
        /* the hero's angle: a little above and a little to one side, so the floor, the room
           and the depth of the blocks all read. One angle from the moment the question lands;
           the reveal only eases back a little. */
        tl.set(sx, cy - 0.1, 0);
        tp.set(
          sx -
            (lay === "wide" ? d * 0.12 : d * 0.05) +
            Math.sin(t * 0.22) * 0.15,
          cy + d * 0.2,
          d * (ph === "reveal" ? 1.1 : ph === "locked" ? 1.0 : 1.04)
        );
      }
    }
    if (ccR && PS.on && PS.phase === "cc" && CC.on) {
      const Wd = window.innerWidth,
        Hh = window.innerHeight,
        ins = PS.ins;
      const sig =
        Wd + "x" + Hh + "/" + ins.top + "/" + ins.bottom + "/" + ins.right;
      if (sig !== CC.sig) {
        CC.sig = sig;
        ccPlace();
      } /* the places follow the window */
      /* the home page's own shot: the pose it holds as "Doors open" arrives (HOME[1]), with the same phone rule. The winners stand at centre stage, where the hero's blocks stand. */
      ccShot();
      PS.d = 14;
      if (CC.cur >= 0 && CC.t < CC.T.up)
        tp.lerp(
          tl,
          0.05
        ); /* a small push in while the winners are called; back to the full shot when the lights come up */
      tp.x += Math.sin(t * 0.22) * 0.12;
      if (CC.visit > 0.001 && CC.yourPos) {
        const yp = CC.yourPos;
        va.set(yp.x, 0, yp.z);
        if (va.lengthSq() < 0.01) va.set(tp.x, 0, tp.z);
        va.normalize();
        const vk =
          (aspect < 0.95 ? 1.25 : 1) * (Math.hypot(yp.x, yp.z) > 6 ? 1.3 : 1);
        /* further back for a seat in the house, so the rows in front of the lens stay small */ ccW.set(
          yp.x + va.x * 4.0 * vk,
          yp.y + 7.8 * vk,
          yp.z + va.z * 4.0 * vk
        );
        tp.lerp(ccW, CC.visit);
        /* a quarter further on a phone, where the picture is narrow */ ccW.set(
          yp.x * 0.82,
          yp.y + 0.4,
          yp.z * 0.82
        );
        tl.lerp(ccW, CC.visit);
      } /* the visit: the camera goes to the player's own place and looks down on it from outside the rings, so the player is in front, the bars stand beyond them, and nothing is close to the lens */
    }
    /* Sign in hangs above the stage: the camera is lifted up to it, and let down again. One move
       with a soft start and end, so it neither cuts nor swings past. */
    if (onWall !== wasWall) {
      wasWall = onWall;
      if (onWall) {
        wall.arrive(camP, camL);
        wall.aim(tp, tl);
      } else wall.leave(tp, tl, trip ? null : [camP, camL]);
      if (RM) {
        wall.near();
        trip = null;
        renderer.domElement.animate([{ opacity: 0 }, { opacity: 1 }], 260);
      } else
        trip = { t: 0, p: camP.clone(), o: camL.clone().sub(camP), k: wallK };
    }
    if (trip) {
      trip.t = Math.min(1, trip.t + dt / TRIP);
      const u = trip.t,
        a = Math.pow(u, 2.1),
        e = a / (a + Math.pow(1 - u, 2.5));
      camP.lerpVectors(trip.p, tp, e);
      tripO.copy(tl).sub(tp);
      camL.lerpVectors(trip.o, tripO, e).add(camP);
      wallK = trip.k + ((onWall ? 1 : 0) - trip.k) * e;
      if (onWall && u > 0.6) wall.near();
      if (u >= 1) trip = null;
    } else wallK = onWall ? 1 : 0;
    const ck = RM
      ? 60
      : onChart || onRecap
        ? chart.pace(camP.distanceTo(tp))
        : 2.4;
    if (onWall && !trip) {
      camP.copy(tp);
      camL.copy(tl);
    }
    if (!onWall && !trip) {
      camP.x = damp(camP.x, tp.x, ck, dt);
      camP.y = damp(camP.y, tp.y, ck, dt);
      camP.z = damp(camP.z, tp.z, ck, dt);
      camL.x = damp(camL.x, tl.x, ck, dt);
      camL.y = damp(camL.y, tl.y, ck, dt);
      camL.z = damp(camL.z, tl.z, ck, dt);
    }
    /* how fast the camera is travelling, for the sound of the air */
    if (S.airspeed) {
      const v = isHome && dt > 0 ? camP.distanceTo(cam.position) / dt : 0;
      camV = damp(camV, clamp((v - 0.6) / 9, 0, 1), 8, dt);
      S.airspeed(camV);
    }
    cam.position.copy(camP);
    cam.lookAt(camL);
    key.target.position.set(camL.x, 0, camL.z);
    key.position.set(camL.x + 7, 16, camL.z + 9);
    /* in front of the wall the light turns to it, and the whole shadow map with it */
    if (wallK > 0) {
      key.target.position.y = camL.y * wallK;
      key.position.lerp(wall.light(wallSun).add(camL), wallK);
    }
    const reach = 20 - 9 * wallK;
    if (key.shadow.camera.right !== reach) {
      Object.assign(key.shadow.camera, {
        left: -reach,
        right: reach,
        top: reach,
        bottom: -reach,
      });
      key.shadow.camera.updateProjectionMatrix();
    }

    /* question cluster */
    const mode = onQ
        ? "play"
        : route === "lobby" || route === "join"
          ? "up"
          : "hero",
      cl = CL[mode];
    cluster.position.y =
      damp(cluster.position.y, cl[0], 3, dt) + Math.sin(t * 0.9) * 0.0016;
    const cs = damp(cluster.scale.x, cl[1], 3, dt);
    cluster.scale.setScalar(cs);
    slab.scale.setScalar(damp(slab.scale.x, cl[2], 5, dt));
    const tumble = route === "lost";
    cluster.rotation.y = damp(
      cluster.rotation.y,
      mode === "play"
        ? 0
        : route === "editor"
          ? 0.55
          : Math.sin(t * 0.5) * 0.08,
      3,
      dt
    );
    cluster.rotation.x = damp(cluster.rotation.x, 0, 3, dt);
    slab.position.y = 1.62 + Math.sin(t * 1.1) * 0.06;
    /* in a game the blocks stand in two columns beside the card, as many as there are answers */
    const playing = mode === "play",
      rows = Math.ceil(optN / 2),
      playX = clamp(aspect * 3.9 - 1.3, 2.2, 5.7);
    blocks.forEach((b, i) => {
      const u = b.userData,
        tgt = playing ? u.play : u.hero;
      if (playing)
        u.play.set(
          i % 2 ? playX : -playX,
          ((rows - 1) / 2 - Math.floor(i / 2)) * (rows > 2 ? 2 : 2.6),
          -0.5
        );
      u.show = damp(u.show, i < (playing ? optN : 4) ? 1 : 0, 7, dt);
      b.visible = u.show > 0.01;
      b.position.x = damp(b.position.x, tgt.x, 4, dt);
      b.position.y = damp(
        b.position.y,
        tgt.y + Math.sin(t * 1.3 + i * 1.7) * (mode === "play" ? 0.16 : 0.05),
        4,
        dt
      );
      b.position.z = damp(b.position.z, tgt.z - u.press * 0.4, 14, dt);
      u.press = Math.max(0, u.press - dt * 2.2);
      u.glow = Math.max(0, u.glow - dt * 0.6);
      u.spin = Math.max(0, u.spin - dt * 1.3);
      u.m.material.emissiveIntensity = u.glow * 0.45;
      b.scale.setScalar(Math.max(0.001, u.show) * (1 + u.glow * 0.14));
      b.rotation.x = tumble
        ? t * (0.6 + i * 0.2)
        : smooth(1 - u.spin) * Math.PI * 2 * (u.spin > 0 ? 1 : 0);
      b.rotation.z = tumble ? t * 0.4 + i : 0;
    });
    /* the hero plays itself: someone presses, the right answer lights */
    if ((isHome && f < 0.7) || route === "editor") {
      /* With music the demo keeps time: a press on the last beat of every second bar, the answer
         on the downbeat after it. Without, it runs on its own clock. */
      const two = mBar >= 0 ? mBar % 2 : -1,
        was = demoBar;
      demoBar = two;
      let press = false,
        reveal = false;
      if (two >= 0 && was >= 0) {
        press = was < 1.75 && two >= 1.75;
        reveal = two < was && demoStep === 1;
        demoT = 3.6;
      } else {
        demoT -= dt;
        if (demoT <= 0) {
          press = demoStep === 0;
          reveal = !press;
          demoT = press ? 0.9 : 3.6;
        }
      }
      if (press) {
        demoPick = Math.floor(Math.random() * 4);
        S.pulse(demoPick);
        demoStep = 1;
        blocks[demoPick].getWorldPosition(wp);
        sfx("press", { x: panOf(wp.x, wp.y, wp.z) });
      } else if (reveal) {
        S.reveal(1, RM);
        demoStep = 0;
        blocks[1].getWorldPosition(wp);
        sfx("correct", { x: panOf(wp.x, wp.y, wp.z) });
      }
    }

    /* timer ring and lobby screen */
    ringG.scale.setScalar(damp(ringG.scale.x, 0.001, 5, dt));
    ringG.rotation.z = Math.sin(t * 0.5) * 0.03;

    /* crowd */
    let want = route === "join" ? 58 : 40;
    if (isHome)
      want =
        f > 1.72
          ? 0
          : f < 0.3
            ? 12
            : Math.round(
                clamp((f - 0.3) / 0.75, 0.08, 1) * NT
              ); /* the crowd goes home once the show part of the page is over */
    else if (route === "lobby" || route === "play") want = S.players;
    else if (onChart)
      want = route === "reports" ? Math.min(chart.seats(), REPORT_PLAYERS) : 0;
    if (onAn) want = AN.n;
    /* the show part of the page is over: everyone leaves at once */
    if (isHome && want === 0 && wantWas > 20) sfx("exit");
    wantWas = isHome ? want : 0;
    const roster = host && Array.isArray(S.roster) ? S.roster : null,
      house = !roster && route === "play" && want > 0,
      byRank = route === "lobby" || route === "play" || !!roster,
      cover =
        (byRank || route === "join" || host || onChart) &&
        S.cover &&
        S.cover.length
          ? S.cover
          : null;
    if (!cover) seatClear.fill(1);
    else if (host && (S.present || hostU > 0.02)) {
      /* Present walks up to the wall for the room to read: nobody changes seats for that */
    } else if (coverTick++ % 4 === 0) {
      const w = window.innerWidth,
        h = window.innerHeight;
      cam.updateMatrixWorld();
      vR.setFromMatrixColumn(cam.matrixWorld, 1);
      for (let i = 0; i < NT; i++) {
        const s = seats[i];
        vD.set(s.x, s.y + 0.04, s.z).project(cam);
        const cx = ((vD.x + 1) / 2) * w,
          cy = ((1 - vD.y) / 2) * h;
        vD.set(s.x, s.y + 0.04, s.z)
          .addScaledVector(vR, TOK_R)
          .project(cam);
        const r =
          Math.abs(((1 - vD.y) / 2) * h - cy) +
          (seatClear[i] ? (onChart ? 10 : 4) : 24);
        /* nor may the edge of the window slice a ball in two */
        let ok =
          cx - r > -8 && cx + r < w + 8 ? 1 : cx + r < 0 || cx - r > w ? 1 : 0;
        /* the host sees every player: nobody sits outside the picture */
        if (host && (cx - r < 0 || cx + r > w || cy - r < 0 || cy + r > h))
          ok = 0;
        for (let c = 0; c < cover.length && ok; c++) {
          const q = cover[c];
          if (cx + r > q[0] && cx - r < q[2] && cy + r > q[1] && cy - r < q[3])
            ok = 0;
        }
        seatClear[i] = ok;
      }
    }
    if (roster) {
      /* the host lobby: every named player keeps a seat until they leave or a card covers it */
      if (roster !== rosterRef) {
        rosterRef = roster;
        rosterKeys.clear();
        roster.forEach((p) => rosterKeys.set(p.key, p));
        greeted.forEach((key) => {
          if (!rosterKeys.has(key)) greeted.delete(key);
        });
      }
      if (mySeat >= 0) {
        tok.setColorAt(mySeat, col.set(seatColor(mySeat)));
        mySeat = -1;
      }
      hadRoster = true;
      let dirty = false;
      for (let i = 0; i < NT; i++) {
        const key = seatKey[i];
        if (key != null && (!rosterKeys.has(key) || !seatClear[i])) {
          if (!rosterKeys.has(key) && seats[i].a > 0.9)
            sfx("leave", { x: panOf(seats[i].x, seats[i].y, seats[i].z) });
          seatKey[i] = null;
          seatedAt.delete(key);
        }
      }
      const still = camP.distanceToSquared(tp) < 1.5 && hang === REST;
      if (still && seatedAt.size < rosterKeys.size) {
        /* one, two or three newcomers are each announced by name; a whole room arriving at once (a
           reload, a resumed session) simply takes its seats */
        let k = 0,
          fresh = 0;
        for (let n = 0; n < roster.length; n++)
          if (!seatedAt.has(roster[n].key) && !greeted.has(roster[n].key))
            fresh++;
        const walkOn = fresh <= 3;
        for (let n = 0; n < roster.length; n++) {
          const p = roster[n];
          if (seatedAt.has(p.key)) continue;
          while (
            k < NT &&
            (seatKey[hostOrder[k]] != null ||
              !seatClear[hostOrder[k]] ||
              seats[hostOrder[k]].a > 0.02)
          )
            k++;
          if (k >= NT) break;
          const i = hostOrder[k];
          seatKey[i] = p.key;
          seatedAt.set(p.key, i);
          tok.setColorAt(i, col.set(p.color || seatColor(i)));
          dirty = true;
          if (!greeted.has(p.key)) {
            greeted.add(p.key);
            if (walkOn) greet(i, p);
          }
        }
      }
      for (let i = 0; i < NT; i++) seatOn[i] = seatKey[i] != null ? 1 : 0;
      if (dirty) tok.instanceColor.needsUpdate = true;
    } else if (byRank) {
      /* every player takes the next clear seat; while the camera is still travelling nobody sits */
      const still = camP.distanceToSquared(tp) < 1;
      /* The lobby shows who has joined, one ball each. Once the quiz is on, the players are part
         of an audience: the rest of the house fills up behind them, as it is for the ceremony
         that ends the quiz, so a small room never plays to empty rows. A solo game has no room. */
      /* the audience does not wait for the camera: it is in its seats while the countdown runs */
      let left = house ? NT : still ? want : 0,
        real = want,
        first = -1;
      for (let k = 0; k < NT; k++) {
        const i = rankOrder[k],
          on = left > 0 && seatClear[i] ? 1 : 0;
        seatCrowd[i] = on && real <= 0 ? 1 : 0;
        if (on) {
          left--;
          real--;
          if (first < 0) first = i;
        }
        seatOn[i] = on;
      }
      if (first !== mySeat) {
        if (mySeat >= 0) tok.setColorAt(mySeat, col.set(seatColor(mySeat)));
        mySeat = first;
        if (mySeat >= 0 && myColor) tok.setColorAt(mySeat, col.set(myColor));
        tok.instanceColor.needsUpdate = true;
      }
    } else if (mySeat >= 0) {
      tok.setColorAt(mySeat, col.set(seatColor(mySeat)));
      tok.instanceColor.needsUpdate = true;
      mySeat = -1;
    }
    if (!roster && hadRoster) {
      /* the named players go home with the host lobby */
      hadRoster = false;
      rosterRef = null;
      rosterKeys.clear();
      seatedAt.clear();
      greeted.clear();
      seatKey.fill(null);
      plates.forEach((sp) => {
        sp.visible = false;
      });
      for (let i = 0; i < NT; i++) tok.setColorAt(i, col.set(seatColor(i)));
      tok.instanceColor.needsUpdate = true;
    }
    cheer = Math.max(0, cheer - dt * 0.55);
    rsTick(dt, t);
    spTick(dt);
    /* on the analysis page the room looks up: at the results screen, or at the question */
    const recLook = onAn && AN.rec && !PS.on,
      qLook = onAn && PS.on && PS.phase !== "count" && PS.phase !== "off";
    lookK = damp(lookK, recLook || qLook ? 1 : 0, 3, dt);
    lookY = damp(lookY, recLook ? RS.yb + RS.Hw / 2 + 0.4 : PS.cy + 0.6, 3, dt);
    let youOn = false;
    /* during Curtain Call the ceremony places every ball itself */
    const ccLive = ccR && PS.phase === "cc" && CC.on && CC.n > 0;
    glints.visible = !ccLive;
    const words = onChart ? cover : null;
    if (words) cam.updateMatrixWorld();
    for (let i = 0; i < NT && !ccLive; i++) {
      const s = seats[i],
        target = byRank
          ? seatOn[i]
          : (onAn
                ? s.turn < 0 || s.guest < want
                : (onChart ? s.turn : i) < want) &&
              seatClear[i] &&
              !(route === "join" && i === MYSEAT)
            ? 1
            : 0;
      const a0 = s.a;
      /* beside the words of the reports list a ball grows in its seat: one that dropped into it, or
         left it upwards, would cross them */
      if (a0 === 0 || a0 === 1) s.grows = !!words;
      s.a = clamp(
        s.a + (target ? dt * (0.9 + (i % 5) * 0.12) : -dt * 2.5),
        0,
        1
      );
      /* the audience that fills the house behind the players comes in the way v24's does: every
         ball drops from above the stage and bounces into its seat, each at its own pace. Only the
         players' own landings are heard; two hundred at once would be noise. */
      const crowd = house && seatCrowd[i];
      /* the two moments a falling ball touches its seat (see `bounce`) */
      if ((byRank || isHome) && target && s.a > a0 && !crowd) {
        if (a0 < LAND_1 && s.a >= LAND_1)
          sfx("land", { x: panOf(s.x, s.y, s.z) });
        else if (a0 < LAND_2 && s.a >= LAND_2)
          sfx("settle", { x: panOf(s.x, s.y, s.z) });
      }
      const y =
          s.y +
          (s.grows ? 0 : (1 - bounce(s.a)) * 9) +
          ((0.5 - 0.5 * Math.cos(t * 2 + s.ph)) * (1 - groove) +
            (0.5 - 0.5 * Math.cos(beat * Math.PI + s.ph * 0.3)) * groove) *
            0.08 *
            s.a +
          /* the room jumps when the quiz starts, and a player you point at perks up */
          (cheer > 0
            ? Math.abs(Math.sin(t * 9 + s.ph)) * 0.6 * smooth(cheer * 2) * s.a
            : 0) +
          (s.hop != null && t > s.hop && t - s.hop < 0.55
            ? Math.sin(((t - s.hop) / 0.55) * Math.PI) * 0.5
            : 0),
        /* the player in the follow spot stands a little larger */
        big = AN.spotSeat === i ? 1 + 0.24 * SP.k : 1,
        sc = Math.max(
          0.0001,
          (s.a > 0 ? big : 0) *
            (s.grows ? smooth(s.a) : 1) *
            (words ? clearOfWords(s, y, words) : 1)
        );
      if (words) s.drawn = sc;
      if (roster) {
        const who = s.a > 0.85 ? rosterKeys.get(seatKey[i]) : null,
          sp = who ? plateFor(i) : plates.get(i);
        if (sp) {
          sp.visible = !!who;
          if (who) {
            paintPlate(sp, who.name || "Player", tagFill(who));
            /* on the side of the ball that faces the camera, over its lower half */
            vD.set(camP.x - s.x, 0, camP.z - s.z);
            /* the far rows wear theirs a little larger, so a name at the back can still be read */
            const far = clamp(vD.length() / 13, 1, 1.9) ** 0.55;
            vD.normalize();
            sp.scale.set(1.18 * far, 0.35 * far, 1);
            sp.position.set(s.x + vD.x * 0.37, y - 0.17, s.z + vD.z * 0.37);
          }
        }
      }
      /* in the player's lobby your own ball says so */
      if (!roster && route === "lobby" && i === mySeat && s.a > 0.85) {
        const sp = plateFor(YOU);
        paintPlate(sp, "You", "#fde047");
        vD.set(camP.x - s.x, 0, camP.z - s.z).normalize();
        sp.scale.set(1.18, 0.35, 1);
        sp.position.set(s.x + vD.x * 0.37, y - 0.17, s.z + vD.z * 0.37);
        sp.visible = youOn = true;
      }
      dummy.position.set(s.x, y, s.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      tok.setMatrixAt(i, dummy.matrix);
      tokE.setMatrixAt(i, dummy.matrix);
      /* everyone looks at the middle of the stage; the host's players look out at the host */
      const fx = roster ? -s.x * 0.5 : -s.x,
        fz = roster ? 5 - s.z : 0.4 * lookK - s.z,
        fy = (lookY - y) * lookK,
        L = Math.hypot(fx, fy, fz),
        dx = fx / L,
        dy = fy / L,
        dz = fz / L;
      for (let e = 0; e < 2; e++) {
        const sd = e ? 0.105 : -0.105;
        /* a point on the ball's surface, and the eye laid flat against it */
        vD.set(
          dx * 0.27 - dz * sd,
          0.075 + dy * 0.27,
          dz * 0.27 + dx * sd
        ).setLength(0.297 * sc);
        dummy.position.set(s.x + vD.x, y + vD.y, s.z + vD.z);
        dummy.lookAt(s.x + vD.x * 2, y + vD.y * 2, s.z + vD.z * 2);
        dummy.scale.set(sc, sc * 1.22, sc * 0.4);
        dummy.updateMatrix();
        eyes.setMatrixAt(i * 2 + e, dummy.matrix);
        dummy.position.set(
          s.x + vD.x * 1.055 - dz * 0.013,
          y + vD.y * 1.055 + 0.021,
          s.z + vD.z * 1.055 + dx * 0.013
        );
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        glints.setMatrixAt(i * 2 + e, dummy.matrix);
      }
    }
    if (!youOn && plates.has(YOU)) plates.get(YOU).visible = false;
    if (!ccLive) {
      glints.instanceMatrix.needsUpdate = true;
      tok.instanceMatrix.needsUpdate = true;
      tokE.instanceMatrix.needsUpdate = true;
      eyes.instanceMatrix.needsUpdate = true;
    }

    /* six screens */
    /* The screens are on stage only while their section is pinned. They rise and leave on a timer, not on scroll
       position, so wherever the reader stops they are either fully up or fully gone, never half way. */
    const scrOn = isHome && f > 4.5 && f < 5.69;
    if (scrOn !== scrWas) {
      scrWas = scrOn;
      if (isHome && !scrOn) sfx("screensOut");
    }
    scrIn = damp(scrIn, scrOn ? 1 : 0, 6, dt);
    if (scrIn < 0.004) scrIn = 0;
    /* it is let go when the section pins, the ropes catch it, and it is hauled away after */
    if (scrOn && (scrHang === -1 || scrHang === 2)) {
      scrHang = RM ? 1 : 0;
      if (RM) scrY = scrV = 0;
      else if (scrY > SCR_DROP) scrY = SCR_DROP;
      scrV = Math.min(scrV, 0);
    } else if (!scrOn && (scrHang === 0 || scrHang === 1)) {
      scrHang = 2;
      scrV = Math.max(scrV, 0);
    }
    if (scrHang === 0) {
      scrV -= 42 * dt;
      scrY += scrV * dt;
      if (scrY <= 0) {
        scrY = 0;
        if (scrV < -3.5) {
          if (isHome) sfx("screens", { v: -scrV / 32 });
          /* the ropes catch it: it jumps back and swings once */
          scrSwingV -= scrV * 0.0035;
          scrV *= -0.24;
        } else {
          scrV = 0;
          scrHang = 1;
        }
      }
    } else if (scrHang === 2) {
      scrV += (RM ? 4000 : 70) * dt;
      scrY += scrV * dt;
      if (scrY > SCR_DROP + 2) {
        scrHang = -1;
        scrV = 0;
      }
    }
    scrSwingV += (-scrSwing * 7 - scrSwingV * 1.2) * dt;
    scrSwing += scrSwingV * dt;
    scrG.visible = scrHang !== -1;
    dataCone.visible = scrIn > 0;
    if (scrG.visible) {
      if (dk !== dataPrev) {
        /* a new channel wipes across the one that was on */
        scrTm = dataPrev < 0 ? 99.5 : 0;
        if (scrOn) sfx("screen", { k: dk, delay: dataPrev < 0 ? 0.7 : 0.1 });
        dataPrev = dk;
      }
      bigS.position.y = SY + scrY;
      /* hung from far above, so a swing is a small tilt about the top */
      bigS.rotation.x = scrSwing + (RM ? 0 : Math.sin(t * 0.7) * 0.004);
      bigS.rotation.z = RM ? 0 : Math.sin(t * 0.53 + 1.3) * 0.003;
      if (scrTm < 3.4 || scrTm === 99.5) {
        const first = scrTm === 99.5;
        if (first) scrTm = 0.3;
        scrTm += dt;
        const x = bigT.userData.c.getContext("2d"),
          WIPE = 0.3,
          w = first || RM ? 1 : smooth(scrTm / WIPE);
        x.setTransform(2, 0, 0, 2, 0, 0);
        x.save();
        x.beginPath();
        x.rect(0, 0, 512 * w, 352);
        x.clip();
        drawScreen(dk, x, RM ? 99 : Math.max(0, scrTm - WIPE * 0.6));
        x.restore();
        if (w < 1) {
          x.fillStyle = INK;
          x.fillRect(512 * w - 3, 0, 6, 352);
        }
        bigT.needsUpdate = true;
      }
      lamps.forEach((m, i) => {
        const u = m.userData;
        u.lit = damp(u.lit, i === dk ? 1 : 0, 9, dt);
        m.material.color.copy(LAMP_OFF).lerp(u.on, u.lit);
        m.scale.setScalar(1 + 0.18 * u.lit);
      });
      /* the characters only come on with their own channel, once the screen hangs */
      scrBalls.forEach((b, bi) => {
        const u = b.userData;
        u.act = damp(u.act, u.k === dk && scrHang === 1 ? 1 : 0, 5, dt);
        b.position.y =
          u.r * 1.1 +
          0.06 +
          Math.abs(Math.sin(t * 4 + bi * 1.3)) * 0.34 * u.act;
        b.scale.setScalar(Math.max(0.001, smooth(u.act * 1.4)));
      });
      /* one warm light stays on the floor in front of it */
      dataCone.position.set(SX, 15, SZ + 2.2);
      dataCone.material.opacity = 0.34 * scrIn;
      dataCone.rotation.z = Math.sin(t * 0.9) * 0.03;
    } else dataPrev = -1;

    /* join scene */
    const onJoin = route === "join";
    me.visible = stonesG.visible = onJoin;
    /* on the join page the show is only the stage, the crowd and you */
    /* one subject per screen: on the home page each prop is only on stage for its own section */
    /* on a phone the lobby's cards fill the screen, so the props that would only peek out from behind
       them stay off stage */
    /* the host's page says when its window is too narrow for the big screen (S.boardOn) */
    const tight =
      (route === "lobby" && aspect < 0.95) || (host && S.boardOn === false);
    /* the demo answer blocks never share the screen with real answers */
    cluster.visible =
      !onJoin && !tight && !host && !onShow && !onChart && !(isHome && f > 2.6);
    const orbWas = orb.visible;
    orb.visible = orbPlat.visible =
      !onJoin && !onShow && !onChart && (!isHome || (f > 2.3 && f < 4.2));
    if (isHome && wasHome && orb.visible && !orbWas) sfx("orb", { x: 0.3 });
    wasHome = isHome;
    portal.visible = portalPlat.visible =
      !onJoin && !isHome && !tight && !host && !onShow && !onChart;
    pod.visible = podPlat.visible = isHome
      ? f > 1.15 && f < 3.1
      : !tight && !onShow && !onChart;
    wheelPlat.visible = route === "quizzes";
    barsG.visible = barsPlat.visible =
      !onJoin && !isHome && !tight && !onShow && !onChart;
    hostShow(dt, host && !tight);

    /* the question on stage */
    const stageOn = onQ && PS.on,
      asking = stageOn && (PS.phase === "ask" || PS.phase === "locked"),
      shownQ = (asking || (stageOn && PS.phase === "reveal")) && PB.length > 0;
    /* the haze is the focus pull */
    if (!(ccR && PS.phase === "cc" && CC.on))
      scene.fog.density = damp(
        scene.fog.density,
        asking
          ? 0.03 * clamp(10.5 / (PS.d || 10.5), 0.6, 1)
          : onChart || onRecap
            ? 0.015
            : 0.021,
        2.2,
        dt
      );
    PS.out = damp(PS.out, shownQ ? 0 : 1, shownQ ? 8 : 11, dt);
    playG.visible = PS.out < 0.985 && PB.length > 0;
    /* the card on the stage tips back and drops, and comes forward again as the next question */
    if (PS.swOn) {
      PS.swT += dt;
      if (PS.swT < 0.2) PS.sw = Math.pow(PS.swT / 0.2, 2);
      else {
        if (PS.swQ) {
          const q = PS.swQ,
            tm = PS.swTm;
          PS.swQ = PS.swTm = null;
          S.play("show", q);
          if (tm) S.play("timer", tm);
        }
        const u = Math.min(1, (PS.swT - 0.2) / 0.34);
        PS.sw = 1 - u * u * (3 - 2 * u);
        if (u >= 1) {
          const r = PS.swR;
          PS.sw = 0;
          PS.swOn = false;
          PS.swR = null;
          if (r) S.play("reveal", r);
        }
      }
    } else PS.sw = 0;
    if (playG.visible) {
      PS.t += dt;
      playG.scale.setScalar(
        Math.max(0.001, 1 - PS.out) * L.k * (1 - PS.sw * 0.2)
      );
      playG.position.y = PS.cy - PS.sw * 1.5;
      playG.rotation.y = damp(
        playG.rotation.y,
        Math.sin(t * 0.45) * 0.035,
        3,
        dt
      );
      PS.rx = damp(PS.rx, 0, 3, dt);
      playG.rotation.x = PS.rx - PS.sw * 0.62;
      const land = RM ? 1 : easeBack(PS.t / 0.55);
      pSlab.position.y = pSlab.userData.y + (1 - land) * 1.6;
      pSlab.scale.setScalar(Math.max(0.001, 0.7 + 0.3 * land));
      const hot = PS.hot && !PS.paused && PS.phase !== "reveal";
      hotCol.set(hot ? C.coral : C.sun);
      if (PS.phase !== "reveal") barFill.scale.x = Math.max(0.0001, PS.f);
      barFill.material.color.lerp(hotCol, 1 - Math.exp(-8 * dt));
      secP.scale.setScalar(
        1 + (hot ? Math.max(0, Math.sin(t * 6.283)) * 0.1 : 0)
      );
      PB.forEach((b, i) => {
        const u = BS[i];
        u.dim = damp(u.dim, Math.max(u.dimT, PS.paused ? 0.55 : 0), 6, dt);
        u.fwd = damp(u.fwd, u.fwdT, 6, dt);
        u.glow = damp(u.glow, u.glowT, 5, dt);
        u.press = Math.max(0, u.press - dt * 2.4);
        u.spin = Math.max(0, u.spin - dt * 1.15);
        u.hov = damp(
          u.hov,
          PS.phase === "ask" && !PS.paused && PS.hover === i ? 1 : 0,
          12,
          dt
        );
        const pop = RM ? 1 : easeBack((PS.t - 0.22 - i * 0.07) / 0.42);
        b.g.position.set(
          b.home.x,
          b.home.y + Math.sin(t * 1.2 + i * 1.7) * 0.02,
          u.fwd * 0.42 + u.hov * 0.22 - u.press * 0.34 - u.dim * 0.26
        );
        b.g.scale.setScalar(
          Math.max(0.001, pop) * (1 + u.glow * 0.05 + u.hov * 0.03)
        );
        b.mat.color.copy(b.base).lerp(GREY, u.dim * 0.72);
        b.mat.emissiveIntensity = u.glow * 0.36;
        b.l.material.opacity = 1 - u.dim * 0.5;
        b.g.rotation.x = u.spin > 0 ? smooth(1 - u.spin) * Math.PI * 2 : 0;
      });
    }

    /* the rank deck */
    const bOn = stageOn && PS.phase === "board" && BD.ents.length > 0;
    BD.out = damp(BD.out, bOn ? 0 : 1, 9, dt);
    boardG.visible = BD.out < 0.985 && BD.ents.length > 0;
    if (boardG.visible) {
      BD.t += dt;
      const bt = BD.t;
      boardG.position.y = BD.cy;
      boardG.scale.setScalar(Math.max(0.001, 1 - BD.out) * BD.k);
      boardG.rotation.y = damp(boardG.rotation.y, 0, 3, dt);
      const grow = RM ? 1 : smooth((bt - 0.75) / 1.2),
        mv = RM ? 1 : smooth((bt - 2.05) / 0.8),
        arc = Math.sin(mv * Math.PI),
        tr = BD.two ? (RM ? 1 : smooth((bt - 3.7) / 0.9)) : 0;
      BD.ents.forEach((en) => {
        const r = en.r;
        let y,
          z = 0,
          sc = 1;
        if (en.in1) {
          const drop = RM ? 1 : easeBack((bt - 0.07 * en.k1) / 0.5);
          y = en.ya + (en.yb - en.ya) * mv + (1 - drop) * 3;
          sc = Math.max(0.001, drop);
          /* climbers pass in front */
          z = en.yb > en.ya ? arc * 0.85 : en.yb < en.ya ? -arc * 0.55 : 0;
          if (BD.two) {
            if (en.in2) y += (en.yc - y) * tr;
            else {
              y -= tr * 3.2;
              z -= tr * 1.6;
              sc *= 1 - tr;
            }
          }
          if (!en.post) {
            const step = Math.round(grow * 14);
            if (step !== en.val) {
              en.val = step;
              drawRow(en, {
                rank: r.prevRank,
                score: Math.round(r.prev + ((r.score - r.prev) * step) / 14),
                gain: bt > 0.75,
              });
            }
            if (mv > 0.5) {
              en.post = true;
              drawRow(en, {
                rank: r.rank,
                score: r.score,
                gain: true,
                move: r.prevRank - r.rank,
              });
            }
          }
        } else {
          const d2 = RM ? 1 : easeBack((bt - 3.85 - 0.07 * en.k2) / 0.55);
          y = en.yc + (1 - d2) * 3.4;
          sc = Math.max(0.001, d2);
        }
        const rk = en.post ? r.rank : r.prevRank;
        en.tint.set(
          r.you
            ? C.lav
            : rk === 1
              ? C.sun
              : rk === 2
                ? C.salmon
                : rk === 3
                  ? C.mint
                  : 0xffffff
        );
        en.mat.color.lerp(en.tint, 1 - Math.exp(-6 * dt));
        const lift = r.you ? 0.3 : rk === 1 && bt > BD.tEnd ? 0.18 : 0;
        /* the drum: a gentle curve, so the lower rows stay square to the reader */
        en.g.position.set(0, y, z + lift - y * y * 0.014);
        en.g.rotation.x = -y * 0.022;
        en.g.scale.setScalar(Math.max(0.001, sc) * (r.you ? 1.04 : 1));
        en.g.visible = sc > 0.012;
      });
      if (bt > BD.tEnd && !BD.burst) {
        BD.burst = true;
        const lead =
          BD.ents.find((en) => en.r.rank === 1 && en.in2) ||
          BD.ents.find((en) => en.r.you);
        if (lead) burst(lead.g.getWorldPosition(wp).setZ(0.6), 80, 1.0);
        if (!RM) cheer = 1;
      }
    }

    /* Curtain Call */
    const ccOn = ccR && PS.on && PS.phase === "cc" && CC.on && CC.n > 0;
    ccG.visible = ccOn;
    lampCone.visible = lampPool.visible = ccOn;
    if (!ccOn && darks[0].visible) {
      setDark(false);
      conf.material.transparent = false;
      conf.renderOrder = 0;
    }
    if (ccOn) {
      CC.t += dt;
      if (RM && CC.t < CC.T.idle) CC.t = CC.T.idle;
      const ct = CC.t,
        T = CC.T,
        rows = CC.rows,
        n = CC.n;
      /* the studio is dark for the ceremony and the house lights come up once the winner is crowned */
      const dimT = ct < T.up ? 1 : 0;
      CC.dim = damp(CC.dim, dimT, ct < T.up ? 3.2 : 2.4, dt);
      setDark(CC.dim > 0.004);
      darkU.uDark.value = 0.9 * CC.dim;
      conf.material.transparent = true;
      conf.renderOrder = 22; /* confetti catches the light, so it is drawn over the darkness */
      /* who is being lifted now, and where the spotlight is */
      const cues = [
        [T.w3, 2],
        [T.w2, 1],
        [T.w1, 0],
      ];
      let cur = -1,
        cueT = 0;
      cues.forEach(([t0, k]) => {
        if (ct >= t0 && CC.top[k] != null) {
          cur = k;
          cueT = ct - t0;
        }
      });
      const liftOf = (k) => {
        const t0 = [T.w1, T.w2, T.w3][k];
        return CC.top[k] == null ? -1 : ct - t0;
      };
      /* The follow spot: it searches the seats, settles on the next winner 1.4 s before they are called, stays on them
         all the way through the air to their bar, and only then goes looking for the next one. Afterwards it answers
         the host's "find". */
      CC.steps.forEach((st) =>
        st.g.localToWorld(st.w.set(0, 0, 0))
      ); /* where each step stands in the world this frame */
      let tgt = null,
        follow = false;
      const nextIdx =
          [2, 1, 0].find(
            (k) => CC.top[k] != null && ct < [T.w1, T.w2, T.w3][k]
          ) ?? -1,
        nextT = nextIdx >= 0 ? [T.w1, T.w2, T.w3][nextIdx] : 1e9;
      if (cur >= 0 && cueT < (nextIdx >= 0 ? 2.7 : 3.6) && nextT - ct >= 1.4) {
        const o = CC.top[cur] * 3;
        CC.lampT.set(CC.pos[o], CC.pos[o + 1], CC.pos[o + 2]);
        tgt = CC.lampT;
        follow = true;
      } else if (nextIdx >= 0 && CC.top[nextIdx] != null) {
        if (nextT - ct < 1.4) {
          ccSeatPos(CC.game[CC.top[nextIdx]], CC.lampT);
          tgt = CC.lampT;
        } else {
          const a = ct * 1.9 + nextIdx,
            R = 8.2 + Math.sin(ct * 1.3) * 2.6,
            an = CC.aMid + Math.sin(a * 0.7) * CC.aHalf;
          CC.lampT.set(
            Math.cos(an) * R,
            1 + Math.abs(Math.sin(a * 0.7)) * 1.4,
            Math.sin(an) * R
          );
          /* it searches the whole house */ tgt = CC.lampT;
        }
      } else if (CC.find >= 0 && ct - CC.findT < 7) {
        if (CC.place[CC.find] >= 0) {
          const st = CC.steps.find((q) => q.p === CC.place[CC.find] + 1);
          CC.lampT.set(st.w.x, st.h + 0.4, st.w.z);
        } else
          CC.lampT.set(
            CC.pos[CC.find * 3],
            CC.pos[CC.find * 3 + 1],
            CC.pos[CC.find * 3 + 2]
          );
        tgt = CC.lampT;
      }
      CC.lampOn = damp(CC.lampOn, tgt ? 1 : 0, 4, dt);
      if (tgt) {
        if (follow && CC.lamp.distanceTo(tgt) < 1.2) CC.lamp.copy(tgt);
        else
          CC.lamp.lerp(
            tgt,
            1 - Math.exp(-(follow ? 14 : nextIdx >= 0 ? 7 : 4) * dt)
          );
      } /* once it is on a winner it stays exactly on them through the air */
      /* steps rise as their winner is called */
      CC.steps.forEach((st) => {
        const u = liftOf(st.p - 1),
          e = clamp((u - 1.2) / 1.0, 0, 1),
          up = 1 - Math.pow(1 - e, 3);
        st.sl.visible = u > 1.2;
        st.sl.position.y = -(st.h + 0.12) * (1 - up);
        st.foot.visible = st.shd.visible = u > 1.2;
        st.foot.scale.setScalar(0.6 + 0.4 * Math.min(1, e * 4));
        st.shd.material.opacity = 0.2 * up;
      }); /* a bar rises straight out of the stage floor as its winner flies in, and is fully up before they land; before that there is nothing on the floor */
      /* lights up: the players come down to the stage, best placed first */
      CC.wave = ct < T.up ? 0 : clamp((ct - T.up) / 3.0, 0, 1);
      let yourPos = null;
      for (let i = 0; i < n; i++) {
        const o = i * 3,
          k = CC.place[i],
          isTop = k >= 0,
          j = CC.inst[i],
          gs = seats[j];
        let px,
          py,
          pz,
          sc = 1,
          fx = 0,
          fz = 1,
          w = 0;
        if (isTop) {
          /* lifted on a beam, carried to the bar, landed */
          const u = liftOf(k),
            st = CC.steps.find((q) => q.p === k + 1),
            top = st.h + 0.3 * CCW + 0.045,
            land =
              u >
              2.3; /* the ball rests on the bar: its outline touches the top, it never sinks in */
          if (u <= 0) {
            px = gs.x;
            py = gs.y + Math.sin(ct * 2 + CC.bob[i]) * 0.03;
            pz = gs.z;
            fx = -gs.x;
            fz = -gs.z;
          } else {
            const up = smooth(u / 0.9),
              fl = smooth((u - 0.8) / 1.5);
            px = gs.x + (st.w.x - gs.x) * fl;
            pz = gs.z + (st.w.z - gs.z) * fl;
            py = gs.y + up * 2.6 + (top - gs.y - 2.6) * fl;
            if (land)
              py =
                top + Math.abs(Math.sin(ct * 4 + k)) * (k === 0 ? 0.12 : 0.06);
            sc = 1 + (CCW - 1) * fl;
            fx = cam.position.x - px;
            fz =
              cam.position.z -
              pz; /* on the bar, a winner looks at the viewer */
            if (u < 2.3) {
              const L = Math.hypot(px, pz) || 1;
              fx = -px / L;
              fz = -pz / L;
            }
            if (u > 0 && u < 0.9) {
              CC.beam.visible = true;
              CC.beam.position.set(gs.x, gs.y - 0.3, gs.z);
              CC.beam.scale.set(1, 6, 1);
              CC.beam.material.opacity =
                0.45 * Math.sin(Math.min(1, u / 0.9) * Math.PI);
            }
            if (land && !CC.firedTop[k]) {
              CC.firedTop[k] = true;
              burst(
                wp.set(st.w.x, top + 0.9, st.w.z),
                k === 0 ? 220 : 90,
                k === 0 ? 1.35 : 1.0
              );
              {
                const cx = Math.cos(CCH),
                  sz = -Math.sin(CCH),
                  far = k === 0 ? 4.2 : 3.2;
                [-1, 1].forEach((sd) =>
                  burst(
                    wp.set(
                      CC.podG.position.x + cx * far * sd,
                      0.6,
                      CC.podG.position.z + sz * far * sd
                    ),
                    k === 0 ? 110 : 45,
                    k === 0 ? 1.7 : 1.3
                  )
                );
              }
              /* a burst over the winner, and a cannon from each side of the podium; all three are bigger for first place */ if (
                k === 0 &&
                !RM
              )
                cheer = 1;
              else if (!RM) cheer = Math.max(cheer, 0.45);
            }
          }
          if (k === 0) CC.wy = py;
          if (follow && k === cur) CC.lamp.set(px, py, pz);
          {
            const bm = CC.ballMask[k];
            bm.position.set(px, py, pz);
            bm.scale.setScalar(sc);
            bm.visible = true;
          }
        } else {
          /* in the house until the lights come up, then down to the stage: a place in the rings round the winners, in rank order */
          const sp = CC.spot[i];
          w = clamp(
            (CC.wave * 3.0 - (Math.max(0, i - 3) / Math.max(1, n - 4)) * 2.0) /
              0.9,
            0,
            1
          );
          const e = smooth(w);
          px = gs.x + (sp.x - gs.x) * e;
          py =
            gs.y +
            (sp.y - gs.y) * e +
            Math.sin(w * Math.PI) * (sp.stay ? 0.4 : 2.0);
          pz =
            gs.z +
            (sp.z - gs.z) *
              e; /* down to the stage in one big hop, or a small hop on the spot for those who keep their seats */
          if (w >= 1 && !CC.seated[i]) CC.seated[i] = 1;
          py +=
            Math.sin(ct * 2 + CC.bob[i]) * 0.03 +
            Math.abs(Math.sin(ct * 7 + CC.bob[i])) * 0.5 * cheer;
          if (i === CC.you && w >= 1) {
            py += 0.1 * CC.visit;
            sc = 1 + 0.12 * CC.visit;
            yourPos = ccYou.set(px, py, pz);
          }
          if (i === CC.find && ct - CC.findT < 7) {
            py += Math.abs(Math.sin(ct * 5)) * 0.3;
            sc = 1.2;
          }
        }
        CC.pos[o] = px;
        CC.pos[o + 1] = py;
        CC.pos[o + 2] = pz;
        dummy.position.set(px, py, pz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        tok.setMatrixAt(j, dummy.matrix);
        tokE.setMatrixAt(j, dummy.matrix);
        /* eyes: in the house they watch whoever is in the light; on the bars and in the rings they look at the viewer, like a group photo */
        let gx = CC.lamp.x - px,
          gy = (CC.lamp.y - py) * 0.5,
          gz = CC.lamp.z - pz;
        if (isTop) {
          gx = fx;
          gy = 0;
          gz = fz;
        } else if (w > 0.5) {
          gx = cam.position.x - px;
          gy = (cam.position.y - py) * 0.3;
          gz = cam.position.z - pz;
        } else if (CC.lampOn < 0.5) {
          gx = -px;
          gy = 2 - py;
          gz = -pz;
        }
        const gl = Math.hypot(gx, gy, gz) || 1;
        gx /= gl;
        gy /= gl;
        gz /= gl;
        const hl = Math.hypot(gx, gz) || 1,
          ex = -gz / hl,
          ez = gx / hl;
        for (let e2 = 0; e2 < 2; e2++) {
          const sd = (e2 ? 0.1 : -0.1) * sc;
          dummy.position.set(
            px + gx * 0.31 * sc + ex * sd,
            py + 0.07 * sc + gy * 0.3 * sc,
            pz + gz * 0.31 * sc + ez * sd
          );
          dummy.scale.setScalar(sc);
          dummy.updateMatrix();
          eyes.setMatrixAt(j * 2 + e2, dummy.matrix);
        }
      }
      for (let j = 0; j < NT; j++) {
        /* the audience keeps its seats: a full house behind the players, watching the light and then the winners */
        if (CC.isP[j] >= 0) continue;
        const s = seats[j],
          sc = 1,
          py =
            s.y +
            Math.sin(ct * 2 + s.ph) * 0.03 +
            Math.abs(Math.sin(ct * 7 + s.ph)) * 0.42 * cheer;
        dummy.position.set(s.x, py, s.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        tok.setMatrixAt(j, dummy.matrix);
        tokE.setMatrixAt(j, dummy.matrix);
        let gx, gy, gz;
        if (CC.lampOn > 0.5 && ct < T.up) {
          gx = CC.lamp.x - s.x;
          gy = (CC.lamp.y - py) * 0.5;
          gz = CC.lamp.z - s.z;
        } else {
          gx = -s.x;
          gy = 2 - py;
          gz = -s.z;
        }
        const gl = Math.hypot(gx, gy, gz) || 1;
        gx /= gl;
        gy /= gl;
        gz /= gl;
        const hl = Math.hypot(gx, gz) || 1,
          ex = -gz / hl,
          ez = gx / hl;
        for (let e2 = 0; e2 < 2; e2++) {
          const sd = (e2 ? 0.1 : -0.1) * sc;
          dummy.position.set(
            s.x + gx * 0.31 * sc + ex * sd,
            py + 0.07 * sc + gy * 0.3 * sc,
            s.z + gz * 0.31 * sc + ez * sd
          );
          dummy.scale.setScalar(sc);
          dummy.updateMatrix();
          eyes.setMatrixAt(j * 2 + e2, dummy.matrix);
        }
      }
      tok.instanceMatrix.needsUpdate =
        tokE.instanceMatrix.needsUpdate =
        eyes.instanceMatrix.needsUpdate =
          true;
      if (
        CC.beam.visible &&
        !(
          (ct >= T.w3 && ct < T.w3 + 0.9) ||
          (ct >= T.w2 && ct < T.w2 + 0.9) ||
          (ct >= T.w1 && ct < T.w1 + 0.9)
        )
      )
        CC.beam.visible = false;
      /* name cards unfold beside each landed winner; the cup drops onto first */
      const u1 = liftOf(0);
      if (u1 > 2.9 && CC.top[0] != null) {
        const d = easeBack((u1 - 2.9) / 0.6);
        const tr = CC.cup.userData;
        CC.cup.visible = true;
        CC.cup.position.set(
          0,
          (CC.wy || 0) + 0.3 * CCW + 0.04 + 0.22 + (1 - d) * 2.4,
          0
        );
        CC.cup.scale.setScalar(0.72 * Math.max(0.001, d));
        tr.spin.rotation.y = ct * 0.9;
        tr.rays.material.rotation = ct * 0.22;
        tr.rays.material.opacity = 0.55 + 0.25 * CC.dim;
        tr.halo.material.opacity =
          0.35 + 0.3 * CC.dim + 0.08 * Math.sin(ct * 2.6);
        tr.sparks.forEach((sp, k) => {
          const tw = Math.max(0, Math.sin(ct * 3.1 + k * 1.9));
          sp.scale.setScalar(0.1 + 0.36 * tw * tw);
          sp.material.opacity = 0.35 + 0.65 * tw;
          sp.material.rotation = ct * 0.6 + k;
        });
      } /* the trophy drops in above the winner, turns, and its rays and sparkles keep moving */
      CC.glows.forEach((g, k) => {
        const u = liftOf(k);
        g.material.opacity =
          u > 0.3 && CC.wave <= 0
            ? 0.6 + Math.sin(ct * 3) * 0.2
            : Math.max(0, g.material.opacity - dt * 2);
      });
      /* the lights are placed last, when everyone has moved this frame, so the follow spot sits exactly on a winner in flight */
      CC.air = damp(
        CC.air || 0,
        follow ? 1 : 0,
        8,
        dt
      ); /* 1 while the spot is on a winner (in the air and on the bar), 0 while it is on the seats */
      lamp.position.set(CC.lamp.x * 0.35, 15, CC.lamp.z * 0.35 + 1);
      lamp.target.position.copy(CC.lamp);
      lamp.intensity = 14 * CC.lampOn;
      lampCone.position.set(CC.lamp.x * 0.55, 11.5, CC.lamp.z * 0.55 + 1);
      ccS.copy(CC.lamp).sub(lampCone.position).normalize();
      lampCone.quaternion.setFromUnitVectors(ccW.set(0, -1, 0), ccS);
      /* the beam runs from just above the picture down to whoever it is on */ const lampL =
        lampCone.position.distanceTo(CC.lamp);
      lampCone.scale.set(1.3 - 0.5 * CC.air, lampL, 1.3 - 0.5 * CC.air);
      lampCone.material.opacity = CC.lampOn * (0.3 + 0.32 * CC.dim);
      lampPool.position.set(
        CC.lamp.x,
        Math.max(0.06, CC.lamp.y - 0.3),
        CC.lamp.z
      );
      lampPool.scale.setScalar(1.1);
      lampPool.material.opacity =
        0.9 * CC.lampOn * (1 - CC.air); /* a pool of light on the seats only */
      /* the follow spot's opening in the darkness, and each bar's own light */
      cam.updateMatrixWorld();
      {
        const pr = renderer.getPixelRatio(),
          Wd = window.innerWidth,
          Hh = window.innerHeight;
        ccW.copy(CC.lamp);
        const d0 = ccW.distanceTo(cam.position);
        ccW.project(cam);
        const ppu = (Hh / 2 / (d0 * 0.4142)) * pr,
          r0 =
            (1.45 - 0.8 * CC.air) *
            ppu; /* a wide pool on the seats; just the winner's own glow once it is on them */
        darkU.uH.value[0].set(
          ((ccW.x + 1) / 2) * Wd * pr,
          ((ccW.y + 1) / 2) * Hh * pr,
          r0,
          r0
        );
        darkU.uS.value[0] = CC.lampOn;
        darkU.uS.value[1] = darkU.uS.value[2] = darkU.uS.value[3] = 0;
        CC.steps.forEach((st) => {
          const u = liftOf(st.p - 1),
            lit = (CC.lit[st.p] = damp(
              CC.lit[st.p] || 0,
              u > 2.3 ? 1 : 0,
              7,
              dt
            )); /* a bar stays as dark as the room until its winner has landed on it; then its light comes on */
          darks[st.p].material.uniforms.uK.value = darks[
            st.p + 3
          ].material.uniforms.uK.value = 1 - lit;
          st.beam.position.set(st.w.x, 15, st.w.z);
          st.beam.scale.set(0.84, 15, 0.84);
          st.beam.material.opacity = 0.3 * lit * CC.dim;
          st.beam.visible = st.beam.material.opacity > 0.004;
          st.pool.position.set(st.w.x, 0.07, st.w.z);
          st.pool.scale.setScalar(1.8);
          st.pool.material.opacity = 0.6 * lit * CC.dim;
          st.pool.visible = st.pool.material.opacity > 0.004;
          const em = 0.1 * lit * CC.dim;
          st.mats.forEach((mt) => {
            mt.emissiveIntensity = em;
          });
        });
      } /* a lit bar glows a little and throws a pool of light on the floor at its foot */
      /* the visit: a player's camera goes to their own seat once everyone has settled */
      CC.visit = 0; /* the player's screen keeps the same shot as the host's: the camera never leaves the winners */
      CC.yourPos = yourPos;
      CC.cur = cur;
      if (ct > T.w1 + 2.3 && !CC.fired1 && !RM) {
        CC.fired1 = true;
      }
      if (CC.fired1 && !RM && ct < T.up + 2.5 && Math.random() < dt * 1.6)
        burst(
          wp.set(
            CC.podG.position.x + (Math.random() - 0.5) * 9,
            7 + Math.random() * 1.5,
            CC.podG.position.z + (Math.random() - 0.5) * 4
          ),
          26,
          0.7
        ); /* then a steady shower from above the podium, until a little after the lights are up */
      if (ct > T.up && !CC.firedUp && !RM) {
        CC.firedUp = true;
        [-3.4, 0, 3.4].forEach((o) =>
          burst(
            wp.set(
              CC.podG.position.x + Math.cos(CCH) * o,
              6.5,
              CC.podG.position.z - Math.sin(CCH) * o
            ),
            90,
            1.2
          )
        );
      } /* and three bursts across the stage as the house lights come up */
      S.ccState = {
        phase: S.ccInfo().phase,
        your: CC.you >= 0 ? rows[CC.you] : null,
      };
    } else if (CC.on && !ccR) S.cc("stop");
    /* on the home page that stage holds the paper report instead */ seatRing.visible =
      seatFlag.visible = onJoin && !seated;
    if (onJoin) {
      excite = Math.max(0, excite - dt * 2.4);
      stones.forEach((g) => {
        const u = g.userData;
        u.pop = Math.max(0, u.pop - dt * 3);
        g.scale.setScalar(1 + Math.sin(u.pop * Math.PI) * 0.22);
        g.position.y = 0.062 + Math.sin(u.pop * Math.PI) * 0.16;
      });
      if (jt >= 0 && !seated) {
        jt += dt;
        jCam = Math.min(1, jCam + dt * 0.55);
        const total = 6 * HOP + HOP * 1.9,
          k = jt < 6 * HOP ? jt / HOP : 6 + (jt - 6 * HOP) / (HOP * 1.9),
          seg = Math.min(6, Math.floor(k)),
          u = clamp(k - seg, 0, 1),
          a = hopPts[seg],
          b = hopPts[seg + 1],
          arc = Math.sin(u * Math.PI);
        me.position.lerpVectors(a, b, u);
        me.position.y += arc * (seg === 6 ? 1.7 : 0.8);
        meBody.scale.set(1 - arc * 0.08, 1 + arc * 0.16, 1 - arc * 0.08);
        meBody.rotation.y =
          Math.atan2(b.x - a.x, b.z - a.z) *
            (1 - Math.min(1, jt / total) * 0.0) *
            0 +
          (seg === 6 ? u * Math.PI * 2 : 0);
        if (seg - 1 > landed && seg >= 1) {
          landed = seg - 1;
          stones[landed].userData.pop = 1;
          sfx("hop", { i: landed, x: panOf(me.position.x, 0, me.position.z) });
          /* off the last stone: the long jump */
          if (landed === 5) sfx("leap", { dur: HOP * 1.9 });
        }
        if (jt >= total) {
          seated = true;
          me.position.copy(seatP);
          meBody.scale.set(1, 1, 1);
          meBody.rotation.y = 0;
          burst(wp.copy(seatP).setY(1.6), 90, 0.9);
          sfx("seat", { x: panOf(seatP.x, seatP.y, seatP.z) });
          if (S.onSeated) S.onSeated();
        }
      } else if (!seated) {
        me.position.set(
          startP.x,
          startP.y +
            Math.abs(Math.sin(t * 2.6)) * 0.1 +
            Math.sin(excite * Math.PI) * 0.55,
          startP.z
        );
        const sq = Math.abs(Math.sin(t * 2.6));
        meBody.scale.set(1.04 - sq * 0.05, 0.96 + sq * 0.06, 1.04 - sq * 0.05);
        meBody.rotation.y = 0.72; /* looks at the viewer */
        seatRing.scale.setScalar(1 + Math.sin(t * 3.2) * 0.14);
        seatRing.material.opacity = 0.75 + Math.sin(t * 3.2) * 0.25;
        seatFlag.position.y = 1.55 + Math.sin(t * 2) * 0.08;
        seatFlag.quaternion.copy(cam.quaternion);
      } else me.position.y = seatP.y + Math.abs(Math.sin(t * 5)) * 0.22;
      tag.quaternion.copy(cam.quaternion);
    }

    /* podium */
    const wantRise =
      route === "podium" || route === "solo"
        ? 1
        : isHome
          ? smooth((f - 1.45) / 0.6)
          : 0;
    rise = damp(rise, wantRise, 2.2, dt);
    pillars.forEach((pp) => {
      const r = smooth(clamp(rise * 1.7 - pp.ord * 0.3, 0, 1)),
        h = Math.max(0.02, pp.h * r);
      pp.g.visible =
        r >
        0.015; /* no flat coloured discs left on the floor when the podium is down */
      if (r > 0.04 && !pp.up && wantRise > rise) {
        pp.up = true;
        pp.g.getWorldPosition(wp);
        if (isHome) sfx("rise", { i: pp.ord, x: panOf(wp.x, wp.y, wp.z) });
      } else if (r < 0.01) pp.up = false;
      pp.p.scale.y = h;
      pp.n.position.y = h * 0.55;
      pp.n.scale.setScalar(Math.min(1, h));
      /* winner rests exactly on the pillar top: pillar edge top (h * 1.012) + ball edge radius (0.535), then bounces upward only */
      pp.w.scale.setScalar(Math.max(0.001, r));
      pp.w.position.y =
        h * 1.012 + 0.537 * r + Math.abs(Math.sin(t * 3 + pp.ord)) * 0.25 * r;
    });
    cup.position.set(0, 2.9 * rise + 1.9 + Math.sin(t * 1.4) * 0.12, 0);
    cup.rotation.y = t * 0.9;
    cup.scale.setScalar(Math.max(0.001, smooth(rise * 1.4 - 0.4)));
    if (cup.scale.x > 0.5 && !cupUp) {
      cupUp = true;
      cup.getWorldPosition(wp);
      if (isHome) sfx("trophy", { x: panOf(wp.x, wp.y, wp.z) });
    } else if (cup.scale.x < 0.08) cupUp = false;
    cupGlow.position.copy(cup.position).y += 0.8;
    cupGlow.material.opacity = 0.4 * rise;

    /* orb */
    orbBusyT = damp(orbBusyT, orbBusy, 3, dt);
    const amp = 0.09 + orbBusyT * 0.2,
      sp = 0.9 + orbBusyT * 3.2,
      pa = coreG.attributes.position.array;
    for (let i = 0; i < pa.length; i += 3) {
      const x = coreBase[i],
        y = coreBase[i + 1],
        z = coreBase[i + 2],
        d =
          1 +
          amp *
            (Math.sin(x * 2.6 + t * sp) +
              Math.sin(y * 3.3 + t * sp * 1.3) +
              Math.sin(z * 4.1 + t * 0.7));
      pa[i] = x * d;
      pa[i + 1] = y * d;
      pa[i + 2] = z * d;
    }
    coreG.attributes.position.needsUpdate = true;
    coreG.computeVertexNormals();
    core.rotation.y += dt * (0.25 + orbBusyT * 1.6);
    shell.rotation.y -= dt * (0.15 + orbBusyT);
    shell.rotation.x += dt * 0.1;
    core.material.emissiveIntensity = 0.12 + orbBusyT * 0.4;
    chips.forEach((m) => {
      const u = m.userData;
      u.a += dt * u.sp * (1 + orbBusyT * 4);
      const r = u.r + orbBusyT * Math.sin(t * 5 + u.a) * 0.5;
      m.position.set(
        Math.cos(u.a) * r,
        Math.sin(u.a) * r * Math.sin(u.tilt) + Math.sin(u.a * 2) * 0.3,
        Math.sin(u.a) * r * Math.cos(u.tilt)
      );
      m.rotation.set(u.a, u.a * 1.3, 0);
    });

    /* portal */
    rings.forEach((r, i) => {
      r.rotation.x = t * (0.5 + i * 0.22) * (i % 2 ? -1 : 1);
      r.rotation.y = t * (0.35 + i * 0.17);
    });
    pGlow.material.opacity = 0.4 + Math.sin(t * 2) * 0.1;
    cubes.forEach((g, i) => {
      const u = g.userData,
        on = u.d ? 1 : 0;
      u.pop = Math.max(0, u.pop - dt * 2.5);
      u.m.material.color.set(on ? C.sun : C.panel);
      g.position.y = -2.62 + Math.sin(t * 1.6 + i * 0.6) * 0.05 + u.pop * 0.35;
      g.rotation.y = u.pop * 1.5;
    });

    /* tunnel + bars */
    cards.forEach((m, i) => {
      const u = m.userData;
      m.position.y = u.base.y + Math.sin(t * 0.7 + i) * 0.15;
      m.rotation.set(
        0,
        Math.sin(t * 0.4 + i) * 0.25 - Math.cos(u.a) * 0.5,
        Math.sin(t * 0.3 + i * 2) * 0.06
      );
    });
    tun.rotation.z = Math.sin(t * 0.1) * 0.08;
    /* the tunnel stands far behind the host's big screen and stays out of that picture */
    tun.visible =
      route !== "quizzes" &&
      route !== "join" &&
      !host &&
      !onShow &&
      !onChart &&
      !isHome; /* on the public quizzes page the only cards are the real ones */
    const barsOn = 0.2;
    bars.forEach((b, i) => {
      const u = b.userData;
      b.scale.y = damp(
        b.scale.y,
        Math.max(0.05, u.h * 4.2 * barsOn),
        3 + (i % 3),
        dt
      );
      u.hi = damp(u.hi, barHi === i ? 1 : 0, 8, dt);
      b.material.emissiveIntensity = u.hi * 0.35;
      b.scale.x = b.scale.z = 1 + u.hi * 0.18;
    });

    /* atmosphere */
    /* The lights sweep on their own clock. While the music plays they fall in with it, one sweep
       to six bars, by drifting into step and never by jumping. */
    lightT += dt * 0.4;
    if (mBar >= 0)
      lightT += Math.sin((mBar / 6) * Math.PI * 2 - lightT) * Math.min(1, dt);
    hostCones.forEach((c) => {
      c.visible = host && !tight;
      c.rotation.z = Math.sin(lightT + c.userData.ph) * 0.32;
      c.rotation.x = Math.cos(lightT * 0.75 + c.userData.ph) * 0.2;
    });
    /* the lamps hang in front of the letter wall: they dim as the camera comes up to it */
    dust.visible = wallK < 0.98;
    cones.forEach((c) => {
      c.material.opacity = 0.3 * clamp(1 - wallK * 1.4, 0, 1);
      c.rotation.z = Math.sin(lightT + c.userData.ph) * 0.32;
      c.rotation.x = Math.cos(lightT * 0.75 + c.userData.ph) * 0.2;
    });
    dust.rotation.y = Math.sin(t * 0.03) * 0.05;
    dust.position.y = Math.sin(t * 0.2) * 0.3;
    for (let i = 0; i < CN; i++) {
      const c = cf[i];
      if (c.life > 0) {
        c.life -= dt;
        c.v.y -= 9 * dt;
        c.v.multiplyScalar(1 - 1.2 * dt);
        c.p.addScaledVector(c.v, dt);
        c.r.addScaledVector(c.w, dt);
        dummy.position.copy(c.p);
        dummy.rotation.set(c.r.x, c.r.y, c.r.z);
        dummy.scale.setScalar(Math.min(1, c.life * 2));
      } else {
        dummy.position.set(0, -50, 0);
        dummy.scale.setScalar(0.0001);
      }
      dummy.updateMatrix();
      conf.setMatrixAt(i, dummy.matrix);
    }
    conf.instanceMatrix.needsUpdate = true;
    chart.tick(dt, t, onChart || onRecap);
    wall.tick(dt, onWall || !!trip);
    clearCard(dt, onWall ? "account" : route);
    rsProject();
    renderer.render(scene, cam);
  }
  raf = requestAnimationFrame(frame);

  /* Leaving the page: stop the loop, detach listeners, hand every GPU resource back. */
  const HOOKS = [
    "pulse",
    "reveal",
    "timer",
    "code",
    "orb",
    "bars",
    "barHi",
    "burst",
    "me",
    "joinGo",
    "joinReset",
    "board",
    "go",
    "room",
    "screen",
    "screenShow",
    "screenLift",
    "house",
    "spot",
    "hop",
    "chart",
    "wall",
  ];
  function dispose() {
    if (dead) return;
    dead = true;
    cancelAnimationFrame(raf);
    window.removeEventListener("resize", resize);
    HOOKS.forEach((k) => {
      S[k] = noop;
    });
    S.on = false;
    const seen = new Set();
    const drop = (x) => {
      if (x && typeof x.dispose === "function" && !seen.has(x)) {
        seen.add(x);
        x.dispose();
      }
    };
    scene.traverse((o) => {
      drop(o.geometry);
      (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
        if (!m) return;
        Object.keys(m).forEach((k) => {
          if (m[k] && m[k].isTexture) drop(m[k]);
        });
        drop(m);
      });
      if (o.isLight && o.shadow && o.shadow.map) drop(o.shadow.map);
    });
    drop(scene.environment);
    wall.dispose();
    renderer.dispose();
  }
  /* draws the picture again as it is, for whoever copies the canvas in the same moment */
  const redraw = () => dead || renderer.render(scene, cam);
  return { dispose, redraw };
}
