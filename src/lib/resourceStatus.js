const STATUS = {
  pending: { label: "Not read yet", hint: "Lumo reads it the first time you ask about your files." },
  done: { label: "Lumo can use this", hint: "Lumo can quote this file and show you where each answer came from." },
  failed: { label: "Couldn't be read", hint: "Lumo will try again the next time you ask about your files." },
  unsupported: { label: "Lumo can't read this", hint: "Try a PDF with selectable text, a .docx file or a clear photo of the page." },
};

/** What a student should know about an uploaded file. Null for links, which are only ever opened. */
export const resourceStatus = (resource) => (resource?.kind === "file" ? STATUS[resource.extraction_status] || null : null);

/** Old Word files can be stored and opened, but not read. */
export const isOldWordFile = (name) => /\.doc$/i.test(String(name || ""));
