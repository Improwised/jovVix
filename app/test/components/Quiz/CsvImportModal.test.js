import { mount, flushPromises } from "@vue/test-utils";
import { describe, it, expect, beforeEach } from "vitest";
import { mockNuxtImport, registerEndpoint } from "@nuxt/test-utils/runtime";
import CsvImportModal from "~/components/Quiz/CsvImportModal.vue";

const FIELDS = [
  { name: "Question Text", required: true },
  { name: "Question Type", required: true },
  { name: "Option 1", required: true },
  { name: "Option 2", required: true },
  { name: "Correct Answer", required: true },
  { name: "Resource", required: false },
];
const HEADERS = ["Prompt", "Kind", "A", "B", "Right"];
const MAPPED = {
  "Question Text": "Prompt",
  "Question Type": "Kind",
  "Option 1": "A",
  "Option 2": "B",
  "Correct Answer": "Right",
};
const row = (text, errors) => ({
  row: 2,
  values: {
    "Question Text": text,
    "Question Type": "single answer",
    "Option 1": "x",
    "Option 2": "y",
    "Correct Answer": "1",
  },
  cells: [text, "single answer", "x", "y", "1"],
  errors,
});

// $fetch is a module import in the Nuxt test app, so requests go to registered endpoints.
// A relative API URL lets registerEndpoint intercept them.
mockNuxtImport("useRuntimeConfig", (original) => () => {
  const config = original();
  return { ...config, public: { ...config.public, apiUrl: "/api/v1" } };
});

// calls holds each request as { path, mapping, attachment }; replies are queued per test.
const calls = [];
const replies = [];
// The web Request works whichever h3 version npm hoists; h3's own readers differ between 1.x and 2.x.
const respond = async (event) => {
  const form = await event.web.request.formData();
  const mapping = form.get("mapping");
  calls.push({
    path: event.path.replace(/^\/_/, ""), // test-utils serves endpoints under /_
    mapping: mapping ? JSON.parse(mapping) : null,
    attachment: await form.get("attachment")?.text(),
  });
  return replies.shift();
};
const BASE = "/api/v1/quizzes/quiz-1/questions";
registerEndpoint(`${BASE}/upload/preview`, {
  method: "POST",
  handler: respond,
});
registerEndpoint(`${BASE}/upload`, { method: "POST", handler: respond });
beforeEach(() => {
  calls.length = 0;
  replies.length = 0;
});

const ModalStub = {
  props: ["modelValue", "title", "description"],
  template:
    '<div><h2>{{ title }}</h2><p class="desc">{{ description }}</p><slot /><slot name="footer" /></div>',
};

const mountModal = () =>
  mount(CsvImportModal, {
    props: { modelValue: true, quizId: "quiz-1" },
    global: { stubs: { Modal: ModalStub, NavigationLink: true } },
  });

// A request round-trips through the mock server, which takes a few macrotasks.
const settle = async () => {
  for (let i = 0; i < 10; i++) {
    await flushPromises();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
};

const button = (wrapper, text) =>
  wrapper.findAll("button").find((b) => b.text().includes(text));

describe("CsvImportModal", () => {
  it("maps columns, previews rows, re-checks edits and imports", async () => {
    const wrapper = mountModal();

    // 1. Choosing a file asks for a preview with no mapping.
    replies.push({
      data: {
        fields: FIELDS,
        headers: HEADERS,
        mapping: {},
        unmapped_required: FIELDS.filter((f) => f.required).map((f) => f.name),
        rows: [],
      },
    });
    const input = wrapper.find('input[type="file"]');
    Object.defineProperty(input.element, "files", {
      value: [new File(["Prompt,Kind\n"], "vendor.csv", { type: "text/csv" })],
    });
    await input.trigger("change");
    await settle();
    expect(calls[0].path).toBe(`${BASE}/upload/preview`);
    expect(calls[0].mapping).toBeNull();
    expect(wrapper.text()).toContain("Match your columns");

    // 2. Previewing with required fields unmapped is refused before any request.
    await button(wrapper, "Preview rows").trigger("click");
    await settle();
    expect(calls).toHaveLength(1);

    // 3. Map every required field, then preview: a row with errors blocks the import.
    const selects = wrapper.findAll("label select");
    for (const select of selects) {
      const label = select.element.closest("label").textContent;
      const field = Object.keys(MAPPED).find((f) => label.includes(f));
      if (field) await select.setValue(MAPPED[field]);
    }
    replies.push({
      data: { rows: [row("", ["question text is required"])] },
    });
    await button(wrapper, "Preview rows").trigger("click");
    await settle();
    expect(calls[1].mapping).toEqual(MAPPED);
    expect(wrapper.text()).toContain("question text is required");
    expect(button(wrapper, "Import").attributes("disabled")).toBeDefined();

    // 4. Fix the cell and check again: the edit goes into the file's own column, under its headers.
    await wrapper.find('[aria-label="Row 2 Question Text"]').setValue("Q1");
    expect(button(wrapper, "Import").attributes("disabled")).toBeDefined();
    replies.push({ data: { rows: [row("Q1", [])] } });
    await button(wrapper, "Check edits").trigger("click");
    await settle();
    const rebuilt = calls[2].attachment;
    expect(rebuilt).toBe("Prompt,Kind,A,B,Right\nQ1,single answer,x,y,1\n");
    expect(calls[2].mapping).toEqual(MAPPED);

    // 5. No errors left: import sends the same file and mapping, then reports the count.
    replies.push({ data: ["id-1"] });
    await button(wrapper, "Import 1 questions").trigger("click");
    await settle();
    expect(calls[3].path).toBe(`${BASE}/upload`);
    expect(calls[3].attachment).toBe(rebuilt);
    expect(wrapper.emitted("imported")).toEqual([[1]]);
    expect(wrapper.emitted("update:modelValue")).toEqual([[false]]);
  });

  // Import uploads the checked file, not the edited cells, so an unchecked edit must block it.
  it("blocks import after a cell edit until the edits are checked", async () => {
    const wrapper = mountModal();
    replies.push({
      data: {
        fields: FIELDS,
        headers: HEADERS,
        mapping: MAPPED,
        unmapped_required: [],
        rows: [],
      },
    });
    const input = wrapper.find('input[type="file"]');
    Object.defineProperty(input.element, "files", {
      value: [new File(["Prompt,Kind\n"], "vendor.csv", { type: "text/csv" })],
    });
    await input.trigger("change");
    await settle();

    replies.push({ data: { rows: [row("Q1", [])] } });
    await button(wrapper, "Preview rows").trigger("click");
    await settle();
    const importButton = () => button(wrapper, "Import 1 questions");
    expect(importButton().attributes("disabled")).toBeUndefined();

    // A valid row edited into another valid row: only the edit blocks the import.
    await wrapper
      .find('[aria-label="Row 2 Question Text"]')
      .setValue("Q1 edited");
    expect(importButton().attributes("disabled")).toBeDefined();

    replies.push({ data: { rows: [row("Q1 edited", [])] } });
    await button(wrapper, "Check edits").trigger("click");
    await settle();
    expect(importButton().attributes("disabled")).toBeUndefined();
  });

  // A cell with a line break (code in Resource) must keep it through an edit and Check edits.
  it("keeps line breaks in an edited multiline cell", async () => {
    const wrapper = mountModal();
    const code = "// line one\nreturn 2";
    replies.push({
      data: {
        fields: FIELDS,
        headers: [...HEADERS, "Notes"],
        mapping: { ...MAPPED, Resource: "Notes" },
        unmapped_required: [],
        rows: [],
      },
    });
    const input = wrapper.find('input[type="file"]');
    Object.defineProperty(input.element, "files", {
      value: [new File(["Prompt,Kind\n"], "vendor.csv", { type: "text/csv" })],
    });
    await input.trigger("change");
    await settle();

    const withCode = row("Q1", []);
    withCode.values.Resource = code;
    withCode.cells.push(code);
    replies.push({ data: { rows: [withCode] } });
    await button(wrapper, "Preview rows").trigger("click");
    await settle();

    const cell = wrapper.find('[aria-label="Row 2 Resource"]');
    expect(cell.element.tagName).toBe("TEXTAREA");
    await cell.setValue(`${code}0`);
    replies.push({ data: { rows: [withCode] } });
    await button(wrapper, "Check edits").trigger("click");
    await settle();
    expect(calls[2].attachment).toBe(
      'Prompt,Kind,A,B,Right,Notes\nQ1,single answer,x,y,1,"// line one\nreturn 20"\n'
    );
  });

  // Check edits must not lose the file's own columns: a later remap can still use an unused one.
  it("keeps the original columns for a remap after Check edits", async () => {
    const wrapper = mountModal();
    replies.push({
      data: {
        fields: FIELDS,
        headers: [...HEADERS, "Notes"],
        mapping: MAPPED,
        unmapped_required: [],
        rows: [],
      },
    });
    const input = wrapper.find('input[type="file"]');
    Object.defineProperty(input.element, "files", {
      value: [new File(["Prompt,Kind\n"], "vendor.csv", { type: "text/csv" })],
    });
    await input.trigger("change");
    await settle();

    const blank = row("", ["question text is required"]);
    blank.cells.push("see docs");
    replies.push({ data: { rows: [blank] } });
    await button(wrapper, "Preview rows").trigger("click");
    await settle();
    await wrapper.find('[aria-label="Row 2 Question Text"]').setValue("Q1");
    replies.push({ data: { rows: [row("Q1", [])] } });
    await button(wrapper, "Check edits").trigger("click");
    await settle();

    await button(wrapper, "Change mapping").trigger("click");
    const options = wrapper
      .findAll("label select")
      .flatMap((s) => s.findAll("option").map((o) => o.text()));
    expect(options).toContain("Prompt");
    expect(options).toContain("Notes");

    // Map the unused Notes column and preview again: the correction and the Notes cell both go up.
    const resource = wrapper
      .findAll("label select")
      .find((s) => s.element.closest("label").textContent.includes("Resource"));
    await resource.setValue("Notes");
    replies.push({ data: { rows: [row("Q1", [])] } });
    await button(wrapper, "Preview rows").trigger("click");
    await settle();
    expect(calls[3].mapping).toEqual({ ...MAPPED, Resource: "Notes" });
    expect(calls[3].attachment).toBe(
      "Prompt,Kind,A,B,Right,Notes\nQ1,single answer,x,y,1,see docs\n"
    );
  });

  // Two fields on one column would share a cell, and an edit to one would overwrite the other.
  it("refuses a mapping that uses one column for two fields", async () => {
    const wrapper = mountModal();
    replies.push({
      data: {
        fields: [...FIELDS, { name: "Points", required: false }],
        headers: HEADERS,
        mapping: { ...MAPPED, Points: "Right" },
        unmapped_required: [],
        rows: [],
      },
    });
    const input = wrapper.find('input[type="file"]');
    Object.defineProperty(input.element, "files", {
      value: [new File(["Prompt,Kind\n"], "vendor.csv", { type: "text/csv" })],
    });
    await input.trigger("change");
    await settle();

    await button(wrapper, "Preview rows").trigger("click");
    await settle();
    expect(calls).toHaveLength(1);
    expect(wrapper.text()).toContain("Match your columns");
  });

  // A slow preview must not let the mapping change under it: import sends what was checked.
  it("locks the mapping while a preview runs and imports the checked mapping", async () => {
    localStorage.setItem(
      "jovvix.csvMappingTemplates",
      JSON.stringify({ vendor: MAPPED })
    );
    const wrapper = mountModal();
    localStorage.removeItem("jovvix.csvMappingTemplates");
    replies.push({
      data: {
        fields: [...FIELDS, { name: "Points", required: false }],
        headers: [...HEADERS, "Pts", "Alt"],
        mapping: { ...MAPPED, Points: "Pts" },
        unmapped_required: [],
        rows: [],
      },
    });
    const input = wrapper.find('input[type="file"]');
    Object.defineProperty(input.element, "files", {
      value: [new File(["Prompt,Kind\n"], "vendor.csv", { type: "text/csv" })],
    });
    await input.trigger("change");
    await settle();
    await wrapper
      .find('select[aria-label="Saved mapping template"]')
      .setValue("vendor");
    expect(button(wrapper, "Apply").attributes("disabled")).toBeUndefined();

    let release;
    replies.push(new Promise((resolve) => (release = resolve)));
    await button(wrapper, "Preview rows").trigger("click");
    await settle();
    const points = wrapper
      .findAll("label select")
      .find((s) => s.element.closest("label").textContent.includes("Points"));
    expect(points.attributes("disabled")).toBeDefined();
    expect(button(wrapper, "Apply").attributes("disabled")).toBeDefined();
    await points.setValue("Alt");

    release({ data: { rows: [row("Q1", [])] } });
    await settle();
    replies.push({ data: ["id-1"] });
    await button(wrapper, "Import 1 questions").trigger("click");
    await settle();
    expect(calls[2].path).toBe(`${BASE}/upload`);
    expect(calls[2].mapping).toEqual(calls[1].mapping);
    expect(calls[2].mapping.Points).toBe("Pts");
  });

  // A slow Check edits must not let a newer edit in, or the response would silently drop it.
  it("locks the cells while Check edits runs", async () => {
    const wrapper = mountModal();
    replies.push({
      data: {
        fields: FIELDS,
        headers: HEADERS,
        mapping: MAPPED,
        unmapped_required: [],
        rows: [],
      },
    });
    const input = wrapper.find('input[type="file"]');
    Object.defineProperty(input.element, "files", {
      value: [new File(["Prompt,Kind\n"], "vendor.csv", { type: "text/csv" })],
    });
    await input.trigger("change");
    await settle();
    replies.push({ data: { rows: [row("Q1", [])] } });
    await button(wrapper, "Preview rows").trigger("click");
    await settle();

    const cell = () => wrapper.find('[aria-label="Row 2 Question Text"]');
    await cell().setValue("Q1 edited");
    let release;
    replies.push(new Promise((resolve) => (release = resolve)));
    await button(wrapper, "Check edits").trigger("click");
    await settle();
    expect(cell().attributes("disabled")).toBeDefined();
    await cell().setValue("Q1 newer");

    release({ data: { rows: [row("Q1 edited", [])] } });
    await settle();
    expect(cell().element.value).toBe("Q1 edited");
    replies.push({ data: ["id-1"] });
    await button(wrapper, "Import 1 questions").trigger("click");
    await settle();
    expect(calls[3].attachment).toBe(calls[2].attachment);
    expect(calls[3].attachment).toContain("Q1 edited");
  });

  // A response that comes back after the dialog closed belongs to that closed dialog: ignore it.
  it("ignores a file read that finishes after close and reopen", async () => {
    const wrapper = mountModal();
    let release;
    replies.push(new Promise((resolve) => (release = resolve)));
    const input = wrapper.find('input[type="file"]');
    Object.defineProperty(input.element, "files", {
      value: [new File(["Prompt,Kind\n"], "vendor.csv", { type: "text/csv" })],
    });
    await input.trigger("change");
    await settle();

    await wrapper.setProps({ modelValue: false });
    await wrapper.setProps({ modelValue: true });
    release({
      data: {
        fields: FIELDS,
        headers: HEADERS,
        mapping: MAPPED,
        unmapped_required: [],
        rows: [],
      },
    });
    await settle();
    expect(wrapper.text()).toContain("Import questions from CSV");
    expect(wrapper.text()).toContain("No file chosen");
    expect(input.attributes("disabled")).toBeUndefined();
  });

  it("ignores a preview that finishes after close and reopen", async () => {
    const wrapper = mountModal();
    replies.push({
      data: {
        fields: FIELDS,
        headers: HEADERS,
        mapping: MAPPED,
        unmapped_required: [],
        rows: [],
      },
    });
    const input = wrapper.find('input[type="file"]');
    Object.defineProperty(input.element, "files", {
      value: [new File(["Prompt,Kind\n"], "vendor.csv", { type: "text/csv" })],
    });
    await input.trigger("change");
    await settle();

    let release;
    replies.push(new Promise((resolve) => (release = resolve)));
    await button(wrapper, "Preview rows").trigger("click");
    await settle();
    await wrapper.setProps({ modelValue: false });
    await wrapper.setProps({ modelValue: true });
    release({ data: { rows: [row("Q1", [])] } });
    await settle();
    expect(wrapper.text()).toContain("Import questions from CSV");
    expect(button(wrapper, "Import")).toBeUndefined();
    expect(calls).toHaveLength(2);
  });

  // Choose a file and preview the given rows in a freshly opened dialog.
  const previewIn = async (wrapper, previewRows) => {
    replies.push({
      data: {
        fields: FIELDS,
        headers: HEADERS,
        mapping: MAPPED,
        unmapped_required: [],
        rows: [],
      },
    });
    const input = wrapper.find('input[type="file"]');
    Object.defineProperty(input.element, "files", {
      configurable: true,
      value: [new File(["Prompt,Kind\n"], "vendor.csv", { type: "text/csv" })],
    });
    await input.trigger("change");
    await settle();
    replies.push({ data: { rows: previewRows } });
    await button(wrapper, "Preview rows").trigger("click");
    await settle();
  };
  const twoRows = () => [row("Q2", []), { ...row("Q3", []), row: 3 }];
  const reopen = async (wrapper) => {
    await wrapper.setProps({ modelValue: false });
    await wrapper.setProps({ modelValue: true });
  };

  it("ignores a Check edits response that finishes after a new preview", async () => {
    const wrapper = mountModal();
    await previewIn(wrapper, [row("Q1", [])]);
    await wrapper.find('[aria-label="Row 2 Question Text"]').setValue("Q1 x");
    let release;
    replies.push(new Promise((resolve) => (release = resolve)));
    await button(wrapper, "Check edits").trigger("click");
    await settle();

    await reopen(wrapper);
    await previewIn(wrapper, twoRows());
    release({ data: { rows: [row("Q1 x", [])] } });
    await settle();
    expect(
      wrapper.find('[aria-label="Row 2 Question Text"]').element.value
    ).toBe("Q2");
    expect(
      wrapper.find('[aria-label="Row 3 Question Text"]').element.value
    ).toBe("Q3");
    expect(
      button(wrapper, "Import 2 questions").attributes("disabled")
    ).toBeUndefined();
  });

  // The old import saved its questions, so it reports them, but the new dialog stays open.
  it("reports a late import once without closing the new dialog", async () => {
    const wrapper = mountModal();
    await previewIn(wrapper, [row("Q1", [])]);
    let release;
    replies.push(new Promise((resolve) => (release = resolve)));
    await button(wrapper, "Import 1 questions").trigger("click");
    await settle();

    await reopen(wrapper);
    await previewIn(wrapper, twoRows());
    release({ data: ["id-1"] });
    await settle();
    expect(wrapper.emitted("imported")).toEqual([[1]]);
    expect(wrapper.emitted("update:modelValue")).toBeUndefined();
    expect(
      button(wrapper, "Import 2 questions").attributes("disabled")
    ).toBeUndefined();
  });

  // display:none drops the input from the tab order; sr-only keeps it reachable by keyboard.
  it("keeps the file input reachable by keyboard", () => {
    const input = mountModal().find('input[type="file"]');
    expect(input.classes()).not.toContain("hidden");
    expect(input.classes()).toContain("sr-only");
  });
});
