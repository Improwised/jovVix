import { beforeEach, describe, expect, it } from "vitest";
import {
  clearSessionPreferences,
  useCookieChoice,
  useCookieConsentConfig,
} from "../../composables/cookieConsent";
import {
  mayRemember,
  stageForget,
  stageRecall,
  stageRemember,
} from "../../composables/stageMemory";

const AVATAR = "jv-stage-avatar";
const CEREMONY = "jv-curtain-upq-1";

const flowOff = () => {
  useCookieConsentConfig().value = { enabled: false, loaded: true };
  useCookieChoice().value = null;
};
const flowOn = (functional) => {
  useCookieConsentConfig().value = {
    enabled: true,
    version: "1",
    loaded: true,
  };
  useCookieChoice().value =
    functional === undefined ? null : { v: "1", c: { functional } };
};

describe("what the stage remembers follows the Preferences choice", () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it("states the rule", () => {
    expect(mayRemember({ loaded: false }, true)).toBe(false);
    expect(mayRemember({ loaded: true, enabled: false }, false)).toBe(true);
    expect(mayRemember({ loaded: true, enabled: true }, false)).toBe(false);
    expect(mayRemember({ loaded: true, enabled: true }, true)).toBe(true);
  });

  it("saves as before when the cookie flow is off", async () => {
    flowOff();
    expect(await stageRemember(AVATAR, "#ff6b6b")).toBe(true);
    expect(stageRecall(AVATAR)).toBe("#ff6b6b");
    stageForget(AVATAR);
    expect(stageRecall(AVATAR)).toBe(null);
  });

  it("saves nothing before a choice, or after a no to Preferences", async () => {
    flowOn();
    expect(await stageRemember(AVATAR, "#ff6b6b")).toBe(false);
    flowOn(false);
    expect(await stageRemember(CEREMONY, "1")).toBe(false);
    expect(sessionStorage.length).toBe(0);
  });

  it("saves after a yes to Preferences", async () => {
    flowOn(true);
    expect(await stageRemember(CEREMONY, "1")).toBe(true);
    expect(stageRecall(CEREMONY)).toBe("1");
  });

  it("removes only its own items on a no", () => {
    sessionStorage.setItem(AVATAR, "#ff6b6b");
    sessionStorage.setItem(CEREMONY, "1");
    sessionStorage.setItem("something-else", "kept");
    clearSessionPreferences();
    expect(stageRecall(AVATAR)).toBe(null);
    expect(stageRecall(CEREMONY)).toBe(null);
    expect(sessionStorage.getItem("something-else")).toBe("kept");
  });
});
