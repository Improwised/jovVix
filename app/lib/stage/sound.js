/* The sound of the stage: the waiting-room music and every sound the 3D scene makes.

   Nothing here is a recording. The music is played live by Web Audio oscillators, so it costs no
   download, loops without a seam, and can follow the room.

   It is written to be calm company, not a performance: slow, soft-edged, and made of pure tones
   only. There are no drums, no cymbals and no hiss anywhere (noise is used once, to build the
   reverb's room, and is never heard as itself), and
   nothing sits above the range of a soft piano. An empty room gets a warm pad and one slow
   broken chord; people arriving bring in a deep bass note and a second voice; a full room adds a
   few long notes of melody. Every effect is tuned to the same key (F major, pentatonic) and
   starts softly, so a player landing on a seat is a note in the song and never a click on top of it.

   The scene reports what happens (`cue("land")`, `cue("thud")`...) at the frame it happens, and
   reads `bar()` back so the lights and the crowd can move in time. */

const BPM = 72;
const STEP = 60 / BPM / 4; /* a sixteenth */
const BAR = STEP * 16;
const mtof = (m) => 440 * 2 ** ((m - 69) / 12);

/* F major pentatonic, F4 to D6: every effect picks its pitch here */
const PENTA = [65, 67, 69, 72, 74, 77, 79, 81, 84, 86];

/* eight bars, one chord each: Fmaj9, Dm9, Bbmaj9, C9sus, Fmaj9, Am7, Bbmaj9, C9sus */
const CHORDS = [
  { bass: 41, keys: [57, 60, 64, 67] },
  { bass: 38, keys: [53, 57, 60, 64] },
  { bass: 46, keys: [57, 60, 62, 65] },
  { bass: 48, keys: [58, 62, 65, 67] },
  { bass: 41, keys: [57, 60, 64, 67] },
  { bass: 45, keys: [55, 57, 60, 64] },
  { bass: 46, keys: [57, 60, 62, 65] },
  { bass: 48, keys: [58, 62, 65, 67] },
];
/* the melody: [step, note, length in steps] for each bar. A few long notes, then eight bars of
   almost nothing, so it never becomes a jingle. */
const TUNE = [
  [[0, 69, 8]],
  [[4, 72, 10]],
  [],
  [
    [0, 67, 6],
    [8, 69, 8],
  ],
  [[0, 72, 8]],
  [[4, 76, 10]],
  [],
  [[0, 74, 12]],
  [],
  [],
  [[8, 69, 8]],
  [],
  [],
  [[0, 72, 12]],
  [],
  [],
];

/* which instruments play at each size of room: 0 empty, 1 someone is here, 2 a few, 3 a crowd */
const MIX = {
  pad: [1, 0.95, 0.9, 0.9],
  keys: [0.75, 0.9, 1, 1],
  comp: [0, 0, 0.7, 0.9],
  bass: [0, 0.9, 1, 1],
  lead: [0.0001, 0.0001, 0.8, 1],
};

/* the same "random" every time, so two bars are never identical but the song is always the song */
const rand = (seed) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

export function createSound() {
  let ctx = null,
    out = null,
    musicBus = null,
    sfxBus = null,
    wet = null,
    bus = null,
    timer = null,
    t0 = 0,
    step = 0,
    level = 0,
    enabled = false,
    wantMusic = false,
    playing = false,
    landN = 0,
    correctN = 0,
    lastLand = 0,
    unlock = null;
  const rnd = rand(72);

  /* ---------- the room everything is heard in ---------- */
  function build(c) {
    ctx = c;
    /* nothing may ever clip: the loudest moments are rounded off, the rest pass untouched */
    const limit = ctx.createWaveShaper(),
      curve = new Float32Array(2049);
    for (let i = 0; i < 2049; i++) {
      const v = (i - 1024) / 1024,
        a = Math.abs(v);
      curve[i] =
        a < 0.5 ? v : Math.sign(v) * (0.5 + 0.45 * Math.tanh((a - 0.5) / 0.45));
    }
    limit.curve = curve;
    limit.oversample = "2x";
    limit.connect(ctx.destination);
    out = ctx.createGain();
    out.gain.value = 0.9;
    out.connect(limit);

    /* a small warm hall, made from two seconds of fading noise */
    const len = Math.floor(ctx.sampleRate * 2.2),
      ir = ctx.createBuffer(2, len, ctx.sampleRate),
      r = rand(7);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const k = i / len;
        lp += (r() * 2 - 1 - lp) * (0.55 - k * 0.4);
        d[i] = lp * (1 - k) ** 2.6 * (i < 400 ? i / 400 : 1);
      }
    }
    const hall = ctx.createConvolver();
    hall.buffer = ir;
    wet = ctx.createGain();
    wet.gain.value = 1;
    const hallOut = ctx.createGain();
    hallOut.gain.value = 1.6;
    wet.connect(hall);
    hall.connect(hallOut);
    hallOut.connect(out);

    /* music: every instrument has its own fader, then one soft low-pass */
    musicBus = ctx.createGain();
    musicBus.gain.value = 0;
    const soft = ctx.createBiquadFilter();
    soft.type = "lowpass";
    soft.frequency.value = 5200;
    soft.Q.value = 0.3;
    musicBus.connect(soft);
    soft.connect(out);
    const send = (from, amount) => {
      const g = ctx.createGain();
      g.gain.value = amount;
      from.connect(g);
      g.connect(wet);
    };
    bus = {};
    Object.keys(MIX).forEach((name) => {
      const g = ctx.createGain();
      g.gain.value = MIX[name][level];
      g.connect(musicBus);
      bus[name] = g;
    });
    send(bus.keys, 0.3);
    send(bus.comp, 0.34);
    send(bus.pad, 0.3);
    /* the pad sits behind a darker filter that opens and closes over many bars */
    const padLp = ctx.createBiquadFilter();
    padLp.type = "lowpass";
    padLp.frequency.value = 720;
    padLp.Q.value = 0.4;
    bus.padIn = ctx.createGain();
    bus.padIn.connect(padLp);
    padLp.connect(bus.pad);
    /* the melody answers itself: a dotted-eighth echo, each repeat darker than the last */
    const echo = ctx.createDelay(1);
    echo.delayTime.value = STEP * 3;
    const fb = ctx.createGain();
    fb.gain.value = 0.26;
    const dark = ctx.createBiquadFilter();
    dark.type = "lowpass";
    dark.frequency.value = 1500;
    bus.leadIn = ctx.createGain();
    bus.leadIn.connect(bus.lead);
    bus.leadIn.connect(echo);
    echo.connect(dark);
    dark.connect(fb);
    fb.connect(echo);
    dark.connect(bus.lead);
    send(bus.lead, 0.4);

    /* the effects pass a soft low-pass too: nothing the stage does is ever sharp */
    sfxBus = ctx.createGain();
    sfxBus.gain.value = 0.7;
    const sfxSoft = ctx.createBiquadFilter();
    sfxSoft.type = "lowpass";
    sfxSoft.frequency.value = 4200;
    sfxSoft.Q.value = 0.3;
    sfxBus.connect(sfxSoft);
    sfxSoft.connect(out);
    send(sfxBus, 0.3);
  }

  /* ---------- small parts ---------- */
  const osc = (type, f, at, stop) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = f;
    o.frequency.setValueAtTime(f, at);
    o.start(at);
    o.stop(stop);
    return o;
  };
  const amp = (dest) => {
    const g = ctx.createGain();
    g.gain.value = 0;
    g.connect(dest);
    return g;
  };
  /* where on the screen a sound comes from: -1 is the left edge, 1 the right */
  const placed = (dest, x) => {
    if (!x || !ctx.createStereoPanner) return dest;
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-0.8, Math.min(0.8, x * 0.8));
    p.connect(dest);
    return p;
  };

  /* ---------- the band ---------- */
  /* A felt piano: a pure note with a little of its octave, that starts softly (no hammer, no
     tine) and rings away. */
  function keys(dest, at, midi, vel, dur) {
    const f = mtof(midi),
      end = at + dur + 0.05,
      g = amp(dest),
      a = osc("sine", f, at, end),
      b = osc("sine", f * 2, at, end),
      bg = ctx.createGain();
    bg.gain.setValueAtTime(0.16, at);
    bg.gain.exponentialRampToValueAtTime(0.03, at + 0.6);
    a.connect(g);
    b.connect(bg);
    bg.connect(g);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vel * 0.17, at + 0.03);
    g.gain.exponentialRampToValueAtTime(vel * 0.06, at + 0.7);
    g.gain.exponentialRampToValueAtTime(0.0002, at + dur);
  }
  /* the pad: two slightly detuned soft voices that take a second to arrive and to leave */
  function pad(at, midi, dur) {
    const f = mtof(midi),
      end = at + dur + 1.8,
      g = amp(bus.padIn);
    [-6, 6].forEach((cents) => {
      const o = osc("triangle", f, at, end);
      o.detune.value = cents;
      o.connect(g);
    });
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(0.04, at + 1.3);
    g.gain.setValueAtTime(0.04, at + dur);
    g.gain.linearRampToValueAtTime(0, end);
  }
  function bass(at, midi, vel, dur) {
    const f = mtof(midi),
      end = at + dur + 0.3,
      g = amp(bus.bass),
      a = osc("sine", f, at, end),
      b = osc("sine", f * 2, at, end),
      bg = ctx.createGain();
    bg.gain.value = 0.12;
    a.connect(g);
    b.connect(bg);
    bg.connect(g);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vel * 0.17, at + 0.06);
    g.gain.exponentialRampToValueAtTime(vel * 0.09, at + dur * 0.7);
    g.gain.linearRampToValueAtTime(0, end);
  }
  /* the melody's voice, and the stage's small notes: a pure tone with a soft start */
  function pluck(dest, at, midi, vel, dur) {
    const f = mtof(midi),
      d = Math.max(0.35, dur),
      o = osc("sine", f, at, at + d + 0.05),
      g = amp(dest);
    o.connect(g);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vel * 0.2, at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0002, at + d);
  }
  /* a soft chime, for the moments that deserve one: a pure note with a faint glow that fades
     first, so it rings like glass and never like metal */
  function bell(dest, at, midi, vel, dur) {
    const f = mtof(midi),
      end = at + dur + 0.05,
      g = amp(dest),
      a = osc("sine", f, at, end),
      b = osc("sine", f * 3, at, at + dur * 0.5),
      bg = amp(g);
    a.connect(g);
    b.connect(bg);
    bg.gain.setValueAtTime(0.1, at);
    bg.gain.exponentialRampToValueAtTime(0.0002, at + dur * 0.45);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vel * 0.17, at + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0002, at + dur);
  }
  /* a deep, soft thump: something heavy arriving gently */
  function thump(dest, at, vel) {
    const o = osc("sine", 96, at, at + 0.4),
      g = amp(dest);
    o.frequency.exponentialRampToValueAtTime(48, at + 0.14);
    o.connect(g);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vel * 0.4, at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0002, at + 0.32);
  }

  /* ---------- the score ---------- */
  function playStep(n, at) {
    const s = n % 16,
      barN = Math.floor(n / 16),
      b8 = barN % 8,
      ch = CHORDS[b8],
      h = () => 0.88 + rnd() * 0.24;
    if (s === 0) {
      ch.keys.slice(0, 3).forEach((m) => pad(at, m, BAR));
      bass(at, ch.bass, 0.9, BAR * 0.8);
      /* the pad breathes: a little brighter in the second half of each eight bars */
      bus.padIn.gain.setTargetAtTime(b8 > 3 ? 1.1 : 0.9, at, 2);
    }
    /* the chord is broken slowly, one note a beat, each left to ring into the next */
    if (s % 4 === 0)
      keys(bus.keys, at, ch.keys[[0, 2, 1, 3][s / 4]], 0.6 * h(), BAR * 0.9);
    /* a fuller room hears a second voice answer, high and far away, off the beat */
    if (s === 6 || s === 14)
      keys(bus.comp, at, ch.keys[s === 6 ? 3 : 2] + 12, 0.3 * h(), BAR * 0.7);
    (TUNE[barN % 16] || []).forEach((note) => {
      if (note[0] === s)
        pluck(bus.leadIn, at, note[1], 0.5 * h(), note[2] * STEP * 1.6);
    });
  }
  function pump(until) {
    while (t0 + step * STEP < until) {
      playStep(step, t0 + step * STEP);
      step++;
    }
  }
  const tick = () => {
    if (playing && ctx.state === "running") pump(ctx.currentTime + 0.3);
  };
  /* the next sixteenth (or `div` sixteenths) at or after `at` */
  const onGrid = (at, div) => {
    if (!playing) return at;
    const g = STEP * (div || 1);
    return t0 + Math.ceil((at - t0 - 0.005) / g) * g;
  };
  /* the room changes size on a bar line, and the band takes half a bar to follow */
  function setLevel(n, now, when) {
    n = Math.max(0, Math.min(3, n | 0));
    if (n === level && !now) return;
    level = n;
    if (!ctx) return;
    const from = when == null ? ctx.currentTime : when,
      at = playing && !now ? onGrid(from, 16) : from;
    Object.keys(MIX).forEach((name) => {
      const p = bus[name].gain;
      p.cancelScheduledValues(at);
      p.setTargetAtTime(MIX[name][n], at, now ? 0.01 : BAR / 3);
    });
  }
  function startMusic() {
    if (playing || !ctx) return;
    playing = true;
    t0 = ctx.currentTime + 0.12;
    step = 0;
    setLevel(level, true);
    musicBus.gain.cancelScheduledValues(ctx.currentTime);
    musicBus.gain.setValueAtTime(0, ctx.currentTime);
    musicBus.gain.linearRampToValueAtTime(0.52, t0 + 3);
    tick();
    if (typeof window !== "undefined" && !timer) timer = setInterval(tick, 60);
  }
  function stopMusic(fade) {
    if (!playing) return;
    playing = false;
    clearInterval(timer);
    timer = null;
    const now = ctx.currentTime;
    musicBus.gain.cancelScheduledValues(now);
    musicBus.gain.setTargetAtTime(0, now, (fade || 0.5) / 4);
  }

  /* ---------- the sounds of the stage ---------- */
  /* a ball touching down: a round "bloop" on a note of the scale */
  const pop = (dest, at, midi, vol, down) => {
    const f = mtof(midi),
      o = osc("sine", f * (down ? 1 : 1.5), at, at + 0.3),
      g = amp(dest);
    o.frequency.exponentialRampToValueAtTime(
      f * (down ? 0.6 : 1),
      at + (down ? 0.16 : 0.05)
    );
    o.connect(g);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vol, at + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0002, at + 0.22);
  };
  /* Movement itself is silent: the board falling, the camera travelling, a ball in the air, the
     screens going away. Only arrivals are heard, and each of those is one soft note. */
  const silent = () => {};
  const CUES = {
    drop: silent,
    /* the ropes catch the board. o.v is how hard, 0 to 1: the first catch is a soft thump and two
       rope notes, each bounce after it only a smaller thump */
    thud(o, at) {
      const v = Math.max(0.05, Math.min(1, o.v == null ? 1 : o.v)),
        d = placed(sfxBus, o.x);
      thump(d, at, v * 0.9);
      if (v > 0.5)
        [41, 48].forEach((m, i) => {
          const r = osc("sine", mtof(m), at, at + 0.8),
            rg = amp(d);
          r.connect(rg);
          rg.gain.setValueAtTime(0, at);
          rg.gain.linearRampToValueAtTime(v * 0.1, at + 0.02 + i * 0.012);
          rg.gain.exponentialRampToValueAtTime(0.0002, at + 0.7);
        });
    },
    /* A player lands on a seat. Each newcomer is the next note up the scale, so a room filling
       up plays a run. When a crowd pours in, only the first few are heard, each quieter than the
       last: the picture shows the crowd, the sound only says "people are arriving". */
    land(o, at) {
      if (lastLand - at > 0.2) return;
      const crowd = at - lastLand < 0.6;
      landN = crowd ? landN + 1 : 0;
      if (landN > 7) {
        lastLand = Math.max(lastLand, at);
        return;
      }
      at = Math.max(at, lastLand + 0.14);
      lastLand = at;
      const note = PENTA[[0, 2, 3, 4, 5, 4, 3, 2][landN % 8]] - 12;
      pop(
        placed(sfxBus, o.x),
        at,
        note,
        (o.v == null ? 1 : o.v) * 0.26 * 0.8 ** landN
      );
    },
    /* the second, smaller touch of the same bounce is seen, not heard */
    settle: silent,
    /* the newcomer's name goes up: two soft chimes, on the beat */
    greet(o, at) {
      const t = onGrid(at, 2),
        d = placed(sfxBus, o.x);
      bell(d, t, o.host ? 72 : 69, 0.5, 1);
      bell(d, t + STEP * 2, o.host ? 77 : 72, 0.42, 1.4);
    },
    leave(o, at) {
      pop(placed(sfxBus, o.x), at, PENTA[1] - 12, 0.14, true);
    },
    /* "Here we go!": as the ropes haul the board away (o.lift seconds later), one warm chord
       opens and a few notes climb out of it */
    go(o, at) {
      const hit = at + (o.lift == null ? 0.55 : o.lift);
      thump(sfxBus, hit, 0.7);
      [53, 60, 65, 69, 72].forEach((m, i) =>
        bell(sfxBus, hit + i * 0.03, m, 0.42, 2.8)
      );
      [72, 74, 77, 79, 81].forEach((m, i) =>
        pluck(sfxBus, hit + 0.25 + i * 0.11, m, 0.34, 1.2)
      );
    },
    /* your ball hops from stone to stone on the way in: o.i is the stone */
    hop(o, at) {
      pop(placed(sfxBus, o.x), at, PENTA[Math.min(5, o.i || 0) + 1] - 12, 0.22);
    },
    /* ...and takes its seat */
    seat(o, at) {
      const d = placed(sfxBus, o.x);
      pop(d, at, PENTA[0] - 12, 0.2);
      [65, 69, 72].forEach((m, i) =>
        bell(d, at + 0.06 + i * 0.1, m, 0.36, 1.3)
      );
    },
    /* ---- the home page ---- */
    /* the hero plays itself: someone presses an answer... */
    press(o, at) {
      pop(placed(sfxBus, o.x), at, 53, 0.1, true);
    },
    /* ...and the right one lights up: two soft chimes, never the same pair twice running */
    correct(o, at) {
      const d = placed(sfxBus, o.x),
        pair = [
          [65, 69],
          [64, 69],
          [65, 72],
          [67, 72],
        ][correctN++ % 4];
      bell(d, at, pair[0], 0.34, 0.9);
      bell(d, at + STEP * 2, pair[1], 0.3, 1.3);
    },
    exit: silent,
    /* a podium pillar pushes up out of the floor: o.i is 0, 1, 2 and each is a step higher */
    rise(o, at) {
      pluck(
        placed(sfxBus, o.x),
        at + 0.4,
        [60, 65, 69, 72][Math.min(3, o.i || 0)],
        0.42,
        0.9
      );
    },
    /* the cup arrives */
    trophy(o, at) {
      const d = placed(sfxBus, o.x);
      [65, 69, 72, 77].forEach((m, i) => bell(d, at + i * 0.09, m, 0.34, 1.8));
    },
    /* the AI orb drifts in: a low chord that swells and goes */
    orb(o, at) {
      const d = placed(sfxBus, o.x),
        g = amp(d);
      [53, 60, 64].forEach((m, i) => {
        const a = osc("sine", mtof(m), at, at + 2.6);
        a.detune.value = i * 4 - 4;
        a.connect(g);
      });
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(0.055, at + 0.9);
      g.gain.exponentialRampToValueAtTime(0.0002, at + 2.5);
      bell(d, at + 0.7, 72, 0.2, 1.6);
    },
    /* quiz cards are dealt onto the floor: o.n cards, o.gap seconds apart, a soft tap as each lands */
    deal(o, at) {
      for (let i = 0; i < (o.n || 4); i++)
        pop(
          placed(sfxBus, -0.5 + i * 0.33),
          at + 0.33 + i * (o.gap || 0.09),
          PENTA[i % 4] - 12,
          0.11
        );
    },
    /* the big screen comes down and the ropes catch it: one low, soft thump. o.v is how hard */
    screens(o, at) {
      thump(
        sfxBus,
        at,
        0.2 + 0.25 * Math.max(0, Math.min(1, o.v == null ? 1 : o.v))
      );
    },
    screensOut: silent,
    /* one screen comes forward: its own note */
    screen(o, at) {
      pluck(placed(sfxBus, o.x), at, PENTA[Math.min(5, o.k || 0)] - 12, 0.4, 1);
    },
    /* ---- joining ---- */
    /* A digit of the join code goes in: o.i is its place. Each of the six has the note of its
       stepping stone, so the code you type is the tune your ball hops a moment later. The sixth
       rings: the code is whole. */
    digit(o, at) {
      const i = Math.min(5, o.i || 0);
      pluck(sfxBus, at, PENTA[i + 1] - 12, 0.5, 0.4);
      if (i === 5) bell(sfxBus, at + 0.04, PENTA[3], 0.2, 1.1);
    },
    /* ...and one is taken back */
    undo(o, at) {
      pop(sfxBus, at, PENTA[Math.min(5, o.i || 0) + 1] - 24, 0.1, true);
    },
    /* a new colour for your ball: a small bloop, a step up each time */
    avatar(o, at) {
      pop(placed(sfxBus, o.x), at, PENTA[(o.i || 0) % 5] - 12, 0.16);
    },
    /* "Surprise me": a name out of the hat */
    spark(o, at) {
      [69, 72, 77].forEach((m, i) =>
        pluck(sfxBus, at + i * 0.08, m, 0.26, 0.5)
      );
    },
    /* the stub comes off the ticket: two small soft taps */
    tear(o, at) {
      const d = placed(sfxBus, o.x);
      pop(d, at, 60, 0.1, true);
      pop(d, at + 0.14, 57, 0.08, true);
    },
    /* "You're in": the rubber stamp comes down */
    stamp(o, at) {
      thump(placed(sfxBus, o.x), at, 0.55);
    },
    leap: silent,
    /* not yet: the code is short */
    nope(o, at) {
      pop(sfxBus, at, 57, 0.2, true);
      pop(sfxBus, at + 0.15, 55, 0.2, true);
    },
    /* a button did its job */
    tick(o, at) {
      pluck(sfxBus, at, 72, 0.36, 0.3);
    },
    sweep: silent,
  };

  const running = () => enabled && ctx && ctx.state === "running";
  /* The camera's travel is silent: a rush of air under every scroll was the first thing to tire
     the ear. The scene may still report its speed. */
  function airspeed() {}
  function cue(name, o) {
    if (!running() || !CUES[name]) return;
    CUES[name](o || {}, ctx.currentTime + 0.005 + ((o && o.delay) || 0));
  }

  /* ---------- switching it on ---------- */
  /* A browser lets sound start only from a tap or a key. If the switch is already on when the
     page opens, the first touch anywhere starts it. */
  function open() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    build(new AC({ latencyHint: "interactive" }));
    document.addEventListener("visibilitychange", onHide);
    return true;
  }
  const EVENTS = ["pointerdown", "keydown", "touchend"];
  function wake() {
    if (!enabled || typeof window === "undefined") return;
    const go = () => {
      if (enabled && wantMusic && ctx.state === "running") startMusic();
    };
    /* opening before any touch would only earn a warning from the browser */
    const touched =
      !navigator.userActivation || navigator.userActivation.hasBeenActive;
    if (!ctx && touched && !open()) return;
    if (ctx && ctx.state === "running") return go();
    if (ctx) ctx.resume().then(go, () => {});
    if (unlock) return;
    unlock = () => {
      if (!enabled || !open()) return;
      ctx.resume().then(
        () => {
          if (ctx.state !== "running") return;
          EVENTS.forEach((e) => window.removeEventListener(e, unlock, true));
          unlock = null;
          go();
        },
        () => {}
      );
    };
    EVENTS.forEach((e) => window.addEventListener(e, unlock, true));
  }
  function onHide() {
    if (!ctx || !enabled) return;
    if (document.hidden) ctx.suspend();
    else wake();
  }
  function enable(on) {
    on = !!on;
    if (on === enabled) return;
    enabled = on;
    if (on) wake();
    else if (ctx) {
      stopMusic(0.3);
      const c = ctx;
      setTimeout(() => {
        if (!enabled && c.state === "running") c.suspend();
      }, 500);
    }
  }
  function music(on) {
    wantMusic = !!on;
    if (wantMusic) wake();
    else if (ctx) stopMusic(0.6);
  }
  /* the quiz starts: the fanfare plays over the music's last bar, and the band stops */
  function go(lift) {
    if (!running()) return;
    cue("go", { lift });
    wantMusic = false;
    stopMusic(1.1);
  }

  return {
    enable,
    music,
    cue,
    airspeed,
    go,
    level: (n) => setLevel(n),
    /* how many bars of the song have gone by, or -1 when there is no music: the stage keeps
       time with this */
    bar: () =>
      playing && ctx && ctx.state === "running"
        ? Math.max(0, (ctx.currentTime - t0) / BAR)
        : -1,
    get on() {
      return enabled;
    },
    get playing() {
      return playing;
    },
    /* for the tests: play into a given (offline) context, and schedule ahead by hand */
    _attach(c) {
      build(c);
      enabled = true;
    },
    _start: startMusic,
    _pump: pump,
    _cue: (name, o, at) => CUES[name](o || {}, at),
    _level: setLevel,
    _nodes: () => ({ bus, musicBus, sfxBus, wet }),
  };
}

export const SOUND = { BPM, STEP, BAR, CHORDS, TUNE, PENTA };

/* How full the room sounds: 0 empty, 1 someone is here, 2 a few, 3 a crowd. */
export const roomLevel = (players) =>
  players >= 8 ? 3 : players >= 3 ? 2 : players >= 1 ? 1 : 0;

let shared = null;
/* one band for the whole app, so the music carries on between pages */
export const stageSound = () => (shared = shared || createSound());
