import { computed, onBeforeUnmount, onMounted, watch } from "vue";
import { roomLevel, stageSound } from "~~/lib/stage/sound";
import { useMusicStore } from "~~/store/music";
import { useStage } from "./useStage";

/* Sound for a page on the stage. The page gets the switch (`on`, `toggle`) and a few sounds of
   its own (`cue`, `go`); the 3D scene gets a way to say what just happened, and the music's
   clock to move in time with.

   `music`     this page plays the waiting-room music (the lobbies do, the join page does not)
   `players`   a ref of how many are in the room: the band grows with it
   `level`     or a ref of the band's size itself, 0 to 3 (the home page follows the scroll)
   `defaultOn` what the switch shows until someone has used it. The host's screen is the room's
               speaker, so it starts on; forty phones in one room should stay quiet. The join
               page starts on too: there a phone only answers its owner's own touch. */
export const useStageSound = ({
  music = false,
  players = null,
  level = null,
  defaultOn = false,
} = {}) => {
  const store = useMusicStore();
  const stage = useStage();
  const sound = import.meta.client ? stageSound() : null;
  const on = computed(() => store.getMusicOr(defaultOn));
  const toggle = () => store.setMusic(!on.value);

  if (players)
    watch(players, (count) => sound?.level(roomLevel(count)), {
      immediate: true,
    });
  if (level) watch(level, (value) => sound?.level(value), { immediate: true });
  watch(on, (value) => {
    if (!sound) return;
    sound.enable(value);
    if (value) sound.music(music);
  });

  onMounted(() => {
    stage.sfx = (name, where) => sound.cue(name, where);
    stage.musicBar = () => sound.bar();
    stage.airspeed = (speed) => sound.airspeed(speed);
    sound.enable(on.value);
    sound.music(music);
  });
  onBeforeUnmount(() => {
    stage.sfx = null;
    stage.musicBar = null;
    stage.airspeed = null;
    sound?.airspeed(0);
    // A fanfare that is already ringing is left to finish.
    sound?.music(false);
  });

  return {
    on,
    toggle,
    cue: (name, where) => sound?.cue(name, where),
    // The quiz starts: fanfare, and the band stops. `lift` is when the big chord lands.
    go: (lift) => sound?.go(lift),
    // The start was refused: the band picks up again.
    resume: () => sound?.music(music),
  };
};

/* For a component that only wants to make a sound: nothing is heard unless the page it sits on
   has sound, and the switch is on. */
export const useStageCue = () => {
  const sound = import.meta.client ? stageSound() : null;
  return (name, where) => sound?.cue(name, where);
};

/* The switch itself, for a button that lives outside the page (the top nav). `defaultOn` may be
   a function, for a button that sits over more than one page. */
export const useSoundSwitch = (defaultOn = false) => {
  const store = useMusicStore();
  const on = computed(() =>
    store.getMusicOr(typeof defaultOn === "function" ? defaultOn() : defaultOn)
  );
  return { on, toggle: () => store.setMusic(!on.value) };
};

/* The join code is typed on two pages. Every digit that arrives plays its note (a pasted code
   plays as a quick run), and one taken back is a small step down. */
export const playCodeChange = (cue, value, before = "") => {
  for (let i = before.length; i < value.length; i++)
    cue("digit", { i, delay: (i - before.length) * 0.05 });
  if (value.length < before.length) cue("undo", { i: value.length });
};

/* The quiz starts on a player's screen: the same chord the host's screen plays. Nothing is
   heard unless that player has sound on. */
export const useStageFanfare = () => {
  const sound = import.meta.client ? stageSound() : null;
  return (lift) => sound?.go(lift);
};
