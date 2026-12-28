import { defineStore } from "pinia";
import { functionalStorage } from "@/composables/cookieStorage";
export const useMusicStore = defineStore(
  "music-store",
  () => {
    // null until someone uses the switch: each screen then has its own default.
    const music = ref(null);

    const getMusic = () => {
      return music.value === true;
    };

    // What the switch shows on a screen that is on (or off) until told otherwise.
    const getMusicOr = (fallback) => {
      return music.value === null ? fallback : music.value;
    };

    const setMusic = (data) => {
      music.value = data;
    };

    return { music, getMusic, getMusicOr, setMusic };
  },
  {
    // Saved only when the cookie pop-up allows Preferences (or it is off).
    persist: { storage: functionalStorage },
  }
);
