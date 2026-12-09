import { defineStore } from "pinia";
import { functionalStorage } from "@/composables/cookieStorage";
export const useMusicStore = defineStore(
  "music-store",
  () => {
    const music = ref(false);

    const getMusic = () => {
      return music.value;
    };

    const setMusic = (data) => {
      music.value = data;
    };

    return { music, getMusic, setMusic };
  },
  {
    // Saved only when the cookie pop-up allows Preferences (or it is off).
    persist: { storage: functionalStorage },
  }
);
