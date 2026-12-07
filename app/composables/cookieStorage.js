// Cookie pop-up (COOKIE_FLOW): the storage the two "Preferences" stores
// (music-store, ai-settings-store) save through. Only these two stores use it,
// so every other key in localStorage is saved exactly as before.
//
// - Until the cookie settings have loaded, writes are held in memory.
// - With the flow off, held and new writes are saved as before.
// - With the flow on, a write is saved only after a yes to Preferences.
//   A blocked write is kept in memory only (never in browser storage), so a
//   setting changed before the visitor chooses is saved once they say yes.
import { FUNCTIONAL_STORAGE_KEYS } from "@/config/cookieNotice";
import { isAllowed } from "@/composables/cookieConsent";

// shouldBlockWrite is the guard rule, kept pure so it is easy to test.
export const shouldBlockWrite = (key, config, choice) =>
  Boolean(config?.enabled) &&
  FUNCTIONAL_STORAGE_KEYS.includes(key) &&
  !isAllowed(config, choice, "functional");

// createGuardedStorage returns the storage for the stores' persist option,
// plus settle (called once the settings loaded) and flush (called when the
// choice changes). getStorage returns the real storage (localStorage).
export const createGuardedStorage = (getStorage) => {
  const held = new Map();
  let getConfig = null;
  let getChoice = null;

  const blocked = (key) =>
    !getConfig || shouldBlockWrite(key, getConfig(), getChoice());

  const flush = () => {
    held.forEach((value, key) => {
      if (!blocked(key)) {
        getStorage().setItem(key, value);
        held.delete(key);
      }
    });
  };

  return {
    storage: {
      getItem: (key) => getStorage().getItem(key),
      setItem: (key, value) => {
        if (blocked(key)) {
          // Keep only the latest value: it is the store's whole state.
          held.set(key, String(value));
          return;
        }
        getStorage().setItem(key, value);
        held.delete(key);
      },
    },
    // settle starts applying the rule, with the settings and choice getters.
    settle: (configGetter, choiceGetter) => {
      getConfig = configGetter;
      getChoice = choiceGetter;
      flush();
    },
    flush,
  };
};

// The one guard the stores and the cookie-storage-guard plugin share.
export const functionalStorageGuard = createGuardedStorage(() => localStorage);

// functionalStorage is what the two stores pass as persist.storage.
export const functionalStorage = functionalStorageGuard.storage;
