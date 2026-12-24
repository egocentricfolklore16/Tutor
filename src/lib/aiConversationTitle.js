export function buildConversationTitle(message) {
  const cleaned = String(message || "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[#*_>~]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return "New chat";

  const firstSentence = cleaned.split(/[.!?\n]/, 1)[0].trim();
  const words = firstSentence.split(/\s+/).slice(0, 10).join(" ");
  const title = words || cleaned;
  const shortened = title.length > 64 ? `${title.slice(0, 61).trimEnd()}...` : title;
  return shortened.charAt(0).toUpperCase() + shortened.slice(1);
}
