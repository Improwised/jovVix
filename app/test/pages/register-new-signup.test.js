import { flushPromises, mount } from "@vue/test-utils";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { defineComponent, h, Suspense } from "vue";
import { takeNewSignup } from "~/composables/first_quiz_welcome";
import RegisterPage from "~/pages/account/register.vue";

vi.mock("notivue", () => ({
  usePush: () => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn() }),
}));

// These tests are about the sign-up form, so keep the consent flow off.
// Without this the page would ask a running API for its consent settings.
vi.mock("@/composables/consent", async (importOriginal) => ({
  ...(await importOriginal()),
  loadConsentConfig: vi.fn(async () => ({ enabled: false, loaded: true })),
}));

const mountPage = async () => {
  // The page asks Kratos for a registration flow on load; answer with nothing.
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("{}", { status: 503 }))
  );
  const Parent = defineComponent({
    render: () => h(Suspense, null, { default: () => h(RegisterPage) }),
  });
  const wrapper = mount(Parent, {
    global: { stubs: { NuxtLink: true, NuxtImg: true } },
  });
  await flushPromises();
  return wrapper.findComponent(RegisterPage);
};

describe("register page: new sign-up flag", () => {
  beforeEach(() => sessionStorage.clear());

  it("marks the tab when the form is submitted", async () => {
    const page = await mountPage();
    const submit = vi.fn();
    page.vm.onSubmit({ target: { submit } });
    expect(submit).toHaveBeenCalled();
    expect(takeNewSignup()).toBe(true);
  });

  it("does not mark the tab when the form has errors", async () => {
    const page = await mountPage();
    page.vm.password = "short";
    const submit = vi.fn();
    page.vm.onSubmit({ target: { submit } });
    expect(submit).not.toHaveBeenCalled();
    expect(takeNewSignup()).toBe(false);
  });

  it.each([
    ["ASCII letters", "a"],
    ["characters outside the BMP", "𠮷"],
  ])("accepts 32 %s and rejects 33", async (_label, character) => {
    const page = await mountPage();
    const firstname = page.get("#firstname");
    const submit = vi.fn();
    await firstname.setValue(character.repeat(32));
    page.vm.onSubmit({ target: { submit } });
    expect(submit).toHaveBeenCalledOnce();
    expect(firstname.attributes("aria-invalid")).toBe("false");
    expect(takeNewSignup()).toBe(true);

    await firstname.setValue(character.repeat(33));
    page.vm.onSubmit({ target: { submit } });
    expect(submit).toHaveBeenCalledOnce();
    expect(firstname.attributes("aria-invalid")).toBe("true");
    expect(page.get("#firstname-error").text()).toBe(
      "First name must be 32 characters or fewer"
    );
    expect(takeNewSignup()).toBe(false);
  });

  it("counts trailing spaces in the value submitted to Kratos", async () => {
    const page = await mountPage();
    const submit = vi.fn();
    await page.get("#firstname").setValue("a".repeat(32) + " ");
    page.vm.onSubmit({ target: { submit } });
    expect(submit).not.toHaveBeenCalled();
  });

  it("clears a flag left by a sign-up that Kratos refused", async () => {
    // Kratos sends a refused sign-up back to this page. A flag left set would
    // greet the next sign-in in this tab as a new host.
    sessionStorage.setItem("jv-new-signup", "1");
    await mountPage();
    expect(takeNewSignup()).toBe(false);
  });
});
