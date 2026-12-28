import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  mockNuxtImport,
  mountSuspended,
  registerEndpoint,
} from "@nuxt/test-utils/runtime";
import { flushPromises } from "@vue/test-utils";
import JoinPage from "~/pages/join/index.vue";
import { useConsentConfig } from "../../composables/consent";
import {
  POLICY_UPDATED_NOTE,
  useConsentNote,
} from "../../composables/apiError";

// Point the API at a relative path so registerEndpoint can answer the calls.
mockNuxtImport("useRuntimeConfig", (original) => {
  return () => {
    const runtimeConfig = original();
    return {
      ...runtimeConfig,
      public: { ...runtimeConfig.public, apiUrl: "/test-api" },
    };
  };
});

// Full request URL (with query string) across h3 versions.
const requestUrl = (event) => String(event.url?.href ?? event.path ?? "");

let consentEnabled = true;
registerEndpoint("/test-api/consents/config", () => ({
  status: "success",
  data: consentEnabled
    ? {
        enabled: true,
        version: "4",
        terms_url: "https://example.com/terms",
        privacy_url: "https://example.com/privacy",
      }
    : { enabled: false },
}));

// Who is visiting: a guest (401) or a registered user (200).
let whoReply = null;
registerEndpoint("/test-api/user/who", () => {
  if (whoReply) {
    return whoReply;
  }
  throw Object.assign(new Error("Unauthorized"), {
    statusCode: 401,
    status: 401,
  });
});

// Guest creation: remember the URL so the test can read its query string.
let guestCreateUrls = [];
registerEndpoint("/test-api/user/tester", {
  method: "POST",
  handler: (event) => {
    guestCreateUrls.push(requestUrl(event));
    return {
      status: "success",
      data: { username: "tester", first_name: "tester", img_key: "Sophia" },
    };
  },
});

registerEndpoint("/test-api/user_played_quizes/123456", {
  method: "POST",
  handler: () => ({
    status: "success",
    data: { user_played_quiz: "upq-1", session_id: "s-1", quiz_title: "Q" },
  }),
});

const mountJoin = async () => {
  const wrapper = await mountSuspended(JoinPage, {
    route: "/join?code=123456",
  });
  // Wait for the /user/who check and the consent settings to load.
  await vi.waitFor(async () => {
    await flushPromises();
    expect(wrapper.find("button[type='submit']").text()).not.toContain(
      "Loading"
    );
  });
  // The code from the link types itself into the ticket, one digit at a time.
  await vi.waitFor(
    () => {
      expect(wrapper.find("#code").element.value.replace(/\s/g, "")).toBe(
        "123456"
      );
    },
    { timeout: 4000 }
  );
  await flushPromises();
  return wrapper;
};

const submitButton = (wrapper) => wrapper.find("button[type='submit']");
const consentBox = (wrapper) => wrapper.find("#join-consent");

const submitAsGuest = async (wrapper) => {
  await wrapper.find("#username").setValue("tester");
  await wrapper.find("form").trigger("submit");
  await vi.waitFor(async () => {
    await flushPromises();
    expect(guestCreateUrls.length).toBe(1);
  });
};

beforeEach(() => {
  consentEnabled = true;
  whoReply = null;
  guestCreateUrls = [];
  useConsentConfig().value = { enabled: false, loaded: false };
});

describe("join page consent", () => {
  it("shows the tick box and disables Enter Lobby for a guest", async () => {
    const wrapper = await mountJoin();
    expect(consentBox(wrapper).exists()).toBe(true);
    expect(consentBox(wrapper).element.checked).toBe(false);
    expect(submitButton(wrapper).attributes("disabled")).toBeDefined();
  });

  it("enables Enter Lobby once the box is ticked", async () => {
    const wrapper = await mountJoin();
    await consentBox(wrapper).setValue(true);
    expect(submitButton(wrapper).attributes("disabled")).toBeUndefined();
  });

  it("sends consent=true when a guest joins with the flow on", async () => {
    const wrapper = await mountJoin();
    await consentBox(wrapper).setValue(true);
    await submitAsGuest(wrapper);
    expect(guestCreateUrls[0]).toContain("consent=true");
  });

  it("has no tick box and no consent parameter when the flow is off", async () => {
    consentEnabled = false;
    const wrapper = await mountJoin();
    expect(consentBox(wrapper).exists()).toBe(false);
    expect(submitButton(wrapper).attributes("disabled")).toBeUndefined();
    await submitAsGuest(wrapper);
    expect(guestCreateUrls[0]).not.toContain("consent");
  });

  it("has no tick box for a registered user", async () => {
    whoReply = {
      status: "success",
      data: { role: "admin-user", firstname: "Reg", username: "reg" },
    };
    const wrapper = await mountJoin();
    expect(consentBox(wrapper).exists()).toBe(false);
    expect(submitButton(wrapper).attributes("disabled")).toBeUndefined();
  });

  it("tells a guest sent back from a quiz why, once, and keeps the code", async () => {
    useConsentNote().value = POLICY_UPDATED_NOTE;
    const wrapper = await mountJoin();
    expect(wrapper.text()).toContain(POLICY_UPDATED_NOTE);
    // The guest stays to agree: no "Back to Home" button in this note.
    expect(wrapper.find("[aria-label='Return to home']").exists()).toBe(false);
    expect(wrapper.find("#code").element.value.replace(/\s/g, "")).toBe(
      "123456"
    );
    expect(consentBox(wrapper).exists()).toBe(true);
    // Shown once: the note is cleared.
    expect(useConsentNote().value).toBe("");
  });

  it("shows no note on a normal visit", async () => {
    const wrapper = await mountJoin();
    expect(wrapper.text()).not.toContain(POLICY_UPDATED_NOTE);
  });
});
