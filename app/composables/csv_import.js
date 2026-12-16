// Helpers for the CSV import modal: building a CSV from edited preview rows, and mapping
// templates kept in this browser.
// shortcut: templates live in localStorage, per browser; move them to the API if authors need
// them on several devices or shared with co-editors.

export const TEMPLATE_STORAGE_KEY = "jovvix.csvMappingTemplates";

const escapeCell = (value) => {
  const text = value == null ? "" : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

// buildCsv rebuilds the uploaded file from preview rows ({ cells, values }): each row keeps its own
// cells under the file's headers, and each mapped field's value (maybe edited) goes into its column.
// So the result imports with the same mapping, and unmapped columns stay available for a remap.
export const buildCsv = (headers, rows, mapping) =>
  [
    headers,
    ...rows.map((row) => {
      const cells = headers.map((_, i) => row.cells?.[i] ?? "");
      for (const [field, header] of Object.entries(mapping)) {
        const i = headers.indexOf(header);
        if (header && i >= 0) cells[i] = row.values?.[field] ?? "";
      }
      return cells;
    }),
  ]
    .map((cells) => cells.map(escapeCell).join(","))
    .join("\n") + "\n";

// applyTemplate keeps only the template entries whose header exists in this file.
export const applyTemplate = (template, headers) =>
  Object.fromEntries(
    Object.entries(template || {}).filter(([, header]) =>
      headers.includes(header)
    )
  );

const storageOrNull = (storage) => {
  try {
    return storage ?? globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

export const loadTemplates = (storage) => {
  try {
    const parsed = JSON.parse(
      storageOrNull(storage)?.getItem(TEMPLATE_STORAGE_KEY) || "{}"
    );
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed
      : {};
  } catch {
    return {};
  }
};

// saveTemplate stores the non-empty entries of mapping under name and returns all templates.
export const saveTemplate = (name, mapping, storage) => {
  const templates = loadTemplates(storage);
  templates[name] = Object.fromEntries(
    Object.entries(mapping).filter(([, header]) => header)
  );
  try {
    storageOrNull(storage)?.setItem(
      TEMPLATE_STORAGE_KEY,
      JSON.stringify(templates)
    );
  } catch {
    // Private mode or blocked storage: the template lasts for this session only.
  }
  return templates;
};
