import { mountSuspended } from "@nuxt/test-utils/runtime";
import { describe, expect, it } from "vitest";
import ShareQuizForm from "~~/components/Quiz/ShareQuizForm.vue";

describe("ShareQuizForm", () => {
  it("keeps the recipient and permission after submitting", async () => {
    const wrapper = await mountSuspended(ShareQuizForm, {
      props: { formTitle: "Add People" },
    });
    await wrapper.get('input[type="email"]').setValue("person@example.com");
    await wrapper.get("select").setValue("write");
    await wrapper.get("form").trigger("submit");
    expect(wrapper.emitted("shareQuiz")[0]).toEqual([
      "person@example.com",
      "write",
    ]);
    expect(wrapper.get('input[type="email"]').element.value).toBe(
      "person@example.com"
    );
    expect(wrapper.get("select").element.value).toBe("write");
  });
  it("keeps an edited permission after submitting", async () => {
    const wrapper = await mountSuspended(ShareQuizForm, {
      props: {
        formTitle: "Edit Permission",
        id: "1",
        email: "person@example.com",
        permission: "read",
      },
    });
    await wrapper.get("select").setValue("share");
    await wrapper.get("form").trigger("submit");
    expect(wrapper.emitted("updateUserPermission")[0]).toEqual([
      "1",
      "person@example.com",
      "share",
    ]);
    expect(wrapper.get("select").element.value).toBe("share");
  });
});
