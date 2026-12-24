export function sanitizePartialMarkdown(text) {
  if (!text) return "";

  let result = text;

  // 1. Unclosed code fences (```)
  const codeBlockMatches = result.match(/```/g);
  if (codeBlockMatches && codeBlockMatches.length % 2 !== 0) {
    result += "\n```";
  } else {
    // 2. Inline backticks (excluding triple backticks)
    const withoutCodeBlocks = result.replace(/```[\s\S]*?```/g, "");
    const singleBackticks = withoutCodeBlocks.match(/`/g);
    if (singleBackticks && singleBackticks.length % 2 !== 0) {
      result += "`";
    }
  }

  // 3. Unclosed LaTeX $$ blocks
  const doubleDollars = result.match(/\$\$/g);
  if (doubleDollars && doubleDollars.length % 2 !== 0) {
    result += "\n$$";
  } else {
    // 4. Unclosed LaTeX $ inline math (excluding $$)
    const withoutDoubleDollars = result.replace(/\$\$[\s\S]*?\$\$/g, "");
    const singleDollars = withoutDoubleDollars.match(/(?<!\\)\$/g);
    if (singleDollars && singleDollars.length % 2 !== 0) {
      const lastOpeningDollar = withoutDoubleDollars.lastIndexOf("$");
      const partialMath = withoutDoubleDollars.slice(lastOpeningDollar + 1);
      const looksLikeCurrency =
        /^\s*\d/.test(partialMath) && !/[=+\-*/^_\\{}]/.test(partialMath);
      if (!looksLikeCurrency) result += "$";
    }
  }

  return result;
}

export function normalizeMathDelimiters(text) {
  let normalized = "";
  let inCodeFence = false;
  let inInlineCode = false;

  for (let index = 0; index < text.length; index += 1) {
    if (!inInlineCode && text.startsWith("```", index)) {
      inCodeFence = !inCodeFence;
      normalized += "```";
      index += 2;
      continue;
    }

    if (!inCodeFence && text[index] === "`") {
      inInlineCode = !inInlineCode;
      normalized += text[index];
      continue;
    }

    if (!inCodeFence && !inInlineCode && text.startsWith("\\(", index)) {
      normalized += "$";
      index += 1;
      continue;
    }
    if (!inCodeFence && !inInlineCode && text.startsWith("\\)", index)) {
      normalized += "$";
      index += 1;
      continue;
    }
    if (!inCodeFence && !inInlineCode && text.startsWith("\\[", index)) {
      normalized += "$$";
      index += 1;
      continue;
    }
    if (!inCodeFence && !inInlineCode && text.startsWith("\\]", index)) {
      normalized += "$$";
      index += 1;
      continue;
    }

    normalized += text[index];
  }

  return normalized;
}
