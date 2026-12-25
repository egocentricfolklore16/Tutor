// AI-generated and legacy rows can hold JSON fragments instead of plain text.
export const normalizeCardValue = (value, key, depth = 0) => {
  if (value === null || value === undefined || depth > 3) return "";
  if (typeof value === "object") {
    const property = value[key] ?? value[key === "question" ? "front" : "back"];
    return property === undefined ? "" : normalizeCardValue(property, key, depth + 1);
  }

  let text = typeof value === "string" ? value.trim() : String(value).trim();
  if (!text) return "";

  try {
    const parsed = JSON.parse(text);
    if (typeof parsed === "string") return normalizeCardValue(parsed, key, depth + 1);
    if (parsed && typeof parsed === "object") {
      const property = parsed[key] ?? parsed[key === "question" ? "front" : "back"];
      if (property !== undefined) return normalizeCardValue(property, key, depth + 1);
    }
  } catch {
    // Some legacy rows contain a single JSON property rather than valid JSON.
  }

  text = text
    .replace(/^\s*\{\s*["']?(?:question|answer|front|back)["']?\s*:\s*/i, "")
    .replace(/,\s*\}?\s*$/, "")
    .replace(/\s*\}\s*$/, "")
    .trim();

  if (text.length >= 2 && text.startsWith('"') && text.endsWith('"')) {
    try {
      const parsed = JSON.parse(text);
      if (typeof parsed === "string") return parsed.trim();
    } catch {
      text = text.slice(1, -1).replace(/\\"/g, '"').trim();
    }
  } else if (text.length >= 2 && text.startsWith("'") && text.endsWith("'")) {
    text = text.slice(1, -1).trim();
  }

  return text.replace(/,\s*$/, "").trim();
};

export const normalizeFlashcard = (card) => ({
  ...card,
  question: normalizeCardValue(card.question ?? card.front, "question"),
  answer: normalizeCardValue(card.answer ?? card.back, "answer"),
});
