import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  mockNuxtImport,
  mountSuspended,
  registerEndpoint,
} from "@nuxt/test-utils/runtime";
import { flushPromises } from "@vue/test-utils";
import HostNameModal from "~/components/Quiz/HostNameModal.vue";
import { createError } from "h3";
import { useConsentConfig } from "../../../composables/consent";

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

let configReply = () => ({ status: "success", data: { enabled: false } });
registerEndpoint("/test-api/consents/config", () => configReply());

const flowOn = () => ({
  status: "success",
  data: {
    enabled: true,
    version: "4",
    terms_url: "https://example.com/terms",
    privacy_url: "https://example.com/privacy",
  },
});

const mountModal = async (props = {}) => {
  const wrapper = await mountSuspended(HostNameModal, {
    props,
    global: { stubs: { teleport: true } },
  });
  await flushPromises();
  return wrapper;
};

const typeName = async (wrapper, name = "Vanshi") => {
  await wrapper.find("#hostName").setValue(name);
};

describe("HostNameModal consent (guest hosting a public quiz)", () => {
  beforeEach(() => {
    useConsentConfig().value = { enabled: false, loaded: false };
  });

  it("shows no tick box and sends no consent when the flow is off", async () => {
    configReply = () => ({ status: "success", data: { enabled: false } });
    const wrapper = await mountModal();
    await typeName(wrapper);

    expect(wrapper.find("#host-consent").exists()).toBe(false);
    await wrapper.find("form").trigger("submit");
    expect(wrapper.emitted("submit")[0][0]).toMatchObject({
      name: "Vanshi",
      consent: false,
    });
  });

  it("needs the tick box before hosting when the flow is on", async () => {
    configReply = flowOn;
    const wrapper = await mountModal();
    await typeName(wrapper);

    const box = wrapper.find("#host-consent");
    expect(box.exists()).toBe(true);
    expect(box.element.checked).toBe(false);

    // Not ticked: the form does not submit.
    await wrapper.find("form").trigger("submit");
    expect(wrapper.emitted("submit")).toBeUndefined();

    await box.setValue(true);
    await wrapper.find("form").trigger("submit");
    expect(wrapper.emitted("submit")[0][0]).toMatchObject({
      name: "Vanshi",
      consent: true,
    });
  });
  it("loads the settings again on submit when they failed to load", async () => {
    // The first load fails (API slow or down), so no box is shown yet.
    configReply = () => {
      throw createError({ statusCode: 503, statusMessage: "unavailable" });
    };
    const wrapper = await mountModal();
    await typeName(wrapper);
    expect(wrapper.find("#host-consent").exists()).toBe(false);

    // On submit the settings load (flow on): the box appears, nothing is sent.
    configReply = flowOn;
    await wrapper.find("form").trigger("submit");
    await vi.waitFor(async () => {
      await flushPromises();
      expect(wrapper.find("#host-consent").exists()).toBe(true);
    });
    expect(wrapper.emitted("submit")).toBeUndefined();
  });

  it("opens with a returning guest's name and avatar", async () => {
    configReply = flowOn;
    const wrapper = await mountModal({
      initialName: "Riya",
      initialAvatar: "Jade",
    });
    expect(wrapper.find("#hostName").element.value).toBe("Riya");

    await wrapper.find("#host-consent").setValue(true);
    await wrapper.find("form").trigger("submit");
    expect(wrapper.emitted("submit")[0][0]).toMatchObject({
      name: "Riya",
      avatarName: "Jade",
      consent: true,
      unchanged: true,
    });
  });

  it("says unchanged for a returning guest whose name has a space", async () => {
    configReply = flowOn;
    // Join-page guests can keep inner spaces; the box removes them.
    const wrapper = await mountModal({
      initialName: "Ana B",
      initialAvatar: "Jade",
    });
    await wrapper.find("#host-consent").setValue(true);
    await wrapper.find("form").trigger("submit");
    expect(wrapper.emitted("submit")[0][0]).toMatchObject({
      name: "AnaB",
      unchanged: true,
    });
  });

  it("says not unchanged when the returning guest edits the name", async () => {
    configReply = flowOn;
    const wrapper = await mountModal({
      initialName: "Riya",
      initialAvatar: "Jade",
    });
    await typeName(wrapper, "Riya2");
    await wrapper.find("#host-consent").setValue(true);
    await wrapper.find("form").trigger("submit");
    expect(wrapper.emitted("submit")[0][0]).toMatchObject({
      name: "Riya2",
      unchanged: false,
    });
  });

  it("does not submit and says why when the settings keep failing", async () => {
    configReply = () => {
      throw createError({ statusCode: 503, statusMessage: "unavailable" });
    };
    const wrapper = await mountModal();
    await typeName(wrapper);
    expect(wrapper.find("[role=alert]").exists()).toBe(false);

    await wrapper.find("form").trigger("submit");
    await vi.waitFor(async () => {
      await flushPromises();
      expect(wrapper.find("[role=alert]").text()).toContain(
        "Could not load the privacy settings"
      );
    });
    expect(wrapper.emitted("submit")).toBeUndefined();
  });
});
