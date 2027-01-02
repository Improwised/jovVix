import { createPersistedState } from "pinia-plugin-persistedstate";
import type { Pinia } from "pinia";

export default defineNuxtPlugin((nuxtApp) => {
  const pinia = nuxtApp.$pinia as Pinia;
  pinia.use(
    createPersistedState({
      // A browser that blocks site data throws when localStorage is read. Read
      // it only in these calls: the library catches the error there.
      storage: {
        getItem: (key) => localStorage.getItem(key),
        setItem: (key, value) => localStorage.setItem(key, value),
      },
    })
  );
});
